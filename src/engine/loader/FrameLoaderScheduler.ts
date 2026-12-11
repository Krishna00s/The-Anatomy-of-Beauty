import {
  DecodedFrameCache,
  estimateDecodedByteSize,
  releaseDecodedResource,
  type DecodedFrameResource,
  type EvictionContext,
} from "../cache/DecodedFrameCache";
import { TelemetryTracker } from "../telemetry/TelemetryTracker";
import { getAssetKey, getAssetUrl } from "../timeline/scenes";
import type {
  EngineConfig,
  PlaybackDirection,
  SceneId,
  SequenceManifest,
} from "../timeline/types";

interface DesiredAssetTask {
  key: string;
  sceneId: SceneId;
  assetIndex: number;
  url: string;
  width: number;
  height: number;
  priority: number;
}

interface QueuedFetchTask extends DesiredAssetTask {
  retryAfter?: number;
}

interface InFlightFetch {
  task: DesiredAssetTask;
  controller: AbortController;
  startedAt: number;
}

interface QueuedDecodeTask extends DesiredAssetTask {
  blob: Blob;
}

interface InFlightDecode {
  task: QueuedDecodeTask;
  startedAt: number;
}

interface DecodedResult {
  resource: DecodedFrameResource;
  width: number;
  height: number;
}

function wrapLogicalIndex(index: number, count: number): number {
  return ((index % count) + count) % count;
}

async function decodeWithImageElement(blob: Blob): Promise<DecodedResult> {
  const objectUrl = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = "async";
  img.src = objectUrl;
  try {
    if (typeof img.decode === "function") {
      await img.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Image element decode failed"));
      });
    }
    return {
      resource: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function decodeImageBlob(blob: Blob): Promise<DecodedResult> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        resource: bitmap,
        width: bitmap.width,
        height: bitmap.height,
      };
    } catch {
      // Fallback to HTMLImageElement.decode() if createImageBitmap fails.
      return decodeWithImageElement(blob);
    }
  }
  return decodeWithImageElement(blob);
}

export interface GlobalSequenceSegment {
  manifest: SequenceManifest;
  globalStart: number;
  globalEnd: number;
}

/**
 * Separates prioritized network fetching from bounded bitmap decoding using
 * a directional loading window around the requested logical frame.
 */
export class FrameLoaderScheduler {
  private readonly cache: DecodedFrameCache;
  private readonly telemetry: TelemetryTracker;
  private readonly config: EngineConfig;
  private readonly onAssetDecoded: (key: string) => void;

  private fetchQueue = new Map<string, QueuedFetchTask>();
  private inFlightFetches = new Map<string, InFlightFetch>();
  private decodeQueue = new Map<string, QueuedDecodeTask>();
  private inFlightDecodes = new Map<string, InFlightDecode>();
  private failedCooldownUntil = new Map<string, number>();

  private activeManifest: SequenceManifest | null = null;
  private activeSceneId: SceneId = "aadhya";
  private requestedLogicalFrame = 0;
  private requestedGlobalFrame = -1;
  private displayedKey: string | null = null;
  private requestedKey: string | null = null;
  private direction: PlaybackDirection = 1;
  private windowPriorities = new Map<string, number>();
  private disposed = false;

  constructor(
    cache: DecodedFrameCache,
    telemetry: TelemetryTracker,
    config: EngineConfig,
    onAssetDecoded: (key: string) => void
  ) {
    this.cache = cache;
    this.telemetry = telemetry;
    this.config = config;
    this.onAssetDecoded = onAssetDecoded;
  }

  get activeFetchCount(): number {
    return this.inFlightFetches.size;
  }

  get queuedFetchCount(): number {
    return this.fetchQueue.size;
  }

  get activeDecodeCount(): number {
    return this.inFlightDecodes.size;
  }

  get queuedDecodeCount(): number {
    return this.decodeQueue.size;
  }

