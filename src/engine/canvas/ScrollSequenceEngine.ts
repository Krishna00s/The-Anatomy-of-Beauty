import { DecodedFrameCache } from "../cache/DecodedFrameCache";
import {
  computeBackingSize,
  computeCoverSourceRect,
} from "../composition/coverComposition";
import {
  FrameLoaderScheduler,
  type GlobalSequenceSegment,
} from "../loader/FrameLoaderScheduler";
import { TelemetryTracker } from "../telemetry/TelemetryTracker";
import {
  getAssetKey,
  loadSceneManifest,
  SCENE_CONFIGS,
} from "../timeline/scenes";
import {
  measureScrollMetrics,
  resolveScrollTarget,
  SCROLL_TIMELINE_SEGMENTS,
  TOTAL_GLOBAL_FRAMES,
  TOTAL_SCROLL_VH,
  type ScrollDiagnosticsSnapshot,
  type ScrollHeroSyncState,
  type ScrollSegmentConfig,
} from "../timeline/scrollTimeline";
import {
  DEFAULT_ENGINE_CONFIG,
  type EngineConfig,
  type PlaybackDirection,
  type SceneId,
  type SequenceManifest,
} from "../timeline/types";

export type ScrollDiagnosticsListener = (
  snapshot: ScrollDiagnosticsSnapshot
) => void;

function buildAssetLogicalLookup(
  manifest: SequenceManifest
): Map<number, number[]> {
  const map = new Map<number, number[]>();
  for (const frame of manifest.frames) {
    let list = map.get(frame.assetIndex);
    if (!list) {
      list = [];
      map.set(frame.assetIndex, list);
    }
    list.push(frame.logicalIndex);
  }
  return map;
}

/**
 * Native scroll-driven persistent Canvas 2D renderer spanning both Aadhya
 * and Meera as one continuous logical timeline driven by `segmentsConfig`.
 */
