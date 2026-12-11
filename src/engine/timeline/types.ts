export type SceneId = "aadhya" | "meera";

export type PlaybackDirection = 1 | -1;

export interface FocalPoint {
  /** Normalized horizontal focus [0..1], where 0.5 is center. */
  x: number;
  /** Normalized vertical focus [0..1], where 0 is top and 1 is bottom. */
  y: number;
}

export interface SceneConfig {
  id: SceneId;
  title: string;
  subtitle: string;
  manifestUrl: string;
  focalPoint: FocalPoint;
}

export interface UniqueAssetEntry {
  index: number;
  file: string;
  bytes: number;
  sha256: string;
  firstLogicalIndex: number;
}

export interface LogicalFrameEntry {
  logicalIndex: number;
  frameNumber: number;
  originalName: string;
  assetIndex: number;
  file: string;
}

export interface SequenceManifest {
  version: number;
  scene: SceneId;
  title: string;
  subtitle: string;
  fps: number;
  durationSeconds: number;
  width: number;
  height: number;
  format: string;
  logicalFrameCount: number;
  uniqueFrameCount: number;
  logicalBytes: number;
  uniqueBytes: number;
  basePath: string;
  uniqueAssets: UniqueAssetEntry[];
  frames: LogicalFrameEntry[];
}

export interface EngineConfig {
  /** Maximum backing buffer pixel count (default: 2,073,600 ~ 1920x1080). */
  maxBackingPixels: number;
  /** Shared decoded image cache memory budget in bytes (default: 128 MiB). */
  cacheBudgetBytes: number;
  /** Maximum concurrent network fetches (default: 4). */
  maxConcurrentFetches: number;
  /** Maximum concurrent image decodes (default: 2). */
  maxConcurrentDecodes: number;
  /** Number of logical frames to prefetch ahead in playback direction. */
  windowAhead: number;
  /** Number of recently passed logical frames to retain behind playhead. */
  windowBehind: number;
  /** Immediate neighbor radius around requested frame regardless of direction. */
  immediateNeighbors: number;
  /** Logical frame jump distance that triggers immediate queue pruning/re-anchoring. */
  jumpThreshold: number;
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  maxBackingPixels: 1920 * 1080, // 2,073,600 pixels
  cacheBudgetBytes: 128 * 1024 * 1024, // 128 MiB
  maxConcurrentFetches: 4,
  maxConcurrentDecodes: 2,
  windowAhead: 9,
  windowBehind: 3,
  immediateNeighbors: 2,
  jumpThreshold: 4,
};

export interface RendererDiagnosticsSnapshot {
  activeScene: SceneId;
  displayedScene: SceneId | null;
  logicalFrameCount: number;
  requestedLogicalFrame: number;
  displayedLogicalFrame: number | null;
  physicalAssetIndex: number | null;
  frameDelta: number | null;
  isPlaying: boolean;
  direction: PlaybackDirection;
  fps: number;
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
  isManifestLoading: boolean;
}
