import type { PlaybackDirection, SceneId } from "./types";

export interface ScrollSegmentConfig {
  sceneId: SceneId;
  /** Scroll travel distance in viewport height units (vh). */
  scrollVh: number;
  globalStart: number;
  frameCount: number;
}

/**
 * Configurable continuous scroll timeline preserving the 2:1 duration ratio
 * between Aadhya (600 frames) and Meera (300 frames).
 */
export const SCROLL_TIMELINE_SEGMENTS: readonly ScrollSegmentConfig[] = [
  { sceneId: "aadhya", scrollVh: 600, globalStart: 0, frameCount: 600 },
  { sceneId: "meera", scrollVh: 300, globalStart: 600, frameCount: 300 },
];

export const TOTAL_SCROLL_VH = SCROLL_TIMELINE_SEGMENTS.reduce(
  (sum, seg) => sum + seg.scrollVh,
  0
);

export const TOTAL_GLOBAL_FRAMES = SCROLL_TIMELINE_SEGMENTS.reduce(
  (sum, seg) => sum + seg.frameCount,
  0
);

export interface ResolvedScrollTarget {
  scrollProgress: number;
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
      const localFrame = Math.min(
        seg.frameCount - 1,
        Math.floor(localProgress * seg.frameCount)
      );
      return {
        scrollProgress: clamped,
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
    globalFrame: 0,
    sceneId: fallback.sceneId,
    localFrame: 0,
    segment: fallback,
  };
}

export interface ScrollDiagnosticsSnapshot {
  scrollProgress: number;
  scrollY: number;
  maxScrollY: number;
  activeScene: SceneId;
  displayedScene: SceneId | null;
  totalGlobalFrames: number;
  requestedGlobalFrame: number;
  displayedGlobalFrame: number | null;
  requestedLocalFrame: number;
  displayedLocalFrame: number | null;
  physicalAssetIndex: number | null;
  frameDelta: number | null;
  /** Signed movement direction: 1 (down), -1 (up), 0 (idle). */
  scrollDirection: PlaybackDirection | 0;
  /** Last non-zero scroll orientation used for directional lookahead. */
  schedulerDirection: PlaybackDirection;
  lastConvergenceMs: number | null;
  isConverged: boolean;
  browserFps: number;
  presentedFps: number;
  cachedBitmapCount: number;
  estimatedMemoryBytes: number;
  pendingDecodeMemoryBytes: number;
  cacheBudgetBytes: number;
  activeFetches: number;
  queuedFetches: number;
  activeDecodes: number;
  queuedDecodes: number;
  avgFetchMs: number;
  avgDecodeMs: number;
  failedRequests: number;
  backingWidth: number;
  backingHeight: number;
  manifestsReady: boolean;
}