export class ScrollSequenceEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly config: EngineConfig;
  private readonly segmentsConfig: readonly ScrollSegmentConfig[];
  private readonly cache: DecodedFrameCache;
  private readonly telemetry: TelemetryTracker;
  private readonly scheduler: FrameLoaderScheduler;

  private readonly canvasResizeObserver: ResizeObserver;
  private readonly documentResizeObserver: ResizeObserver;
  private readonly manifestAbortController = new AbortController();

  private manifests = new Map<SceneId, SequenceManifest>();
  private assetLogicalLookups = new Map<SceneId, Map<number, number[]>>();
  private globalSegments: GlobalSequenceSegment[] = [];
  private manifestsReady = false;

  private scrollY = 0;
  private maxScrollY = 1;
  private introHeightPx = 0;
  private maxSequenceScrollY = 1;
  private introProgress = 0;
  private lastScrollY = 0;
  private lastScrollChangeAt = 0;
  private scrollDirection: PlaybackDirection | 0 = 0;
  private schedulerDirection: PlaybackDirection = 1;

  private requestedGlobalFrame = 0;
  private requestedLocalFrame = 0;
  private activeSceneId: SceneId = "aadhya";
  private scrollProgress = 0;

  private displayedSceneId: SceneId | null = null;
  private displayedGlobalFrame: number | null = null;
  private displayedLocalFrame: number | null = null;
  private displayedAssetIndex: number | null = null;
  private displayedAssetKey: string | null = null;

  private pendingConvergenceStartAt: number | null = null;
  private lastConvergenceMs: number | null = null;
  private readonly mountStartAt = performance.now();
  private initialVisibilityMs: number | null = null;
  private freezeStartAt: number | null = null;

  private lastScheduledGlobalFrame = -1;
  private lastScheduledDirection: PlaybackDirection = 1;

  private backingWidth = 1;
  private backingHeight = 1;
  private cssWidth = 1;
  private cssHeight = 1;
  private needsRedraw = true;
  private hasPaintedBackground = false;

  private rafId: number | null = null;
  private diagnosticsTimerId: number | null = null;
  private diagnosticsListener: ScrollDiagnosticsListener | null = null;
  private heroSyncListener: ((state: ScrollHeroSyncState) => void) | null = null;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    partialConfig?: Partial<EngineConfig>,
    segmentsConfig: readonly ScrollSegmentConfig[] = SCROLL_TIMELINE_SEGMENTS
  ) {
    this.canvas = canvas;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) {
      throw new Error("Unable to acquire 2D opaque rendering context");
    }
    this.ctx = context;
    this.config = { ...DEFAULT_ENGINE_CONFIG, ...partialConfig };
    this.segmentsConfig = segmentsConfig;

    this.cache = new DecodedFrameCache(this.config.cacheBudgetBytes);
    this.telemetry = new TelemetryTracker();
    this.scheduler = new FrameLoaderScheduler(
      this.cache,
      this.telemetry,
      this.config,
      (decodedKey) => {
        if (this.disposed) return;
        const targetKey = this.getRequestedAssetKey();
        if (decodedKey === targetKey || this.displayedAssetKey !== targetKey) {
          this.needsRedraw = true;
        }
      }
    );

    this.updateBackingSize(
      canvas.clientWidth || window.innerWidth || 1,
      canvas.clientHeight || window.innerHeight || 1
    );
    this.paintInitialBackdrop();
    this.measureMaxScroll();
    this.syncScrollState(performance.now(), false);

    this.canvasResizeObserver = new ResizeObserver((entries) => {
      if (this.disposed) return;
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          this.updateBackingSize(width, height);
        }
      }
    });
    this.canvasResizeObserver.observe(canvas);

    this.documentResizeObserver = new ResizeObserver(() => {
      if (this.disposed) return;
      this.measureMaxScroll();
    });
    this.documentResizeObserver.observe(document.documentElement);

    window.addEventListener("scroll", this.handlePassiveScroll, {
      passive: true,
    });
    window.addEventListener("resize", this.handleWindowResize, {
      passive: true,
    });

    this.startLoop();
    void this.loadAllManifests();
  }

  subscribeDiagnostics(
    listener: ScrollDiagnosticsListener,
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

  getDiagnosticsSnapshot(
    now = performance.now()
  ): ScrollDiagnosticsSnapshot {
    const frameDelta =
      this.displayedGlobalFrame !== null
        ? this.requestedGlobalFrame - this.displayedGlobalFrame
        : null;

    if (this.freezeStartAt !== null) {
      this.telemetry.recordFreezeDuration(now - this.freezeStartAt);
    }

    const aadhyaLoaded = this.cache.getSceneEntries("aadhya").length;
    const meeraLoaded = this.cache.getSceneEntries("meera").length;
    const aadhyaTotal =
      this.manifests.get("aadhya")?.logicalFrameCount ??
      this.segmentsConfig.find((s) => s.sceneId === "aadhya")?.frameCount ??
      0;
    const meeraTotal =
      this.manifests.get("meera")?.logicalFrameCount ??
      this.segmentsConfig.find((s) => s.sceneId === "meera")?.frameCount ??
      0;

    return {
      activeRenderer: "bounded",
      scrollProgress: this.scrollProgress,
      scrollY: this.scrollY,
      maxScrollY: this.maxScrollY,
      activeScene: this.activeSceneId,
      displayedScene: this.displayedSceneId,
      totalGlobalFrames: TOTAL_GLOBAL_FRAMES,
      targetFrameFloat: this.requestedGlobalFrame,
      interpolatedFrameFloat: this.requestedGlobalFrame,
      requestedGlobalFrame: this.requestedGlobalFrame,
      displayedGlobalFrame: this.displayedGlobalFrame,
      requestedLocalFrame: this.requestedLocalFrame,
      displayedLocalFrame: this.displayedLocalFrame,
      physicalAssetIndex: this.displayedAssetIndex,
      frameDelta,
      scrollDirection: this.scrollDirection,
      schedulerDirection: this.schedulerDirection,
      lastConvergenceMs: this.lastConvergenceMs,
      isConverged:
        this.displayedGlobalFrame !== null &&
        this.displayedGlobalFrame === this.requestedGlobalFrame,
      browserFps: this.telemetry.getBrowserFps(now),
      presentedFps: this.telemetry.getPresentedFps(now),
      loadedAadhyaCount: aadhyaLoaded,
      loadedMeeraCount: meeraLoaded,
      aadhyaTotalFrames: aadhyaTotal,
      meeraTotalFrames: meeraTotal,
      cachedBitmapCount: this.cache.count,
      estimatedMemoryBytes: this.cache.usedBytes,
      pendingDecodeMemoryBytes: this.cache.pendingDecodeBytes,
      cacheBudgetBytes: this.cache.maxBytes,
      transferredFrameBytes: this.telemetry.getTransferredBytes(),
      activeFetches: this.scheduler.activeFetchCount,
      queuedFetches: this.scheduler.queuedFetchCount,
      activeDecodes: this.scheduler.activeDecodeCount,
      queuedDecodes: this.scheduler.queuedDecodeCount,
      failedRequests: this.telemetry.getFailedRequests(),
      cancelledRequests: this.telemetry.getCancelledRequests(),
      duplicatePrevented: this.telemetry.getDuplicatePrevented(),
      exactPresentations: this.telemetry.getExactPresentations(),
      fallbackPresentations: this.telemetry.getFallbackPresentations(),
      avgDrawMs: this.telemetry.getAverageDrawMs(),
      lastDrawMs: this.telemetry.getLastDrawMs(),
      longestFreezeMs: this.telemetry.getLongestFreezeMs(),
      initialVisibilityMs: this.initialVisibilityMs,
      initialReadyMs: this.initialVisibilityMs,
      initialBufferProgress: this.initialVisibilityMs !== null ? 100 : 0,
      isInitialReady: this.initialVisibilityMs !== null,
      isDataConstrained: false,
      avgFetchMs: this.telemetry.getAverageFetchMs(),
      avgDecodeMs: this.telemetry.getAverageDecodeMs(),
      backingWidth: this.backingWidth,
      backingHeight: this.backingHeight,
      manifestsReady: this.manifestsReady,
    };
  }

  private readonly handlePassiveScroll = (): void => {
    // Keep passive scroll handler lightweight; rAF reads window.scrollY once per frame.
    this.lastScrollChangeAt = performance.now();
  };

  private readonly handleWindowResize = (): void => {
    if (this.disposed) return;
    this.measureMaxScroll();
    this.updateBackingSize(
      this.canvas.clientWidth || window.innerWidth || 1,
      this.canvas.clientHeight || window.innerHeight || 1
    );
  };

  subscribeHeroSync(listener: (state: ScrollHeroSyncState) => void): () => void {
    this.heroSyncListener = listener;
    listener({
      introProgress: this.introProgress,
      sequenceProgress: this.scrollProgress,
      scrollY: this.scrollY,
      introHeightPx: this.introHeightPx,
      maxScrollY: this.maxScrollY,
      activeScene: this.activeSceneId,
    });
    return () => {
      if (this.heroSyncListener === listener) {
        this.heroSyncListener = null;
      }
    };
  }

  scrollToSection(section: "hero" | "aadhya" | "meera"): void {
    let targetY = 0;
    if (section === "aadhya") {
      targetY = this.introHeightPx;
    } else if (section === "meera") {
      const aadhyaSeg = this.segmentsConfig.find((s) => s.sceneId === "aadhya");
      const aadhyaRatio = aadhyaSeg
        ? aadhyaSeg.scrollVh / Math.max(1, TOTAL_SCROLL_VH)
        : 0.655;
      targetY = Math.round(
        this.introHeightPx + this.maxSequenceScrollY * aadhyaRatio
      );
    }
    window.scrollTo({ top: targetY, behavior: "smooth" });
  }

  private measureMaxScroll(): void {
    const metrics = measureScrollMetrics();
    this.introHeightPx = metrics.introHeightPx;
    this.maxScrollY = metrics.maxScrollY;
    this.maxSequenceScrollY = metrics.maxSequenceScrollY;
  }

  private async loadAllManifests(): Promise<void> {
    try {
      const results = await Promise.all(
        this.segmentsConfig.map(async (seg) => {
          const manifest = await loadSceneManifest(
            seg.sceneId,
            this.manifestAbortController.signal
          );
          return { seg, manifest };
        })
      );

      if (this.disposed) return;

      const builtSegments: GlobalSequenceSegment[] = [];
      for (const { seg, manifest } of results) {
        this.manifests.set(seg.sceneId, manifest);
        this.assetLogicalLookups.set(
          seg.sceneId,
          buildAssetLogicalLookup(manifest)
        );
        builtSegments.push({
          manifest,
          globalStart: seg.globalStart,
          globalEnd: seg.globalStart + seg.frameCount - 1,
        });
      }

      this.globalSegments = builtSegments;
      this.manifestsReady = true;
      this.measureMaxScroll();
      this.syncScrollState(performance.now(), true);
      this.presentFrameIfReady(performance.now());
    } catch (error) {
      if (
        this.disposed ||
        this.manifestAbortController.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      this.telemetry.recordFailedRequest();
    }
  }

  private syncScrollState(now: number, forceSchedule: boolean): void {
    const currentY = Math.max(0, window.scrollY || 0);
    const deltaY = currentY - this.lastScrollY;

    if (Math.abs(deltaY) > 0.25) {
      const nextDir: PlaybackDirection = deltaY > 0 ? 1 : -1;
      this.scrollDirection = nextDir;
      this.schedulerDirection = nextDir;
      this.lastScrollChangeAt = now;
    } else if (now - this.lastScrollChangeAt > 120) {
      this.scrollDirection = 0;
    }

    this.lastScrollY = currentY;
    this.scrollY = currentY;

    this.introProgress =
      this.introHeightPx > 0
        ? Math.min(1, Math.max(0, currentY / this.introHeightPx))
        : 1;
    const sequenceScrollY = Math.max(0, currentY - this.introHeightPx);
    const progress =
      this.maxSequenceScrollY > 0
        ? Math.min(1, Math.max(0, sequenceScrollY / this.maxSequenceScrollY))
        : 0;
    const resolved = resolveScrollTarget(progress, this.segmentsConfig);

    const frameChanged = resolved.globalFrame !== this.requestedGlobalFrame;
    this.scrollProgress = resolved.scrollProgress;
    this.activeSceneId = resolved.sceneId;
    this.requestedGlobalFrame = resolved.globalFrame;
    this.requestedLocalFrame = resolved.localFrame;

      if (frameChanged) {
        this.needsRedraw = true;
        if (this.displayedGlobalFrame !== this.requestedGlobalFrame) {
          this.pendingConvergenceStartAt =
            this.lastScrollChangeAt > 0 ? this.lastScrollChangeAt : now;
          if (
            this.displayedGlobalFrame === null ||
            Math.abs(this.requestedGlobalFrame - this.displayedGlobalFrame) > 2
          ) {
            this.freezeStartAt = this.freezeStartAt ?? now;
          }
        }
      }

    if (
      this.manifestsReady &&
      (forceSchedule ||
        this.lastScheduledGlobalFrame !== this.requestedGlobalFrame ||
        this.lastScheduledDirection !== this.schedulerDirection)
    ) {
      this.lastScheduledGlobalFrame = this.requestedGlobalFrame;
      this.lastScheduledDirection = this.schedulerDirection;
      this.scheduler.scheduleGlobalWindow(
        this.globalSegments,
        TOTAL_GLOBAL_FRAMES,
        this.requestedGlobalFrame,
        this.schedulerDirection,
        this.displayedAssetKey
      );
    }
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;
      this.telemetry.recordRafTick(now);

      this.syncScrollState(now, false);
      if (this.manifestsReady) {
        this.presentFrameIfReady(now);
      }

      if (this.heroSyncListener) {
        this.heroSyncListener({
          introProgress: this.introProgress,
          sequenceProgress: this.scrollProgress,
          scrollY: this.scrollY,
          introHeightPx: this.introHeightPx,
          maxScrollY: this.maxScrollY,
          activeScene: this.activeSceneId,
          timestampMs: now,
        });
      }

      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  private getRequestedAssetKey(): string | null {
    const manifest = this.manifests.get(this.activeSceneId);
    if (!manifest) return null;
    const frameEntry = manifest.frames[this.requestedLocalFrame];
    if (!frameEntry) return null;
    return getAssetKey(manifest.scene, frameEntry.assetIndex);
  }

  private presentFrameIfReady(now: number): boolean {
    const manifest = this.manifests.get(this.activeSceneId);
    if (!manifest) return false;
    const frameEntry = manifest.frames[this.requestedLocalFrame];
    if (!frameEntry) return false;

    const targetKey = getAssetKey(manifest.scene, frameEntry.assetIndex);
    const exactCached = this.cache.get(targetKey);

    if (exactCached) {
      const isSamePhysicalAsset = this.displayedAssetKey === targetKey;
      if (isSamePhysicalAsset && !this.needsRedraw) {
        this.updateDisplayedTracking(
          manifest.scene,
          this.requestedGlobalFrame,
          this.requestedLocalFrame,
          frameEntry.assetIndex,
          targetKey
        );
        this.completeConvergenceIfReady(now);
        return true;
      }

      this.drawResource(
        exactCached.resource,
        exactCached.width,
        exactCached.height,
        manifest.scene
      );

      if (!isSamePhysicalAsset) {
        this.telemetry.recordUniquePresentation(now, false);
      }

      if (this.initialVisibilityMs === null) {
        this.initialVisibilityMs = Math.max(0, now - this.mountStartAt);
      }
      if (this.freezeStartAt !== null) {
        this.telemetry.recordFreezeDuration(now - this.freezeStartAt);
        this.freezeStartAt = null;
      }

      this.updateDisplayedTracking(
        manifest.scene,
        this.requestedGlobalFrame,
        this.requestedLocalFrame,
        frameEntry.assetIndex,
        targetKey
      );
      this.completeConvergenceIfReady(now);
      this.needsRedraw = false;
      this.hasPaintedBackground = true;
      return true;
    }

    // Exact target frame is not decoded yet: try nearest useful decoded frame from active scene.
    const nearest = this.findNearestCachedInScene(
      manifest.scene,
      this.requestedLocalFrame
    );
    if (nearest) {
      const seg = this.segmentsConfig.find(
        (s) => s.sceneId === manifest.scene
      );
      const candidateGlobal = (seg?.globalStart ?? 0) + nearest.localFrame;
      const shouldUseNearest =
        this.displayedSceneId !== manifest.scene ||
        this.displayedLocalFrame === null ||
        nearest.distance <
          Math.abs(this.displayedLocalFrame - this.requestedLocalFrame);

      if (shouldUseNearest && nearest.entry.key !== this.displayedAssetKey) {
        this.drawResource(
          nearest.entry.resource,
          nearest.entry.width,
          nearest.entry.height,
          manifest.scene
        );
        this.telemetry.recordUniquePresentation(now, true);
        if (this.initialVisibilityMs === null) {
          this.initialVisibilityMs = Math.max(0, now - this.mountStartAt);
        }
        if (
          this.freezeStartAt !== null &&
          Math.abs(candidateGlobal - this.requestedGlobalFrame) <= 2
        ) {
          this.telemetry.recordFreezeDuration(now - this.freezeStartAt);
          this.freezeStartAt = null;
        }
        this.updateDisplayedTracking(
          manifest.scene,
          candidateGlobal,
          nearest.localFrame,
          nearest.entry.assetIndex,
          nearest.entry.key
        );
        this.needsRedraw = false;
        this.hasPaintedBackground = true;
        return true;
      }
    }

    // Retain the last valid rendered frame without ever flashing blank.
    if (!this.displayedAssetKey && !this.hasPaintedBackground) {
      this.paintInitialBackdrop();
    } else if (this.needsRedraw && this.displayedAssetKey) {
      this.redrawDisplayedFrameFallback();
    }
    return false;
  }

  private findNearestCachedInScene(
    sceneId: SceneId,
    targetLocalFrame: number
  ): {
    entry: ReturnType<DecodedFrameCache["getSceneEntries"]>[number];
    localFrame: number;
    distance: number;
  } | null {
    const entries = this.cache.getSceneEntries(sceneId);
    if (entries.length === 0) return null;

    const lookup = this.assetLogicalLookups.get(sceneId);
    if (!lookup) return null;

    let bestEntry = entries[0];
    let bestLocal = targetLocalFrame;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const entry of entries) {
      const indices = lookup.get(entry.assetIndex);
      if (!indices || indices.length === 0) continue;

      for (const logicalIdx of indices) {
        const dist = Math.abs(logicalIdx - targetLocalFrame);
        if (dist < bestDistance) {
          bestDistance = dist;
          bestLocal = logicalIdx;
          bestEntry = entry;
        }
      }
    }

    if (!Number.isFinite(bestDistance)) return null;
    return { entry: bestEntry, localFrame: bestLocal, distance: bestDistance };
  }

  private updateDisplayedTracking(
    sceneId: SceneId,
    globalFrame: number,
    localFrame: number,
    assetIndex: number,
    assetKey: string
  ): void {
    const frameMoved = this.displayedAssetKey !== assetKey;
    this.displayedSceneId = sceneId;
    this.displayedGlobalFrame = globalFrame;
    this.displayedLocalFrame = localFrame;
    this.displayedAssetIndex = assetIndex;
    this.displayedAssetKey = assetKey;
    this.scheduler.setDisplayedKey(assetKey);
    if (frameMoved && this.freezeStartAt !== null) {
      const now = performance.now();
      this.telemetry.recordFreezeDuration(now - this.freezeStartAt);
      this.freezeStartAt = now;
    }
  }

  private completeConvergenceIfReady(now: number): void {
    if (
      this.pendingConvergenceStartAt !== null &&
      this.displayedGlobalFrame === this.requestedGlobalFrame
    ) {
      this.lastConvergenceMs = Math.max(
        0,
        now - this.pendingConvergenceStartAt
      );
      this.pendingConvergenceStartAt = null;
    }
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
    const drawStart = performance.now();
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
    this.telemetry.recordDrawDuration(performance.now() - drawStart);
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

    window.removeEventListener("scroll", this.handlePassiveScroll);
    window.removeEventListener("resize", this.handleWindowResize);
    this.canvasResizeObserver.disconnect();
    this.documentResizeObserver.disconnect();
    this.manifestAbortController.abort();
    this.scheduler.dispose();
    this.cache.dispose();
    this.manifests.clear();
    this.assetLogicalLookups.clear();
    this.diagnosticsListener = null;
    this.heroSyncListener = null;
  }
}
