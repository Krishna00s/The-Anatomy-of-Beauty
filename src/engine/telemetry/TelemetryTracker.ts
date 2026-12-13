class RollingDurationWindow {
  private readonly samples: number[] = [];
  private sumMs = 0;
  private lastMs = 0;

  constructor(private readonly maxSamples = 60) {}

  record(durationMs: number): void {
    const safe = Math.max(0, durationMs);
    this.lastMs = safe;
    this.samples.push(safe);
    this.sumMs += safe;
    if (this.samples.length > this.maxSamples) {
      const removed = this.samples.shift() ?? 0;
      this.sumMs = Math.max(0, this.sumMs - removed);
    }
  }

  get average(): number {
    return this.samples.length === 0 ? 0 : this.sumMs / this.samples.length;
  }

  get last(): number {
    return this.lastMs;
  }
}

/**
 * Lightweight rolling-window performance telemetry for Canvas sequence renderers.
 * Tracks browser rAF cadence separately from unique physical image presentations.
 */
export class TelemetryTracker {
  private readonly rafTimestamps: number[] = [];
  private readonly presentedTimestamps: number[] = [];
  private readonly fetchWindow = new RollingDurationWindow(60);
  private readonly decodeWindow = new RollingDurationWindow(60);
  private readonly drawWindow = new RollingDurationWindow(60);

  private failedRequestsCount = 0;
  private cancelledRequestsCount = 0;
  private duplicatePreventedCount = 0;
  private exactPresentationsCount = 0;
  private fallbackPresentationsCount = 0;
  private transferredBytesTotal = 0;
  private longestFreezeDurationMs = 0;

  private readonly windowMs = 1000;

  recordRafTick(now: number): void {
    this.rafTimestamps.push(now);
    this.pruneTimestamps(this.rafTimestamps, now);
  }

  recordUniquePresentation(now: number, isFallback = false): void {
    this.presentedTimestamps.push(now);
    this.pruneTimestamps(this.presentedTimestamps, now);
    if (isFallback) {
      this.fallbackPresentationsCount += 1;
    } else {
      this.exactPresentationsCount += 1;
    }
  }

  recordFetchDuration(durationMs: number): void {
    this.fetchWindow.record(durationMs);
  }

  recordDecodeDuration(durationMs: number): void {
    this.decodeWindow.record(durationMs);
  }

  recordDrawDuration(durationMs: number): void {
    this.drawWindow.record(durationMs);
  }

  recordTransferredBytes(bytes: number): void {
    if (bytes > 0) {
      this.transferredBytesTotal += bytes;
    }
  }

  recordFailedRequest(): void {
    this.failedRequestsCount += 1;
  }

  recordCancelledRequest(): void {
    this.cancelledRequestsCount += 1;
  }

  recordDuplicatePrevented(): void {
    this.duplicatePreventedCount += 1;
  }

  recordFreezeDuration(durationMs: number): void {
    if (durationMs > this.longestFreezeDurationMs) {
      this.longestFreezeDurationMs = durationMs;
    }
  }

  getBrowserFps(now: number): number {
    this.pruneTimestamps(this.rafTimestamps, now);
    return this.computeRate(this.rafTimestamps);
  }

  getPresentedFps(now: number): number {
    this.pruneTimestamps(this.presentedTimestamps, now);
    return this.computeRate(this.presentedTimestamps);
  }

  getAverageFetchMs(): number {
    return this.fetchWindow.average;
  }

  getAverageDecodeMs(): number {
    return this.decodeWindow.average;
  }

  getAverageDrawMs(): number {
    return this.drawWindow.average;
  }

  getLastDrawMs(): number {
    return this.drawWindow.last;
  }

  getFailedRequests(): number {
    return this.failedRequestsCount;
  }

  getCancelledRequests(): number {
    return this.cancelledRequestsCount;
  }

  getDuplicatePrevented(): number {
    return this.duplicatePreventedCount;
  }

  getExactPresentations(): number {
    return this.exactPresentationsCount;
  }

  getFallbackPresentations(): number {
    return this.fallbackPresentationsCount;
  }

  getTransferredBytes(): number {
    return this.transferredBytesTotal;
  }

  getLongestFreezeMs(): number {
    return this.longestFreezeDurationMs;
  }

  private pruneTimestamps(list: number[], now: number): void {
    const cutoff = now - this.windowMs;
    while (list.length > 0 && list[0] < cutoff) {
      list.shift();
    }
  }

  private computeRate(timestamps: number[]): number {
    if (timestamps.length < 2) {
      return timestamps.length;
    }
    const spanMs = timestamps[timestamps.length - 1] - timestamps[0];
    if (spanMs <= 0) {
      return timestamps.length;
    }
    if (spanMs < 250) {
      return timestamps.length;
    }
    return Math.round(((timestamps.length - 1) / spanMs) * 1000);
  }
}
