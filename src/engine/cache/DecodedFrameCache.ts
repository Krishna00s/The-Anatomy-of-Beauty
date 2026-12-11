import type { SceneId } from "../timeline/types";

export type DecodedFrameResource = ImageBitmap | HTMLImageElement;

export interface CachedFrameEntry {
  key: string;
  sceneId: SceneId;
  assetIndex: number;
  resource: DecodedFrameResource;
  width: number;
  height: number;
  byteSize: number;
  lastUsedSeq: number;
}

export interface EvictionContext {
  activeSceneId: SceneId;
  displayedKey: string | null;
  requestedKey: string | null;
  /** Map from assetKey -> priority rank (smaller = more useful/closer to target). */
  windowPriorities: ReadonlyMap<string, number>;
}

export function isImageBitmap(
  resource: DecodedFrameResource
): resource is ImageBitmap {
  return (
    typeof ImageBitmap !== "undefined" && resource instanceof ImageBitmap
  );
}

export function releaseDecodedResource(resource: DecodedFrameResource): void {
  if (isImageBitmap(resource)) {
    resource.close();
  } else {
    resource.src = "";
  }
}

export function estimateDecodedByteSize(width: number, height: number): number {
  return Math.max(1, width) * Math.max(1, height) * 4;
}

/**
 * Shared bounded decoded-image cache across all scenes.
 * Enforces a strict RGBA memory budget across both cached resources and
 * in-flight pending decode reservations.
 */
export class DecodedFrameCache {
  private readonly budgetBytes: number;
  private readonly entries = new Map<string, CachedFrameEntry>();
  private readonly pendingDecodes = new Map<string, number>();
  private cachedBytes = 0;
  private pendingBytes = 0;
  private accessSeq = 0;

  constructor(budgetBytes: number) {
    this.budgetBytes = Math.max(16 * 1024 * 1024, budgetBytes);
  }

  get maxBytes(): number {
    return this.budgetBytes;
  }

  get count(): number {
    return this.entries.size;
  }

  get usedBytes(): number {
    return this.cachedBytes;
  }

  get pendingDecodeBytes(): number {
    return this.pendingBytes;
  }

  get totalReservedBytes(): number {
    return this.cachedBytes + this.pendingBytes;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  hasOrPending(key: string): boolean {
    return this.entries.has(key) || this.pendingDecodes.has(key);
  }

  get(key: string): CachedFrameEntry | undefined {
    const entry = this.entries.get(key);
    if (!entry) {
      return undefined;
    }
    entry.lastUsedSeq = ++this.accessSeq;
    return entry;
  }

  /**
   * Peek without updating LRU access order (useful for diagnostics).
   */
  peek(key: string): CachedFrameEntry | undefined {
    return this.entries.get(key);
  }

  /**
   * Return currently cached entries belonging to a specific scene without
   * mutating LRU access order.
   */
  getSceneEntries(sceneId: SceneId): CachedFrameEntry[] {
    const result: CachedFrameEntry[] = [];
    for (const entry of this.entries.values()) {
      if (entry.sceneId === sceneId) {
        result.push(entry);
      }
    }
    return result;
  }

  /**
   * Reserve decoded memory for a pending decode operation, evicting lower-utility
   * cached frames if needed. Returns false if the budget cannot accommodate it
   * even after evicting all non-protected entries (unless `force` is true for
   * the currently requested frame).
   */
  reservePending(
    key: string,
    estimatedBytes: number,
    context: EvictionContext,
    force = false
  ): boolean {
    if (this.entries.has(key) || this.pendingDecodes.has(key)) {
      return true;
    }

    this.evictToTarget(this.budgetBytes - estimatedBytes, context);

    const projected = this.cachedBytes + this.pendingBytes + estimatedBytes;
    if (projected > this.budgetBytes && !force) {
      return false;
    }

    this.pendingDecodes.set(key, estimatedBytes);
    this.pendingBytes += estimatedBytes;
    return true;
  }

  releasePending(key: string): void {
    const bytes = this.pendingDecodes.get(key);
    if (bytes !== undefined) {
      this.pendingDecodes.delete(key);
      this.pendingBytes = Math.max(0, this.pendingBytes - bytes);
    }
  }

  /**
   * Commit a decoded frame into the cache and release any pending reservation.
   * Re-checks budget using actual decoded dimensions (`width * height * 4`).
   */
  set(
    key: string,
    sceneId: SceneId,
    assetIndex: number,
    resource: DecodedFrameResource,
    width: number,
    height: number,
    context: EvictionContext
  ): CachedFrameEntry {
    this.releasePending(key);

    const existing = this.entries.get(key);
    if (existing) {
      if (existing.resource !== resource) {
        releaseDecodedResource(existing.resource);
      }
      this.cachedBytes = Math.max(0, this.cachedBytes - existing.byteSize);
      this.entries.delete(key);
    }

    const byteSize = estimateDecodedByteSize(width, height);
    this.evictToTarget(this.budgetBytes - byteSize, context);

    const entry: CachedFrameEntry = {
      key,
      sceneId,
      assetIndex,
      resource,
      width,
      height,
      byteSize,
      lastUsedSeq: ++this.accessSeq,
    };

    this.entries.set(key, entry);
    this.cachedBytes += byteSize;
    return entry;
  }

  /**
   * Evict lowest-utility entries until `cachedBytes + pendingBytes <= targetTotalBytes`
   * (or no evictable entries remain). Never evicts `displayedKey` or `requestedKey`.
   */
  private evictToTarget(
    maxCachedAndPendingBytes: number,
    context: EvictionContext
  ): void {
    const limit = Math.max(0, maxCachedAndPendingBytes);
    if (this.cachedBytes + this.pendingBytes <= limit) {
      return;
    }

    // Build evictable candidate list sorted from lowest utility to highest utility.
    const candidates: Array<{
      entry: CachedFrameEntry;
      tier: number;
      priority: number;
    }> = [];

    for (const entry of this.entries.values()) {
      if (
        entry.key === context.displayedKey ||
        entry.key === context.requestedKey
      ) {
        continue;
      }

      const windowRank = context.windowPriorities.get(entry.key);
      let tier: number;
      let priority: number;

      if (windowRank !== undefined) {
        // Frames inside the active directional/boundary window: evict furthest/lowest-priority last.
        tier = 2;
        priority = -windowRank;
      } else if (entry.sceneId !== context.activeSceneId) {
        // Inactive scene frames outside the active window are evicted first (oldest first).
        tier = 0;
        priority = entry.lastUsedSeq;
      } else {
        // Active scene frames outside the current directional loading window.
        tier = 1;
        priority = entry.lastUsedSeq;
      }

      candidates.push({ entry, tier, priority });
    }

    candidates.sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.entry.lastUsedSeq - b.entry.lastUsedSeq;
    });

    for (const { entry } of candidates) {
      if (this.cachedBytes + this.pendingBytes <= limit) {
        break;
      }
      this.entries.delete(entry.key);
      this.cachedBytes = Math.max(0, this.cachedBytes - entry.byteSize);
      releaseDecodedResource(entry.resource);
    }
  }

  dispose(): void {
    for (const entry of this.entries.values()) {
      releaseDecodedResource(entry.resource);
    }
    this.entries.clear();
    this.pendingDecodes.clear();
    this.cachedBytes = 0;
    this.pendingBytes = 0;
  }
}
