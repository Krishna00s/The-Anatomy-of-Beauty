import Lenis from "lenis";
import {
  computeBackingSize,
  computeCoverSourceRect,
} from "../composition/coverComposition";
import { TelemetryTracker } from "../telemetry/TelemetryTracker";
import {
  getAssetKey,
  getAssetUrl,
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

export interface BufferingState {
  progress: number;
  isReady: boolean;
  hasVisibleFrame: boolean;
}

export type BufferingListener = (state: BufferingState) => void;
export type ScrollDiagnosticsListener = (
  snapshot: ScrollDiagnosticsSnapshot
) => void;

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

interface GlobalFrameMeta {
  globalIndex: number;
  sceneId: SceneId;
  localIndex: number;
  assetIndex: number;
  assetKey: string;
  url: string;
  bytes: number;
  width: number;
  height: number;
}

interface LoadedFrameRecord {
  meta: GlobalFrameMeta;
  img: HTMLImageElement;
  lastUsedSeq: number;
}

interface RetryState {
  attempts: number;
  nextRetryAt: number;
}

const INITIAL_BUFFER_TARGET = 28;
const INITIAL_MIN_READY_FRAMES = 14;
const INITIAL_GRACE_MS = 2500;
const CONCURRENT_LOAD_LIMIT = 6;
const SCHEDULER_POLL_MS = 60;
const MAX_RETRIES = 2;

function detectDeviceProfile(): {
  isMobileProfile: boolean;
  isDataConstrained: boolean;
  prefersReducedMotion: boolean;
} {
  if (typeof window === "undefined") {
    return {
      isMobileProfile: false,
      isDataConstrained: false,
      prefersReducedMotion: false,
    };
  }

  const isNarrow = (window.innerWidth || 1024) <= 768;
  const isCoarse =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  const saveData = Boolean(conn?.saveData);
  const slowNet =
    conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g";

  return {
    isMobileProfile: isNarrow || isCoarse,
    isDataConstrained: saveData || slowNet,
    prefersReducedMotion,
  };
}

function buildCoverageAnchors(
  segments: readonly ScrollSegmentConfig[]
): number[] {
  const anchors = new Set<number>();
  // Critical scene entry, midpoint, and end anchors first so both scenes become jump-ready on Slow 4G.
  for (const seg of segments) {
    anchors.add(seg.globalStart);
    anchors.add(seg.globalStart + Math.floor(seg.frameCount / 2));
    anchors.add(seg.globalStart + seg.frameCount - 1);
  }
  for (const seg of segments) {
    const start = seg.globalStart;
    const end = seg.globalStart + seg.frameCount - 1;
    const step = Math.max(24, Math.round(seg.frameCount / 8));
    for (let g = start + step; g < end; g += step) {
      anchors.add(g);
    }
  }
  return Array.from(anchors);
}

/**
 * Portfolio-inspired persistent Canvas 2D scroll sequence renderer:
 * - Lenis smooth wheel scrolling + unified rAF lifecycle
 * - Separate target, interpolated current (0.1 @ 60Hz), requested, and displayed frames
 * - Reliable initial buffering + distributed cross-scene coverage anchors
 * - Persistent HTMLImageElement cache with 6 concurrent non-aborting loads
 * - Device-adaptive mobile memory and reduced-data safeguards
 */
export class PortfolioSequenceEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly config: EngineConfig;
  private readonly segmentsConfig: readonly ScrollSegmentConfig[];
  private readonly telemetry = new TelemetryTracker();

  private readonly canvasResizeObserver: ResizeObserver;
  private readonly documentResizeObserver: ResizeObserver;
  private readonly manifestAbortController = new AbortController();

  private readonly isMobileProfile: boolean;
  private readonly isDataConstrained: boolean;
  private readonly prefersReducedMotion: boolean;
  private readonly maxRetainedImages: number;
  private readonly maxBackgroundRadius: number;
  private readonly coverageAnchors: readonly number[];
  private readonly coverageAnchorSet: ReadonlySet<number>;

  private lenis: Lenis | null = null;
  private manifests = new Map<SceneId, SequenceManifest>();
  private globalFrames: GlobalFrameMeta[] = [];
  private manifestsReady = false;

  private readonly loadedImages = new Map<number, LoadedFrameRecord>();
  private readonly inFlightLoads = new Map<number, Promise<void>>();
  private readonly failedRetries = new Map<number, RetryState>();
  private accessSeq = 0;

  private scrollY = 0;
  private maxScrollY = 1;
  private introHeightPx = 0;
  private maxSequenceScrollY = 1;
  private introProgress = 0;
  private lastScrollY = 0;
  private lastScrollChangeAt = 0;
  private scrollDirection: PlaybackDirection | 0 = 0;
  private schedulerDirection: PlaybackDirection = 1;
  private scrollProgress = 0;

  private targetFrameFloat = 0;
  private currentFrameFloat = 0;
  private requestedGlobalFrame = 0;
  private requestedLocalFrame = 0;
  private activeSceneId: SceneId = "aadhya";

  private displayedSceneId: SceneId | null = null;
  private displayedGlobalFrame: number | null = null;
  private displayedLocalFrame: number | null = null;
  private displayedAssetIndex: number | null = null;
  private displayedAssetKey: string | null = null;

  private readonly mountStartAt = performance.now();
  private lastTickAt = performance.now();
  private initialStartFrame = 0;
  private initialBufferFrames: number[] = [];
  private initialSettledCount = 0;
  private initialSuccessCount = 0;
  private observedFetchEmaMs = 0;
  private observedFetchSamples = 0;
  private initialVisibilityMs: number | null = null;
  private initialReadyMs: number | null = null;
  private isInitialReady = false;
  private lastBufferingEmission: BufferingState = {
    progress: 0,
    isReady: false,
    hasVisibleFrame: false,
  };
  private bufferingListener: BufferingListener | null = null;
  private initialGraceTimerId: number | null = null;

  private pendingConvergenceStartAt: number | null = null;
  private lastConvergenceMs: number | null = null;
  private freezeStartAt: number | null = null;

  private backingWidth = 1;
  private backingHeight = 1;
  private cssWidth = 1;
  private cssHeight = 1;
  private needsRedraw = true;
  private hasPaintedBackground = false;

  private rafId: number | null = null;
  private schedulerIntervalId: number | null = null;
  private diagnosticsTimerId: number | null = null;
  private diagnosticsListener: ScrollDiagnosticsListener | null = null;
  private heroSyncListener: ((state: ScrollHeroSyncState) => void) | null = null;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    onBufferingChange?: BufferingListener,
    partialConfig?: Partial<EngineConfig>,
    segmentsConfig: readonly ScrollSegmentConfig[] = SCROLL_TIMELINE_SEGMENTS
  ) {
    this.canvas = canvas;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) {
      throw new Error("Unable to acquire 2D opaque rendering context");
    }
    this.ctx = context;
    this.bufferingListener = onBufferingChange ?? null;
    this.config = { ...DEFAULT_ENGINE_CONFIG, ...partialConfig };
    this.segmentsConfig = segmentsConfig;

    const profile = detectDeviceProfile();
    this.isMobileProfile = profile.isMobileProfile;
    this.isDataConstrained = profile.isDataConstrained;
    this.prefersReducedMotion = profile.prefersReducedMotion;

    if (this.isDataConstrained) {
      this.maxRetainedImages = 96;
      this.maxBackgroundRadius = 32;
    } else if (this.isMobileProfile) {
      // Keep background fill strictly inside retention radius (~221 nearby + anchors <= 260)
      // so mobile never enters a fetch/evict ping-pong loop when stationary.
      this.maxRetainedImages = 260;
      this.maxBackgroundRadius = 110;
    } else {
      this.maxRetainedImages = TOTAL_GLOBAL_FRAMES;
      this.maxBackgroundRadius = TOTAL_GLOBAL_FRAMES;
    }

    this.coverageAnchors = buildCoverageAnchors(this.segmentsConfig);
    this.coverageAnchorSet = new Set(this.coverageAnchors);

    this.updateBackingSize(
      canvas.clientWidth || window.innerWidth || 1,
      canvas.clientHeight || window.innerHeight || 1
    );
    this.paintInitialBackdrop();
    this.measureMaxScroll();
    this.syncScrollTarget(performance.now(), true);

    if (!this.prefersReducedMotion) {
      this.lenis = new Lenis({
        duration: 1.0,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        syncTouch: false,
        anchors: { duration: 1.0 },
      });
    }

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
    void this.initializeManifestsAndBuffer();
  }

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

    if (this.lenis && !this.prefersReducedMotion) {
      this.lenis.scrollTo(targetY, { duration: 1.0 });
    } else {
      window.scrollTo({
        top: targetY,
        behavior: this.prefersReducedMotion ? "auto" : "smooth",
      });
    }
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
        ? Math.round(this.targetFrameFloat) - this.displayedGlobalFrame
        : null;

    if (this.freezeStartAt !== null) {
      this.telemetry.recordFreezeDuration(now - this.freezeStartAt);
    }

    let loadedAadhya = 0;
    let loadedMeera = 0;
    for (const record of this.loadedImages.values()) {
      if (record.meta.sceneId === "aadhya") {
        loadedAadhya += 1;
      } else {
        loadedMeera += 1;
      }
    }

    return {
      activeRenderer: "portfolio",
      scrollProgress: this.scrollProgress,
      scrollY: this.scrollY,
      maxScrollY: this.maxScrollY,
      activeScene: this.activeSceneId,
      displayedScene: this.displayedSceneId,
      totalGlobalFrames: TOTAL_GLOBAL_FRAMES,
      targetFrameFloat: this.targetFrameFloat,
      interpolatedFrameFloat: this.currentFrameFloat,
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
        this.displayedGlobalFrame === Math.round(this.targetFrameFloat),
      browserFps: this.telemetry.getBrowserFps(now),
      presentedFps: this.telemetry.getPresentedFps(now),
      loadedAadhyaCount: loadedAadhya,
      loadedMeeraCount: loadedMeera,
      aadhyaTotalFrames:
        this.manifests.get("aadhya")?.logicalFrameCount ??
        this.segmentsConfig.find((s) => s.sceneId === "aadhya")?.frameCount ??
        0,
      meeraTotalFrames:
        this.manifests.get("meera")?.logicalFrameCount ??
        this.segmentsConfig.find((s) => s.sceneId === "meera")?.frameCount ??
        0,
      cachedBitmapCount: this.loadedImages.size,
      estimatedMemoryBytes: 0,
      pendingDecodeMemoryBytes: 0,
      cacheBudgetBytes: 0,
      transferredFrameBytes: this.telemetry.getTransferredBytes(),
      activeFetches: this.inFlightLoads.size,
      queuedFetches: Math.max(
        0,
        TOTAL_GLOBAL_FRAMES - this.loadedImages.size - this.inFlightLoads.size
      ),
      activeDecodes: 0,
      queuedDecodes: 0,
      failedRequests: this.telemetry.getFailedRequests(),
      cancelledRequests: this.telemetry.getCancelledRequests(),
      duplicatePrevented: this.telemetry.getDuplicatePrevented(),
      exactPresentations: this.telemetry.getExactPresentations(),
      fallbackPresentations: this.telemetry.getFallbackPresentations(),
      avgDrawMs: this.telemetry.getAverageDrawMs(),
      lastDrawMs: this.telemetry.getLastDrawMs(),
      longestFreezeMs: this.telemetry.getLongestFreezeMs(),
      initialVisibilityMs: this.initialVisibilityMs,
      initialReadyMs: this.initialReadyMs,
      initialBufferProgress: this.lastBufferingEmission.progress,
      isInitialReady: this.isInitialReady,
      isDataConstrained: this.isDataConstrained,
      avgFetchMs: this.telemetry.getAverageFetchMs(),
      avgDecodeMs: 0,
      backingWidth: this.backingWidth,
      backingHeight: this.backingHeight,
      manifestsReady: this.manifestsReady,
    };
  }

  private readonly handlePassiveScroll = (): void => {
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

  private measureMaxScroll(): void {
    const metrics = measureScrollMetrics();
    this.introHeightPx = metrics.introHeightPx;
    this.maxScrollY = metrics.maxScrollY;
    this.maxSequenceScrollY = metrics.maxSequenceScrollY;
  }

  private async initializeManifestsAndBuffer(): Promise<void> {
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

      const builtFrames: GlobalFrameMeta[] = [];
      for (const { seg, manifest } of results) {
        this.manifests.set(seg.sceneId, manifest);
        for (let localIdx = 0; localIdx < seg.frameCount; localIdx += 1) {
          const frameEntry = manifest.frames[localIdx];
          if (!frameEntry) continue;
          const asset = manifest.uniqueAssets[frameEntry.assetIndex];
          builtFrames.push({
            globalIndex: seg.globalStart + localIdx,
            sceneId: seg.sceneId,
            localIndex: localIdx,
            assetIndex: frameEntry.assetIndex,
            assetKey: getAssetKey(seg.sceneId, frameEntry.assetIndex),
            url: getAssetUrl(manifest, frameEntry.assetIndex),
            bytes: asset?.bytes ?? 0,
            width: manifest.width,
            height: manifest.height,
          });
        }
      }

      this.globalFrames = builtFrames;
      this.manifestsReady = true;
      this.measureMaxScroll();
      this.syncScrollTarget(performance.now(), true);

      // Build critical initial buffer (28 frames) around starting scroll position.
      const startFrame = Math.round(this.targetFrameFloat);
      this.initialStartFrame = startFrame;
      this.initialBufferFrames = this.buildInitialBufferOrder(startFrame);

      this.initialGraceTimerId = window.setTimeout(() => {
        if (!this.disposed && !this.isInitialReady) {
          if (this.initialVisibilityMs !== null || this.initialSettledCount >= this.initialBufferFrames.length) {
            this.markInitialReady(performance.now());
          }
        }
      }, INITIAL_GRACE_MS);

      // Start background priority loop (60 ms) + immediate pump.
      this.schedulerIntervalId = window.setInterval(() => {
        if (!this.disposed) {
          this.pumpLoadQueue();
        }
      }, SCHEDULER_POLL_MS);

      this.pumpLoadQueue();
    } catch (error) {
      if (
        this.disposed ||
        this.manifestAbortController.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        return;
      }
      this.telemetry.recordFailedRequest();
      this.markInitialReady(performance.now());
    }
  }

  private buildInitialBufferOrder(startFrame: number): number[] {
    const order: number[] = [];
    const seen = new Set<number>();
    const add = (idx: number) => {
      if (idx < 0 || idx >= TOTAL_GLOBAL_FRAMES || seen.has(idx)) return;
      seen.add(idx);
      order.push(idx);
    };

    // 1. Initial visible frame, 2. Immediately adjacent, 3. Key scene entry/mid/end anchors
    // (guarantees Slow 4G deep jumps land in the right scene early), 4. Nearby forward/backward.
    add(startFrame);
    for (let offset = 1; offset <= 3; offset += 1) {
      add(startFrame + offset);
      add(startFrame - offset);
    }
    for (const anchor of this.coverageAnchors) {
      if (order.length >= Math.min(INITIAL_BUFFER_TARGET, 14)) break;
      add(anchor);
    }
    for (let offset = 4; offset <= 21; offset += 1) {
      if (order.length >= INITIAL_BUFFER_TARGET) break;
      add(startFrame + offset);
    }
    for (let offset = 4; offset <= 8; offset += 1) {
      if (order.length >= INITIAL_BUFFER_TARGET) break;
      add(startFrame - offset);
    }
    for (const anchor of this.coverageAnchors) {
      if (order.length >= INITIAL_BUFFER_TARGET) break;
      add(anchor);
    }
    // Backfill forward if near start/end of sequence.
    for (let offset = 1; order.length < INITIAL_BUFFER_TARGET && offset < TOTAL_GLOBAL_FRAMES; offset += 1) {
      add(startFrame + offset);
      if (order.length < INITIAL_BUFFER_TARGET) add(startFrame - offset);
    }

    return order;
  }

  private syncScrollTarget(now: number, snapCurrent = false): void {
    const currentY = Math.max(
      0,
      this.lenis && !this.prefersReducedMotion
        ? this.lenis.scroll
        : window.scrollY || 0
    );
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
    const targetChanged =
      Math.abs(resolved.targetFrameFloat - this.targetFrameFloat) > 0.0001;

    this.scrollProgress = resolved.scrollProgress;
    this.targetFrameFloat = resolved.targetFrameFloat;

    if (snapCurrent || this.prefersReducedMotion) {
      this.currentFrameFloat = this.targetFrameFloat;
    }

    if (targetChanged) {
      const roundedTarget = Math.min(
        TOTAL_GLOBAL_FRAMES - 1,
        Math.max(0, Math.round(this.targetFrameFloat))
      );
      if (this.displayedGlobalFrame !== roundedTarget) {
        this.pendingConvergenceStartAt =
          this.lastScrollChangeAt > 0 ? this.lastScrollChangeAt : now;
      }
    }
  }

  private updateInterpolatedFrame(now: number): void {
    const rawDeltaMs = Math.max(0, now - this.lastTickAt);
    this.lastTickAt = now;
    // Cap deltaTime at 100 ms to avoid erratic leaps after tab-switch gaps.
    const dt = Math.min(rawDeltaMs, 100);

    // Lenis already provides restrained scroll easing on desktop while native touch
    // handles mobile scrolling directly; avoid double-smoothing or chasing old targets.
    if (this.prefersReducedMotion || this.lenis) {
      this.currentFrameFloat = this.targetFrameFloat;
    } else {
      const diff = this.targetFrameFloat - this.currentFrameFloat;
      if (Math.abs(diff) > 0.001) {
        const alpha = 1 - Math.pow(0.9, dt / (1000 / 60));
        this.currentFrameFloat += diff * alpha;
      } else {
        this.currentFrameFloat = this.targetFrameFloat;
      }
    }

    const nextRequested = Math.min(
      TOTAL_GLOBAL_FRAMES - 1,
      Math.max(0, Math.round(this.currentFrameFloat))
    );

    if (nextRequested !== this.requestedGlobalFrame) {
      this.requestedGlobalFrame = nextRequested;
      this.needsRedraw = true;
    }

    const meta = this.globalFrames[this.requestedGlobalFrame];
    if (meta) {
      this.activeSceneId = meta.sceneId;
      this.requestedLocalFrame = meta.localIndex;
    } else {
      // Before manifests resolve, infer scene cleanly from segments.
      for (const seg of this.segmentsConfig) {
        if (
          this.requestedGlobalFrame >= seg.globalStart &&
          this.requestedGlobalFrame < seg.globalStart + seg.frameCount
        ) {
          this.activeSceneId = seg.sceneId;
          this.requestedLocalFrame =
            this.requestedGlobalFrame - seg.globalStart;
          break;
        }
      }
    }

    const roundedTarget = Math.min(
      TOTAL_GLOBAL_FRAMES - 1,
      Math.max(0, Math.round(this.targetFrameFloat))
    );
    if (
      this.displayedGlobalFrame === null ||
      Math.abs(roundedTarget - this.displayedGlobalFrame) > 2
    ) {
      if (this.freezeStartAt === null && this.manifestsReady) {
        this.freezeStartAt = now;
      } else if (this.freezeStartAt !== null) {
        this.telemetry.recordFreezeDuration(now - this.freezeStartAt);
      }
    } else if (this.freezeStartAt !== null) {
      this.telemetry.recordFreezeDuration(now - this.freezeStartAt);
      this.freezeStartAt = null;
    }
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.disposed) return;
      this.telemetry.recordRafTick(now);

      this.lenis?.raf(now);
      this.syncScrollTarget(now, false);
      this.updateInterpolatedFrame(now);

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

  private isRecordUsable(record: LoadedFrameRecord | undefined): boolean {
    return Boolean(
      record && record.img.complete && record.img.naturalWidth > 0
    );
  }

  private getSceneBounds(sceneId: SceneId): { start: number; end: number } {
    for (const seg of this.segmentsConfig) {
      if (seg.sceneId === sceneId) {
        return {
          start: seg.globalStart,
          end: seg.globalStart + seg.frameCount - 1,
        };
      }
    }
    return { start: 0, end: TOTAL_GLOBAL_FRAMES - 1 };
  }

  private presentFrameIfReady(now: number): boolean {
    const meta = this.globalFrames[this.requestedGlobalFrame];
    if (!meta) return false;

    const exactRecord = this.loadedImages.get(meta.globalIndex);
    if (exactRecord && this.isRecordUsable(exactRecord)) {
      exactRecord.lastUsedSeq = ++this.accessSeq;
      const isSameAsset = this.displayedAssetKey === meta.assetKey;

      if (isSameAsset && !this.needsRedraw) {
        this.updateDisplayedTracking(meta);
        this.completeConvergenceIfReady(now);
        return true;
      }

      this.drawImageRecord(exactRecord, meta.sceneId);
      if (!isSameAsset) {
        this.telemetry.recordUniquePresentation(now, false);
      }
      this.updateDisplayedTracking(meta);
      this.completeConvergenceIfReady(now);
      this.needsRedraw = false;
      this.hasPaintedBackground = true;
      this.markFirstVisibleIfNeeded(now);
      return true;
    }

    // Exact target frame not loaded yet: search bidirectionally within intended scene only.
    const fallback = this.findNearestLoadedInScene(
      meta.sceneId,
      meta.globalIndex
    );

    if (fallback) {
      const candidateMeta = fallback.meta;
      const isSameSceneAsDisplayed = this.displayedSceneId === meta.sceneId;
      const currentDist =
        this.displayedGlobalFrame !== null && isSameSceneAsDisplayed
          ? Math.abs(this.displayedGlobalFrame - meta.globalIndex)
          : Number.POSITIVE_INFINITY;
      const candidateDist = Math.abs(
        candidateMeta.globalIndex - meta.globalIndex
      );

      // Avoid backward stepping jitter during forward motion unless current displayed is much worse.
      const isOppositeAdvance =
        isSameSceneAsDisplayed &&
        this.displayedGlobalFrame !== null &&
        ((this.scrollDirection === 1 &&
          candidateMeta.globalIndex < this.displayedGlobalFrame) ||
          (this.scrollDirection === -1 &&
            candidateMeta.globalIndex > this.displayedGlobalFrame));

      const shouldUseFallback =
        !isSameSceneAsDisplayed ||
        this.displayedGlobalFrame === null ||
        (!isOppositeAdvance && candidateDist < currentDist) ||
        candidateDist + 2 < currentDist;

      if (shouldUseFallback && candidateMeta.assetKey !== this.displayedAssetKey) {
        fallback.lastUsedSeq = ++this.accessSeq;
        this.drawImageRecord(fallback, candidateMeta.sceneId);
        this.telemetry.recordUniquePresentation(now, true);
        this.updateDisplayedTracking(candidateMeta);
        this.needsRedraw = false;
        this.hasPaintedBackground = true;
        this.markFirstVisibleIfNeeded(now);
        return true;
      }
    }

    // Retain the last valid image (or backdrop on first paint); never clear valid Canvas frames.
    if (!this.displayedAssetKey && !this.hasPaintedBackground) {
      this.paintInitialBackdrop();
    } else if (this.needsRedraw && this.displayedAssetKey) {
      this.redrawDisplayedFrameFallback();
    }
    return false;
  }

  private findNearestLoadedInScene(
    sceneId: SceneId,
    targetGlobal: number
  ): LoadedFrameRecord | null {
    const { start, end } = this.getSceneBounds(sceneId);
    const maxSpan = end - start;
    const preferForward = this.schedulerDirection === 1;

    for (let offset = 1; offset <= maxSpan; offset += 1) {
      const firstIdx = preferForward
        ? targetGlobal + offset
        : targetGlobal - offset;
      const secondIdx = preferForward
        ? targetGlobal - offset
        : targetGlobal + offset;

      if (firstIdx >= start && firstIdx <= end) {
        const rec = this.loadedImages.get(firstIdx);
        if (this.isRecordUsable(rec)) return rec!;
      }
      if (secondIdx >= start && secondIdx <= end) {
        const rec = this.loadedImages.get(secondIdx);
        if (this.isRecordUsable(rec)) return rec!;
      }
    }
    return null;
  }

  private pumpLoadQueue(): void {
    if (this.disposed || !this.manifestsReady || this.globalFrames.length === 0) {
      return;
    }

    const now = performance.now();
    const candidates: number[] = [];
    const candidateSet = new Set<number>();

    const tryEnqueueCandidate = (globalIdx: number): boolean => {
      if (globalIdx < 0 || globalIdx >= TOTAL_GLOBAL_FRAMES) return false;
      if (candidateSet.has(globalIdx)) return false;
      if (this.loadedImages.has(globalIdx)) return false;
      if (this.inFlightLoads.has(globalIdx)) {
        this.telemetry.recordDuplicatePrevented();
        return false;
      }
      const retry = this.failedRetries.get(globalIdx);
      if (retry) {
        if (retry.attempts > MAX_RETRIES || now < retry.nextRetryAt) {
          return false;
        }
      }
      candidateSet.add(globalIdx);
      candidates.push(globalIdx);
      return candidates.length >= CONCURRENT_LOAD_LIMIT - this.inFlightLoads.size;
    };

    const slotsAvailable = CONCURRENT_LOAD_LIMIT - this.inFlightLoads.size;
    if (slotsAvailable <= 0) return;

    const targetAnchor = Math.min(
      TOTAL_GLOBAL_FRAMES - 1,
      Math.max(0, Math.round(this.targetFrameFloat))
    );
    const currentAnchor = Math.min(
      TOTAL_GLOBAL_FRAMES - 1,
      Math.max(0, Math.round(this.currentFrameFloat))
    );
    const scrolledAwayFromStart =
      Math.abs(targetAnchor - this.initialStartFrame) > 6;
    const allowInitialBackfill =
      Math.abs(targetAnchor - this.initialStartFrame) <= this.maxBackgroundRadius;

    const enqueueInitialBuffer = () => {
      for (const idx of this.initialBufferFrames) {
        // On mobile retention caps, never re-fetch distant startup frames that would immediately evict.
        if (
          this.maxBackgroundRadius < TOTAL_GLOBAL_FRAMES &&
          !this.coverageAnchorSet.has(idx) &&
          Math.abs(idx - targetAnchor) > this.maxBackgroundRadius
        ) {
          continue;
        }
        if (tryEnqueueCandidate(idx)) break;
      }
    };

    const enqueueActiveNeighborhood = () => {
      if (!tryEnqueueCandidate(targetAnchor)) {
        tryEnqueueCandidate(currentAnchor);
      }
      for (
        let offset = 1;
        offset <= 12 && candidates.length < slotsAvailable;
        offset += 1
      ) {
        const first = targetAnchor + offset * this.schedulerDirection;
        const second = targetAnchor - offset * this.schedulerDirection;
        if (tryEnqueueCandidate(first)) break;
        if (tryEnqueueCandidate(second)) break;
        if (currentAnchor !== targetAnchor) {
          if (tryEnqueueCandidate(currentAnchor + offset * this.schedulerDirection)) break;
          if (tryEnqueueCandidate(currentAnchor - offset * this.schedulerDirection)) break;
        }
      }
    };

    // Latest-target-wins: when user jumps or scrolls away early, prioritize current target
    // ahead of speculative remaining startup buffer frames.
    if (scrolledAwayFromStart) {
      enqueueActiveNeighborhood();
      if (allowInitialBackfill && candidates.length < slotsAvailable) {
        enqueueInitialBuffer();
      }
    } else {
      enqueueInitialBuffer();
      if (candidates.length < slotsAvailable) {
        enqueueActiveNeighborhood();
      }
    }

    // Priority 2: Representative scene entry, end, and distributed coverage frames.
    if (candidates.length < slotsAvailable) {
      for (const anchor of this.coverageAnchors) {
        if (tryEnqueueCandidate(anchor)) break;
      }
    }

    // Priority 3: Continuous bidirectional outward fill around target (adapting to observed
    // network throughput on mobile without relying solely on navigator.connection).
    if (candidates.length < slotsAvailable) {
      const slowMobileNetwork =
        this.isMobileProfile &&
        this.observedFetchSamples >= 6 &&
        this.observedFetchEmaMs > 420;
      const effectiveRadius = slowMobileNetwork
        ? Math.min(this.maxBackgroundRadius, 40)
        : this.maxBackgroundRadius;

      for (
        let offset = 1;
        offset <= effectiveRadius && candidates.length < slotsAvailable;
        offset += 1
      ) {
        const first = targetAnchor + offset * this.schedulerDirection;
        const second = targetAnchor - offset * this.schedulerDirection;
        if (tryEnqueueCandidate(first)) break;
        if (tryEnqueueCandidate(second)) break;
      }
    }

    for (const globalIdx of candidates) {
      this.startFrameLoad(globalIdx);
    }
  }

  private startFrameLoad(globalIndex: number): void {
    const meta = this.globalFrames[globalIndex];
    if (!meta || this.loadedImages.has(globalIndex) || this.inFlightLoads.has(globalIndex)) {
      return;
    }

    const startedAt = performance.now();
    const isInitialMember = this.initialBufferFrames.includes(globalIndex);

    const promise = new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = "async";

      img.onload = () => {
        if (this.disposed) {
          resolve();
          return;
        }

        if (img.naturalWidth <= 0) {
          this.handleLoadFailure(globalIndex, isInitialMember);
          resolve();
          return;
        }

        const fetchDurationMs = performance.now() - startedAt;
        this.telemetry.recordFetchDuration(fetchDurationMs);
        this.observedFetchSamples += 1;
        this.observedFetchEmaMs =
          this.observedFetchSamples === 1
            ? fetchDurationMs
            : this.observedFetchEmaMs * 0.75 + fetchDurationMs * 0.25;
        this.telemetry.recordTransferredBytes(meta.bytes);
        this.failedRetries.delete(globalIndex);

        this.loadedImages.set(globalIndex, {
          meta,
          img,
          lastUsedSeq: ++this.accessSeq,
        });
        this.enforceMobileRetentionCap();

        if (isInitialMember) {
          this.initialSettledCount += 1;
          this.initialSuccessCount += 1;
          this.evaluateInitialProgress();
        }

        const now = performance.now();
        if (
          globalIndex === this.requestedGlobalFrame ||
          meta.sceneId === this.activeSceneId
        ) {
          this.needsRedraw = true;
          this.presentFrameIfReady(now);
        }

        resolve();
      };

      img.onerror = () => {
        if (!this.disposed) {
          this.handleLoadFailure(globalIndex, isInitialMember);
        }
        resolve();
      };

      img.src = meta.url;
    }).finally(() => {
      this.inFlightLoads.delete(globalIndex);
      if (!this.disposed) {
        this.pumpLoadQueue();
      }
    });

    this.inFlightLoads.set(globalIndex, promise);
  }

  private handleLoadFailure(globalIndex: number, isInitialMember: boolean): void {
    this.telemetry.recordFailedRequest();
    const prev = this.failedRetries.get(globalIndex);
    const nextAttempts = (prev?.attempts ?? 0) + 1;
    const backoffMs = nextAttempts === 1 ? 500 : 1500;
    this.failedRetries.set(globalIndex, {
      attempts: nextAttempts,
      nextRetryAt: performance.now() + backoffMs,
    });

    if (isInitialMember) {
      this.initialSettledCount += 1;
      this.evaluateInitialProgress();
    }
  }

  private enforceMobileRetentionCap(): void {
    if (this.loadedImages.size <= this.maxRetainedImages) {
      return;
    }

    const targetCenter = Math.round(this.targetFrameFloat);
    const protectedRadius = Math.min(60, this.maxBackgroundRadius);
    let worstIdx: number | null = null;
    let worstScore = -1;

    for (const [idx, record] of this.loadedImages) {
      if (idx === this.displayedGlobalFrame) continue;
      if (this.coverageAnchorSet.has(idx)) continue;
      const dist = Math.abs(idx - targetCenter);
      if (dist <= protectedRadius) continue;

      const score = dist * 1000 - record.lastUsedSeq;
      if (score > worstScore) {
        worstScore = score;
        worstIdx = idx;
      }
    }

    if (worstIdx !== null) {
      const evicted = this.loadedImages.get(worstIdx);
      if (evicted) {
        // Clear handlers BEFORE clearing src so Chromium never fires false onerror retry storms.
        evicted.img.onload = null;
        evicted.img.onerror = null;
        evicted.img.src = "";
        this.loadedImages.delete(worstIdx);
      }
    }
  }

  private markFirstVisibleIfNeeded(now: number): void {
    if (this.initialVisibilityMs === null) {
      this.initialVisibilityMs = Math.max(0, now - this.mountStartAt);
      this.evaluateInitialProgress();
    }
  }

  private evaluateInitialProgress(): void {
    if (this.disposed) return;

    const total = Math.max(1, this.initialBufferFrames.length);
    const rawProgress = Math.min(
      100,
      Math.round((this.initialSuccessCount / total) * 100)
    );

    const hasVisible = this.initialVisibilityMs !== null;
    const targetFrame = Math.round(this.targetFrameFloat);
    const targetLoaded = this.loadedImages.has(targetFrame);
    const enoughFrames =
      this.initialSuccessCount >= Math.min(INITIAL_MIN_READY_FRAMES, total);
    const allSettled = this.initialSettledCount >= total;

    if (
      !this.isInitialReady &&
      ((hasVisible && (targetLoaded || enoughFrames) && enoughFrames) ||
        allSettled)
    ) {
      this.markInitialReady(performance.now());
      return;
    }

    this.emitBufferingState(
      this.isInitialReady ? 100 : rawProgress,
      this.isInitialReady,
      hasVisible
    );
  }

  private markInitialReady(now: number): void {
    if (this.isInitialReady) return;
    this.isInitialReady = true;
    this.initialReadyMs = Math.max(0, now - this.mountStartAt);
    if (this.initialGraceTimerId !== null) {
      window.clearTimeout(this.initialGraceTimerId);
      this.initialGraceTimerId = null;
    }
    this.emitBufferingState(100, true, this.initialVisibilityMs !== null);
  }

  private emitBufferingState(
    progress: number,
    isReady: boolean,
    hasVisibleFrame: boolean
  ): void {
    if (
      this.lastBufferingEmission.progress === progress &&
      this.lastBufferingEmission.isReady === isReady &&
      this.lastBufferingEmission.hasVisibleFrame === hasVisibleFrame
    ) {
      return;
    }

    this.lastBufferingEmission = { progress, isReady, hasVisibleFrame };
    this.bufferingListener?.(this.lastBufferingEmission);
  }

  private updateDisplayedTracking(meta: GlobalFrameMeta): void {
    this.displayedSceneId = meta.sceneId;
    this.displayedGlobalFrame = meta.globalIndex;
    this.displayedLocalFrame = meta.localIndex;
    this.displayedAssetIndex = meta.assetIndex;
    this.displayedAssetKey = meta.assetKey;
    if (this.freezeStartAt !== null) {
      const now = performance.now();
      this.telemetry.recordFreezeDuration(now - this.freezeStartAt);
      this.freezeStartAt = now;
    }
  }

  private completeConvergenceIfReady(now: number): void {
    const roundedTarget = Math.min(
      TOTAL_GLOBAL_FRAMES - 1,
      Math.max(0, Math.round(this.targetFrameFloat))
    );
    if (
      this.pendingConvergenceStartAt !== null &&
      this.displayedGlobalFrame === roundedTarget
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
    const rawDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const dpr = this.isMobileProfile ? Math.min(rawDpr, 2) : rawDpr;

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
    if (this.displayedGlobalFrame === null || !this.displayedSceneId) {
      this.paintInitialBackdrop();
      return;
    }
    const record = this.loadedImages.get(this.displayedGlobalFrame);
    if (!record || !this.isRecordUsable(record)) {
      this.paintInitialBackdrop();
      return;
    }
    this.drawImageRecord(record, this.displayedSceneId);
    this.needsRedraw = false;
    this.hasPaintedBackground = true;
  }

  private drawImageRecord(record: LoadedFrameRecord, sceneId: SceneId): void {
    const focalPoint = SCENE_CONFIGS[sceneId].focalPoint;
    const sourceW = record.img.naturalWidth || record.meta.width;
    const sourceH = record.img.naturalHeight || record.meta.height;
    const { sx, sy, sw, sh } = computeCoverSourceRect(
      sourceW,
      sourceH,
      this.backingWidth,
      this.backingHeight,
      focalPoint
    );

    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = "high";
    const drawStart = performance.now();
    this.ctx.drawImage(
      record.img,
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
    if (this.schedulerIntervalId !== null) {
      window.clearInterval(this.schedulerIntervalId);
      this.schedulerIntervalId = null;
    }
    if (this.initialGraceTimerId !== null) {
      window.clearTimeout(this.initialGraceTimerId);
      this.initialGraceTimerId = null;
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

    this.lenis?.destroy();
    this.lenis = null;

    for (const record of this.loadedImages.values()) {
      record.img.onload = null;
      record.img.onerror = null;
      record.img.src = "";
    }
    this.loadedImages.clear();
    this.inFlightLoads.clear();
    this.failedRetries.clear();
    this.manifests.clear();
    this.globalFrames = [];
    this.diagnosticsListener = null;
    this.heroSyncListener = null;
    this.bufferingListener = null;
  }
}
