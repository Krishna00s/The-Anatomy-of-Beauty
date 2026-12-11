import { DecodedFrameCache } from "../cache/DecodedFrameCache";
import {
  computeBackingSize,
  computeCoverSourceRect,
} from "../composition/coverComposition";
import { FrameLoaderScheduler } from "../loader/FrameLoaderScheduler";
import { TelemetryTracker } from "../telemetry/TelemetryTracker";
import {
  getAssetKey,
  loadSceneManifest,
  SCENE_CONFIGS,
} from "../timeline/scenes";
import { TimelineController } from "../timeline/TimelineController";
import {
  DEFAULT_ENGINE_CONFIG,
  type EngineConfig,
  type PlaybackDirection,
  type RendererDiagnosticsSnapshot,
  type SceneId,
  type SequenceManifest,
} from "../timeline/types";

export type DiagnosticsListener = (snapshot: RendererDiagnosticsSnapshot) => void;

/**
 * Persistent opaque Canvas 2D sequence renderer.
 * Owns a single ResizeObserver, a single rAF loop, a shared bounded decoded-frame
 * cache across scenes, and a directional manifest-driven loader/scheduler.
 */
export class SequenceRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly config: EngineConfig;
  private readonly cache: DecodedFrameCache;
  private readonly telemetry: TelemetryTracker;
  private readonly scheduler: FrameLoaderScheduler;
  private readonly timeline: TimelineController;
  private readonly resizeObserver: ResizeObserver;

  private readonly manifests = new Map<SceneId, SequenceManifest>();
  private manifestAbortController: AbortController | null = null;

  private activeSceneId: SceneId = "aadhya";
  private isManifestLoading = false;

  private displayedSceneId: SceneId | null = null;
  private displayedLogicalFrame: number | null = null;
  private displayedAssetIndex: number | null = null;
  private displayedAssetKey: string | null = null;

  private lastScheduledScene: SceneId | null = null;
  private lastScheduledFrame = -1;
  private lastScheduledDirection: PlaybackDirection = 1;

  private backingWidth = 1;
  private backingHeight = 1;
  private cssWidth = 1;
  private cssHeight = 1;
  private needsRedraw = true;
  private hasPaintedBackground = false;

  private rafId: number | null = null;
  private diagnosticsTimerId: number | null = null;
  private diagnosticsListener: DiagnosticsListener | null = null;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    initialScene: SceneId = "aadhya",
    partialConfig?: Partial<EngineConfig>
  ) {
    this.canvas = canvas;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) {
      throw new Error("Unable to acquire 2D opaque rendering context");
    }
    this.ctx = context;
    this.config = { ...DEFAULT_ENGINE_CONFIG, ...partialConfig };

    this.cache = new DecodedFrameCache(this.config.cacheBudgetBytes);
    this.telemetry = new TelemetryTracker();
    this.timeline = new TimelineController();
    this.scheduler = new FrameLoaderScheduler(
      this.cache,
      this.telemetry,
      this.config,
      (decodedKey) => {
        if (this.disposed) return;
        const targetKey = this.getRequestedAssetKey();
        if (decodedKey === targetKey) {
          this.needsRedraw = true;
        }
      }
    );

    this.activeSceneId = initialScene;
    this.updateBackingSize(
      canvas.clientWidth || window.innerWidth || 1,
      canvas.clientHeight || window.innerHeight || 1
    );
    this.paintInitialBackdrop();

    this.resizeObserver = new ResizeObserver((entries) => {
      if (this.disposed) return;
      for (const entry of entries) {
        const box = entry.contentRect;
        this.updateBackingSize(box.width, box.height);
      }
    });
    this.resizeObserver.observe(canvas);

    this.startLoop();
    void this.setScene(initialScene, { autoPlay: false });
  }

  subscribeDiagnostics(
    listener: DiagnosticsListener,
    intervalMs = 100
  ): () => void {
    this.diagnosticsListener = listener;
    listener(this.getDiagnosticsSnapshot());

    if (this.diagnosticsTimerId !== null) {
      window.clearInterval(this.diagnosticsTimerId);
    }
    this.diagnosticsTimerId = window.setInterval(() => {
      if (!this.disposed && this.diagnosticsListener) {
        this.diagnosticsListener(this.getDiagnosticsSnapshot());
      }
    }, Math.max(50, intervalMs));

    return () => {
      if (this.diagnosticsTimerId !== null) {
        window.clearInterval(this.diagnosticsTimerId);
        this.diagnosticsTimerId = null;
      }
      this.diagnosticsListener = null;
    };
  }

  async setScene(
    sceneId: SceneId,
    options?: { autoPlay?: boolean }
  ): Promise<void> {
    if (this.disposed) return;

    const shouldPlay = options?.autoPlay ?? this.timeline.playing;
    if (this.activeSceneId !== sceneId) {
      this.scheduler.cancelAll();
    }
    this.activeSceneId = sceneId;

    this.manifestAbortController?.abort();
    this.manifestAbortController = null;

    const cachedManifest = this.manifests.get(sceneId);
    if (cachedManifest) {
      this.applyLoadedManifest(cachedManifest, shouldPlay);
      return;
    }

    this.isManifestLoading = true;
    this.timeline.pause();
    this.emitDiagnosticsNow();

    const controller = new AbortController();
    this.manifestAbortController = controller;

    try {
      const manifest = await loadSceneManifest(sceneId, controller.signal);
      if (this.disposed || this.activeSceneId !== sceneId) {
        return;
      }
      this.manifests.set(sceneId, manifest);
      this.isManifestLoading = false;
      this.applyLoadedManifest(manifest, shouldPlay);
    } catch (error) {
      if (
        this.disposed ||
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      this.isManifestLoading = false;
      this.telemetry.recordFailedRequest();
      this.emitDiagnosticsNow();
    }
  }

  play(): void {
    if (this.disposed || this.isManifestLoading) return;
    if (!this.manifests.has(this.activeSceneId)) return;
    this.timeline.play();
    this.emitDiagnosticsNow();
  }

  pause(): void {
    if (this.disposed) return;
    this.timeline.pause();
    this.emitDiagnosticsNow();
  }

  togglePlay(): void {
    if (this.timeline.playing) {
      this.pause();
    } else {
      this.play();
    }
  }

  setDirection(direction: PlaybackDirection): void {
    if (this.disposed) return;
    this.timeline.setDirection(direction);
    this.syncSchedule(true);
    this.emitDiagnosticsNow();
  }

  seekToFrame(logicalFrame: number): void {
    if (this.disposed) return;
    const manifest = this.manifests.get(this.activeSceneId);
    if (!manifest) return;

    this.timeline.seek(logicalFrame);
    this.needsRedraw = true;
    this.syncSchedule(false);
    this.presentFrameIfReady(performance.now());
    this.emitDiagnosticsNow();
  }

  restart(): void {
    if (this.disposed) return;
    const manifest = this.manifests.get(this.activeSceneId);
    if (!manifest) return;

    this.timeline.restart();
    this.needsRedraw = true;
    this.syncSchedule(true);
    this.presentFrameIfReady(performance.now());
    this.emitDiagnosticsNow();
  }

  getDiagnosticsSnapshot(now = performance.now()): RendererDiagnosticsSnapshot {
    const manifest = this.manifests.get(this.activeSceneId);
    const requestedLogicalFrame = manifest
      ? this.timeline.getLogicalFrame(now)
      : 0;
    const frameCount = manifest?.logicalFrameCount ?? 0;

    let frameDelta: number | null = null;
    if (
      manifest &&
      this.displayedSceneId === this.activeSceneId &&
      this.displayedLogicalFrame !== null &&
      frameCount > 0
    ) {
      const raw = requestedLogicalFrame - this.displayedLogicalFrame;
      // Normalize signed circular delta into [-frameCount/2, frameCount/2].
      frameDelta =
        (((raw + frameCount + Math.floor(frameCount / 2)) % frameCount) -
          Math.floor(frameCount / 2));
    }

    return {
      activeScene: this.activeSceneId,
      displayedScene: this.displayedSceneId,
      logicalFrameCount: frameCount,
      requestedLogicalFrame,
      displayedLogicalFrame: this.displayedLogicalFrame,
      physicalAssetIndex: this.displayedAssetIndex,
      frameDelta,
      isPlaying: this.timeline.playing,
      direction: this.timeline.currentDirection,
      fps: manifest?.fps ?? this.timeline.currentFps,
      browserFps: this.telemetry.getBrowserFps(now),
      presentedFps: this.telemetry.getPresentedFps(now),
      cachedBitmapCount: this.cache.count,
      estimatedMemoryBytes: this.cache.usedBytes,
      pendingDecodeMemoryBytes: this.cache.pendingDecodeBytes,
      cacheBudgetBytes: this.cache.maxBytes,
      activeFetches: this.scheduler.activeFetchCount,
      queuedFetches: this.scheduler.queuedFetchCount,
      activeDecodes: this.scheduler.activeDecodeCount,
      queuedDecodes: this.scheduler.queuedDecodeCount,
      avgFetchMs: this.telemetry.getAverageFetchMs(),
      avgDecodeMs: this.telemetry.getAverageDecodeMs(),
      failedRequests: this.telemetry.getFailedRequests(),
      backingWidth: this.backingWidth,
      backingHeight: this.backingHeight,
      isManifestLoading: this.isManifestLoading,
    };
  }

  private applyLoadedManifest(
    manifest: SequenceManifest,
    shouldPlay: boolean
  ): void {
    this.timeline.configure(manifest.logicalFrameCount, manifest.fps, true);
    if (shouldPlay) {
      this.timeline.play();
    } else {
      this.timeline.pause();
    }

    this.needsRedraw = true;
    this.syncSchedule(true);
    this.presentFrameIfReady(performance.now());
    this.emitDiagnosticsNow();
  }

  private updateBackingSize(cssWidth: number, cssHeight: number): void {
    const safeCssW = Math.max(1, cssWidth);
    const safeCssH = Math.max(1, cssHeight);
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;

    const nextBacking = computeBackingSize(
      safeCssW,
      safeCssH,
      dpr,
      this.config.maxBackingPixels
    );

    if (
      nextBacking.width === this.backingWidth &&
      nextBacking.height === this.backingHeight &&
      safeCssW === this.cssWidth &&
      safeCssH === this.cssHeight
    ) {
      return;
    }

    this.cssWidth = safeCssW;
    this.cssHeight = safeCssH;

    const sizeChanged =
      this.canvas.width !== nextBacking.width ||
      this.canvas.height !== nextBacking.height;
    const trackingChanged =
      this.backingWidth !== nextBacking.width ||
      this.backingHeight !== nextBacking.height;

    if (sizeChanged) {
      this.canvas.width = nextBacking.width;
      this.canvas.height = nextBacking.height;
    }

    if (sizeChanged || trackingChanged) {
      this.backingWidth = nextBacking.width;
      this.backingHeight = nextBacking.height;
      this.hasPaintedBackground = false;
      this.needsRedraw = true;

      // Immediately re-present the last successfully rendered frame so resizing
      // never flashes blank between rAF ticks.
      if (!this.presentFrameIfReady(performance.now())) {
        this.redrawDisplayedFrameFallback();
      }
    }
  }

  private paintInitialBackdrop(): void {
    if (this.hasPaintedBackground) return;
    this.ctx.fillStyle = "#080808";
    this.ctx.fillRect(0, 0, this.backingWidth, this.backingHeight);
    this.hasPaintedBackground = true;
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;
      this.telemetry.recordRafTick(now);

      if (!this.isManifestLoading && this.manifests.has(this.activeSceneId)) {
        this.syncSchedule(false, now);
        this.presentFrameIfReady(now);
      }

      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  private getRequestedAssetKey(now = performance.now()): string | null {
    const manifest = this.manifests.get(this.activeSceneId);
    if (!manifest || manifest.logicalFrameCount <= 0) return null;
    const logicalFrame = this.timeline.getLogicalFrame(now);
    const frameEntry = manifest.frames[logicalFrame];
    if (!frameEntry) return null;
    return getAssetKey(manifest.scene, frameEntry.assetIndex);
  }

  private syncSchedule(force: boolean, now = performance.now()): void {
    const manifest = this.manifests.get(this.activeSceneId);
    if (!manifest) return;

    const requestedFrame = this.timeline.getLogicalFrame(now);
    const direction = this.timeline.currentDirection;

    if (
      !force &&
      this.lastScheduledScene === manifest.scene &&
      this.lastScheduledFrame === requestedFrame &&
      this.lastScheduledDirection === direction
    ) {
      return;
    }

    this.lastScheduledScene = manifest.scene;
    this.lastScheduledFrame = requestedFrame;
    this.lastScheduledDirection = direction;

    this.scheduler.scheduleWindow(
      manifest,
      requestedFrame,
      direction,
      this.displayedAssetKey
    );
  }

  private presentFrameIfReady(now: number): boolean {
    const manifest = this.manifests.get(this.activeSceneId);
    if (!manifest || manifest.logicalFrameCount <= 0) {
      return false;
    }

    const requestedFrame = this.timeline.getLogicalFrame(now);
    const frameEntry = manifest.frames[requestedFrame];
    if (!frameEntry) {
      return false;
    }

    const targetKey = getAssetKey(manifest.scene, frameEntry.assetIndex);
    const cached = this.cache.get(targetKey);

    if (!cached) {
      // Keep the last successfully rendered frame visible while loading.
      if (!this.displayedAssetKey && !this.hasPaintedBackground) {
        this.paintInitialBackdrop();
      }
      return false;
    }

    const isSamePhysicalAsset = this.displayedAssetKey === targetKey;
    if (isSamePhysicalAsset && !this.needsRedraw) {
      // Same physical asset (deduplicated frame): logical index advances without redundant draw.
      if (
        this.displayedSceneId !== manifest.scene ||
        this.displayedLogicalFrame !== requestedFrame
      ) {
        this.displayedSceneId = manifest.scene;
        this.displayedLogicalFrame = requestedFrame;
        this.displayedAssetIndex = frameEntry.assetIndex;
      }
      return true;
    }

    this.drawResource(cached.resource, cached.width, cached.height, manifest.scene);

    if (!isSamePhysicalAsset) {
      this.telemetry.recordUniquePresentation(now);
    }

    this.displayedSceneId = manifest.scene;
    this.displayedLogicalFrame = requestedFrame;
    this.displayedAssetIndex = frameEntry.assetIndex;
    this.displayedAssetKey = targetKey;
    this.scheduler.setDisplayedKey(targetKey);
    this.needsRedraw = false;
    this.hasPaintedBackground = true;
    return true;
  }

  private redrawDisplayedFrameFallback(): void {
    if (!this.displayedAssetKey || !this.displayedSceneId) {
      this.paintInitialBackdrop();
      return;
    }
    const cached = this.cache.peek(this.displayedAssetKey);
    if (!cached) {
      this.paintInitialBackdrop();
      return;
    }
    this.drawResource(
      cached.resource,
      cached.width,
      cached.height,
      this.displayedSceneId
    );
    this.needsRedraw = false;
    this.hasPaintedBackground = true;
  }

  private drawResource(
    resource: CanvasImageSource,
    sourceWidth: number,
    sourceHeight: number,
    sceneId: SceneId
  ): void {
    const focalPoint = SCENE_CONFIGS[sceneId].focalPoint;
    const { sx, sy, sw, sh } = computeCoverSourceRect(
      sourceWidth,
      sourceHeight,
      this.backingWidth,
      this.backingHeight,
      focalPoint
    );

    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = "high";
    this.ctx.drawImage(
      resource,
      sx,
      sy,
      sw,
      sh,
      0,
      0,
      this.backingWidth,
      this.backingHeight
    );
  }

  private emitDiagnosticsNow(): void {
    if (!this.disposed && this.diagnosticsListener) {
      this.diagnosticsListener(this.getDiagnosticsSnapshot());
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.diagnosticsTimerId !== null) {
      window.clearInterval(this.diagnosticsTimerId);
      this.diagnosticsTimerId = null;
    }

    this.manifestAbortController?.abort();
    this.manifestAbortController = null;
    this.resizeObserver.disconnect();
    this.scheduler.dispose();
    this.cache.dispose();
    this.manifests.clear();
    this.diagnosticsListener = null;
  }
}