  getEvictionContext(): EvictionContext {
    return {
      activeSceneId: this.activeSceneId,
      displayedKey: this.displayedKey,
      requestedKey: this.requestedKey,
      windowPriorities: this.windowPriorities,
    };
  }

  setDisplayedKey(key: string | null): void {
    this.displayedKey = key;
  }

  /**
   * Recompute the directional loading window around `requestedLogicalFrame`,
   * cancel obsolete fetches/queued decodes, and schedule missing assets.
   */
  scheduleWindow(
    manifest: SequenceManifest,
    requestedLogicalFrame: number,
    direction: PlaybackDirection,
    displayedKey: string | null
  ): void {
    if (this.disposed) return;

    const count = manifest.logicalFrameCount;
    if (count <= 0) return;

    const safeFrame = wrapLogicalIndex(requestedLogicalFrame, count);
    const frameEntry = manifest.frames[safeFrame];
    if (!frameEntry) return;

    const sceneChanged = this.activeSceneId !== manifest.scene;
    const prevFrame = this.requestedLogicalFrame;
    const rawDelta = Math.abs(safeFrame - prevFrame);
    const wrappedDelta = Math.min(rawDelta, count - rawDelta);
    const isSignificantJump =
      sceneChanged || wrappedDelta >= this.config.jumpThreshold;

    this.activeManifest = manifest;
    this.activeSceneId = manifest.scene;
    this.requestedLogicalFrame = safeFrame;
    this.direction = direction;
    this.displayedKey = displayedKey;
    this.requestedKey = getAssetKey(manifest.scene, frameEntry.assetIndex);

    // Build ordered directional window of logical indices -> deduplicated by physical asset.
    const desiredAssets = new Map<string, DesiredAssetTask>();
    const newPriorities = new Map<string, number>();
    let rankCounter = 0;

    const addLogicalFrame = (logicalIndex: number) => {
      const wrapped = wrapLogicalIndex(logicalIndex, count);
      const entry = manifest.frames[wrapped];
      if (!entry) return;
      const key = getAssetKey(manifest.scene, entry.assetIndex);
      if (newPriorities.has(key)) return;

      const priority = rankCounter++;
      newPriorities.set(key, priority);
      desiredAssets.set(key, {
        key,
        sceneId: manifest.scene,
        assetIndex: entry.assetIndex,
        url: getAssetUrl(manifest, entry.assetIndex),
        width: manifest.width,
        height: manifest.height,
        priority,
      });
    };

    // 1. Requested frame (highest priority).
    addLogicalFrame(safeFrame);

    // 2. Immediate neighbors (favoring playback direction first).
    for (let offset = 1; offset <= this.config.immediateNeighbors; offset += 1) {
      addLogicalFrame(safeFrame + offset * direction);
      addLogicalFrame(safeFrame - offset * direction);
    }

    // 3. Frames in the current playback direction.
    for (
      let offset = this.config.immediateNeighbors + 1;
      offset <= this.config.windowAhead;
      offset += 1
    ) {
      addLogicalFrame(safeFrame + offset * direction);
    }

    // 4. Recently passed frames.
    for (
      let offset = this.config.immediateNeighbors + 1;
      offset <= this.config.windowBehind;
      offset += 1
    ) {
      addLogicalFrame(safeFrame - offset * direction);
    }

    this.applyDesiredWindow(desiredAssets, newPriorities, isSignificantJump);
  }

