import type { PlaybackDirection, RendererMode, SceneId } from "./types";

export interface ScrollSegmentConfig {
  sceneId: SceneId;
  /** Scroll travel distance in viewport height units (vh). */
  scrollVh: number;
  globalStart: number;
  frameCount: number;
}

/**
 * Configurable continuous scroll timeline preserving identical 1.25 vh/frame
 * animation pacing across Aadhya (456 retained frames -> 570 vh) and Meera
 * (240 native frames -> 300 vh).
 */
export const SCROLL_TIMELINE_SEGMENTS: readonly ScrollSegmentConfig[] = [
  { sceneId: "aadhya", scrollVh: 570, globalStart: 0, frameCount: 456 },
  { sceneId: "meera", scrollVh: 300, globalStart: 456, frameCount: 240 },
];

export const TOTAL_SCROLL_VH = SCROLL_TIMELINE_SEGMENTS.reduce(
  (sum, seg) => sum + seg.scrollVh,
  0
);

export const TOTAL_GLOBAL_FRAMES = SCROLL_TIMELINE_SEGMENTS.reduce(
  (sum, seg) => sum + seg.frameCount,
  0
);

export interface ScrollHeroSyncState {
  introProgress: number;
  sequenceProgress: number;
  scrollY: number;
  introHeightPx: number;
  maxScrollY: number;
  activeScene: SceneId;
  /** Coordinated rAF timestamp (ms) shared from the engine clock. */
  timestampMs?: number;
}

export function measureScrollMetrics(): {
  introHeightPx: number;
  maxScrollY: number;
  maxSequenceScrollY: number;
} {
  const scrollHeight = document.documentElement.scrollHeight;
  const viewportHeight = window.innerHeight || 1;
  const introEl = document.querySelector<HTMLElement>("[data-scroll-intro]");
  const introHeightPx = introEl ? Math.max(0, introEl.offsetHeight) : 0;
  const maxScrollY = Math.max(1, scrollHeight - viewportHeight);
  const maxSequenceScrollY = Math.max(1, maxScrollY - introHeightPx);
  return { introHeightPx, maxScrollY, maxSequenceScrollY };
}

export interface ResolvedScrollTarget {
  scrollProgress: number;
  targetFrameFloat: number;
  globalFrame: number;
  sceneId: SceneId;
  localFrame: number;
  segment: ScrollSegmentConfig;
}

export function resolveScrollTarget(
  scrollProgress: number,
  segments: readonly ScrollSegmentConfig[] = SCROLL_TIMELINE_SEGMENTS
): ResolvedScrollTarget {
  const clamped = Math.min(1, Math.max(0, scrollProgress));
  const totalVh = segments.reduce((sum, seg) => sum + seg.scrollVh, 0);

  let accumulatedVh = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const startNorm = accumulatedVh / totalVh;
    accumulatedVh += seg.scrollVh;
    const endNorm = accumulatedVh / totalVh;
    const isLast = i === segments.length - 1;

    if (clamped < endNorm || isLast) {
      const span = Math.max(1e-6, endNorm - startNorm);
      const localProgress = Math.min(1, Math.max(0, (clamped - startNorm) / span));
      const floatRange = isLast ? seg.frameCount - 1 : seg.frameCount;
      const targetFrameFloat = Math.min(
        seg.globalStart + seg.frameCount - 1,
        seg.globalStart + localProgress * floatRange
      );
      const localFrame = Math.min(
        seg.frameCount - 1,
        Math.floor(localProgress * seg.frameCount)
      );
      return {
        scrollProgress: clamped,
        targetFrameFloat,
        globalFrame: seg.globalStart + localFrame,
        sceneId: seg.sceneId,
        localFrame,
        segment: seg,
      };
    }
  }

  const fallback = segments[0];
  return {
    scrollProgress: 0,
    targetFrameFloat: 0,
    globalFrame: 0,
    sceneId: fallback.sceneId,
    localFrame: 0,
    segment: fallback,
  };
}

export interface ScrollDiagnosticsSnapshot {
  activeRenderer: RendererMode;
  scrollProgress: number;
  scrollY: number;
  maxScrollY: number;
  activeScene: SceneId;
  displayedScene: SceneId | null;
  totalGlobalFrames: number;
  targetFrameFloat: number;
  interpolatedFrameFloat: number;
  requestedGlobalFrame: number;
  displayedGlobalFrame: number | null;
  requestedLocalFrame: number;
  displayedLocalFrame: number | null;
  physicalAssetIndex: number | null;
  frameDelta: number | null;
  scrollDirection: PlaybackDirection | 0;
  schedulerDirection: PlaybackDirection;
  lastConvergenceMs: number | null;
  isConverged: boolean;
  browserFps: number;
  presentedFps: number;
  loadedAadhyaCount: number;
  loadedMeeraCount: number;
  aadhyaTotalFrames: number;
  meeraTotalFrames: number;
  cachedBitmapCount: number;
  estimatedMemoryBytes: number;
  pendingDecodeMemoryBytes: number;
  cacheBudgetBytes: number;
  transferredFrameBytes: number;
  activeFetches: number;
  queuedFetches: number;
  activeDecodes: number;
  queuedDecodes: number;
  failedRequests: number;
  cancelledRequests: number;
  duplicatePrevented: number;
  exactPresentations: number;
  fallbackPresentations: number;
  avgDrawMs: number;
  lastDrawMs: number;
  longestFreezeMs: number;
  initialVisibilityMs: number | null;
  initialReadyMs: number | null;
  initialBufferProgress: number;
  isInitialReady: boolean;
  isDataConstrained: boolean;
  avgFetchMs: number;
  avgDecodeMs: number;
  backingWidth: number;
  backingHeight: number;
  manifestsReady: boolean;
}