  /**
   * Recompute the directional loading window across a multi-scene continuous
   * global timeline (clamped to [0, totalGlobalFrames - 1], with automatic
   * cross-scene boundary lookahead).
   */
  scheduleGlobalWindow(
    segments: readonly GlobalSequenceSegment[],
    totalGlobalFrames: number,
    requestedGlobalFrame: number,
    direction: PlaybackDirection,
    displayedKey: string | null
  ): void {
    if (this.disposed || totalGlobalFrames <= 0 || segments.length === 0) {
      return;
    }

    const safeGlobal = Math.min(
      totalGlobalFrames - 1,
      Math.max(0, Math.floor(requestedGlobalFrame))
    );

    const resolveGlobal = (
      globalIdx: number
    ): { manifest: SequenceManifest; localFrame: number } | null => {
      if (globalIdx < 0 || globalIdx >= totalGlobalFrames) return null;
      for (const seg of segments) {
        if (globalIdx >= seg.globalStart && globalIdx <= seg.globalEnd) {
          return {
            manifest: seg.manifest,
            localFrame: globalIdx - seg.globalStart,
          };
        }
      }
      return null;
    };

    const target = resolveGlobal(safeGlobal);
    if (!target) return;

    const targetEntry = target.manifest.frames[target.localFrame];
    if (!targetEntry) return;

    const prevGlobal = this.requestedGlobalFrame;
    const isSignificantJump =
      prevGlobal < 0 ||
      Math.abs(safeGlobal - prevGlobal) >= this.config.jumpThreshold;

    this.activeManifest = target.manifest;
    this.activeSceneId = target.manifest.scene;
    this.requestedLogicalFrame = target.localFrame;
    this.requestedGlobalFrame = safeGlobal;
    this.direction = direction;
    this.displayedKey = displayedKey;
    this.requestedKey = getAssetKey(
      target.manifest.scene,
      targetEntry.assetIndex
    );

    const desiredAssets = new Map<string, DesiredAssetTask>();
    const newPriorities = new Map<string, number>();
    let rankCounter = 0;

    const addGlobalFrame = (globalIdx: number) => {
      const resolved = resolveGlobal(globalIdx);
      if (!resolved) return;
      const entry = resolved.manifest.frames[resolved.localFrame];
      if (!entry) return;
      const key = getAssetKey(resolved.manifest.scene, entry.assetIndex);
      if (newPriorities.has(key)) return;

      const priority = rankCounter++;
      newPriorities.set(key, priority);
      desiredAssets.set(key, {
        key,
        sceneId: resolved.manifest.scene,
        assetIndex: entry.assetIndex,
        url: getAssetUrl(resolved.manifest, entry.assetIndex),
        width: resolved.manifest.width,
        height: resolved.manifest.height,
        priority,
      });
    };

    // 1. Requested frame (highest priority).
    addGlobalFrame(safeGlobal);

    // 2. Immediate neighbors (favoring scroll direction first).
    for (let offset = 1; offset <= this.config.immediateNeighbors; offset += 1) {
      addGlobalFrame(safeGlobal + offset * direction);
      addGlobalFrame(safeGlobal - offset * direction);
    }

    // 3. Frames ahead in the current scroll direction (spans scene boundaries).
    for (
      let offset = this.config.immediateNeighbors + 1;
      offset <= this.config.windowAhead;
      offset += 1
    ) {
      addGlobalFrame(safeGlobal + offset * direction);
    }

    // 4. Recently passed frames behind the current position.
    for (
      let offset = this.config.immediateNeighbors + 1;
      offset <= this.config.windowBehind;
      offset += 1
    ) {
      addGlobalFrame(safeGlobal - offset * direction);
    }

    this.applyDesiredWindow(desiredAssets, newPriorities, isSignificantJump);
  }

  private applyDesiredWindow(
    desiredAssets: Map<string, DesiredAssetTask>,
    newPriorities: Map<string, number>,
    isSignificantJump: boolean
  ): void {
    this.windowPriorities = newPriorities;

    // Cancel or prune obsolete queued/in-flight work outside the new window.
    for (const [key] of this.fetchQueue) {
      if (!newPriorities.has(key)) {
        this.fetchQueue.delete(key);
      }
    }

    for (const [key] of this.decodeQueue) {
      if (!newPriorities.has(key)) {
        this.decodeQueue.delete(key);
      }
    }

    for (const [key, inFlight] of this.inFlightFetches) {
      if (!newPriorities.has(key)) {
        inFlight.controller.abort();
        this.inFlightFetches.delete(key);
      } else {
        const updated = desiredAssets.get(key);
        if (updated) {
          inFlight.task.priority = updated.priority;
        }
      }
    }

    // On a rapid jump, ensure the newly requested frame isn't blocked by saturated background fetches.
    if (
      isSignificantJump &&
      this.requestedKey &&
      !this.cache.has(this.requestedKey) &&
      !this.inFlightFetches.has(this.requestedKey) &&
      !this.decodeQueue.has(this.requestedKey) &&
      !this.inFlightDecodes.has(this.requestedKey) &&
      this.inFlightFetches.size >= this.config.maxConcurrentFetches
    ) {
      let lowestKey: string | null = null;
      let lowestPriority = -1;
      for (const [key, inFlight] of this.inFlightFetches) {
        if (inFlight.task.priority > lowestPriority) {
          lowestPriority = inFlight.task.priority;
          lowestKey = key;
        }
      }
      if (lowestKey && lowestPriority > 0) {
        this.inFlightFetches.get(lowestKey)?.controller.abort();
        this.inFlightFetches.delete(lowestKey);
      }
    }

    // Enqueue missing assets from the desired window without duplicating active work.
    const now = performance.now();
    for (const task of desiredAssets.values()) {
      if (this.cache.has(task.key)) {
        continue;
      }

      const decodeQueued = this.decodeQueue.get(task.key);
      if (decodeQueued) {
        decodeQueued.priority = task.priority;
        continue;
      }

      if (this.inFlightDecodes.has(task.key)) {
        continue;
      }

      if (this.inFlightFetches.has(task.key)) {
        continue;
      }

      const cooldownUntil = this.failedCooldownUntil.get(task.key);
      if (
        cooldownUntil !== undefined &&
        now < cooldownUntil &&
        task.key !== this.requestedKey
      ) {
        continue;
      }

      this.fetchQueue.set(task.key, task);
    }

    this.pumpDecodeQueue();
    this.pumpFetchQueue();
  }

  /**
   * Re-attempt loading any missing assets in the active window (for example after
   * cache space frees up or a retry cooldown expires).
   */
  pump(): void {
    if (this.disposed || !this.activeManifest) return;
    this.pumpDecodeQueue();
    this.pumpFetchQueue();
  }

  private pumpFetchQueue(): void {
    if (this.disposed) return;

    while (
      this.inFlightFetches.size < this.config.maxConcurrentFetches &&
      this.fetchQueue.size > 0
    ) {
      const next = this.pickHighestPriorityFetch();
      if (!next) break;

      this.fetchQueue.delete(next.key);
      if (
        this.cache.has(next.key) ||
        this.decodeQueue.has(next.key) ||
        this.inFlightDecodes.has(next.key) ||
        this.inFlightFetches.has(next.key)
      ) {
        continue;
      }

      const controller = new AbortController();
      const startedAt = performance.now();
      const inFlight: InFlightFetch = {
        task: next,
        controller,
        startedAt,
      };
      this.inFlightFetches.set(next.key, inFlight);

      void this.executeFetch(inFlight);
    }
  }

  private async executeFetch(inFlight: InFlightFetch): Promise<void> {
    const { task, controller, startedAt } = inFlight;

    try {
      const response = await fetch(task.url, {
        signal: controller.signal,
        cache: "default",
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${task.url}`);
      }

      const blob = await response.blob();
      if (this.disposed || controller.signal.aborted) {
        return;
      }

      this.telemetry.recordFetchDuration(performance.now() - startedAt);
      this.failedCooldownUntil.delete(task.key);

      // Drop stale fetch results if the asset fell out of the active window.
      const currentPriority = this.windowPriorities.get(task.key);
      if (currentPriority === undefined || this.cache.has(task.key)) {
        return;
      }

      this.decodeQueue.set(task.key, {
        ...task,
        priority: currentPriority,
        blob,
      });
      this.pumpDecodeQueue();
    } catch (error) {
      if (
        this.disposed ||
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }

      this.telemetry.recordFailedRequest();
      this.failedCooldownUntil.set(task.key, performance.now() + 2500);
    } finally {
      if (this.inFlightFetches.get(task.key) === inFlight) {
        this.inFlightFetches.delete(task.key);
      }
      if (!this.disposed) {
        this.pumpFetchQueue();
      }
    }
  }

  private pumpDecodeQueue(): void {
    if (this.disposed) return;

    while (
      this.inFlightDecodes.size < this.config.maxConcurrentDecodes &&
      this.decodeQueue.size > 0
    ) {
      const next = this.pickHighestPriorityDecode();
      if (!next) break;

      this.decodeQueue.delete(next.key);

      // Skip if stale or already cached.
      if (!this.windowPriorities.has(next.key) || this.cache.has(next.key)) {
        continue;
      }

      const estimatedBytes = estimateDecodedByteSize(next.width, next.height);
      const isUrgent = next.key === this.requestedKey;
      const reserved = this.cache.reservePending(
        next.key,
        estimatedBytes,
        this.getEvictionContext(),
        isUrgent
      );

      if (!reserved) {
        // Memory budget currently saturated by active/higher-priority frames; drop low-priority prefetch.
        continue;
      }

      const startedAt = performance.now();
      const inFlight: InFlightDecode = { task: next, startedAt };
      this.inFlightDecodes.set(next.key, inFlight);

      void this.executeDecode(inFlight);
    }
  }

  private async executeDecode(inFlight: InFlightDecode): Promise<void> {
    const { task, startedAt } = inFlight;

    try {
      const decoded = await decodeImageBlob(task.blob);

      if (this.disposed || !this.windowPriorities.has(task.key)) {
        // Release stale decoded result immediately instead of retaining in cache.
        releaseDecodedResource(decoded.resource);
        this.cache.releasePending(task.key);
        return;
      }

      this.telemetry.recordDecodeDuration(performance.now() - startedAt);
      this.cache.set(
        task.key,
        task.sceneId,
        task.assetIndex,
        decoded.resource,
        decoded.width,
        decoded.height,
        this.getEvictionContext()
      );

      this.onAssetDecoded(task.key);
    } catch {
      this.cache.releasePending(task.key);
      if (!this.disposed) {
        this.telemetry.recordFailedRequest();
      }
    } finally {
      if (this.inFlightDecodes.get(task.key) === inFlight) {
        this.inFlightDecodes.delete(task.key);
      }
      if (!this.disposed) {
        this.pumpDecodeQueue();
      }
    }
  }

  private pickHighestPriorityFetch(): QueuedFetchTask | null {
    let best: QueuedFetchTask | null = null;
    for (const task of this.fetchQueue.values()) {
      const livePriority = this.windowPriorities.get(task.key);
      if (livePriority === undefined) continue;
      task.priority = livePriority;
      if (best === null || task.priority < best.priority) {
        best = task;
      }
    }
    return best;
  }

  private pickHighestPriorityDecode(): QueuedDecodeTask | null {
    let best: QueuedDecodeTask | null = null;
    for (const task of this.decodeQueue.values()) {
      const livePriority = this.windowPriorities.get(task.key);
      if (livePriority === undefined) continue;
      task.priority = livePriority;
      if (best === null || task.priority < best.priority) {
        best = task;
      }
    }
    return best;
  }

  cancelAll(): void {
    this.fetchQueue.clear();
    this.decodeQueue.clear();
    for (const inFlight of this.inFlightFetches.values()) {
      inFlight.controller.abort();
    }
    this.inFlightFetches.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.cancelAll();
    this.inFlightDecodes.clear();
    this.windowPriorities.clear();
    this.failedCooldownUntil.clear();
  }
}
