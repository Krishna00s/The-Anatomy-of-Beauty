/**
 * Lightweight rolling-window performance telemetry for the Canvas renderer.
 * Tracks browser rAF cadence separately from actual unique physical image
 * presentation cadence.
 */
export class TelemetryTracker {
  private readonly rafTimestamps: number[] = [];
  private readonly presentedTimestamps: number[] = [];
  private fetchDurationSumMs = 0;
  private fetchSampleCount = 0;
  private decodeDurationSumMs = 0;
  private decodeSampleCount = 0;
  private failedRequestsCount = 0;

  private readonly windowMs = 1000;
  private readonly maxDurationSamples = 60;
  private readonly recentFetchMs: number[] = [];
  private readonly recentDecodeMs: number[] = [];

  recordRafTick(now: number): void {
    this.rafTimestamps.push(now);
    this.pruneTimestamps(this.rafTimestamps, now);
  }

  recordUniquePresentation(now: number): void {
    this.presentedTimestamps.push(now);
    this.pruneTimestamps(this.presentedTimestamps, now);
  }

  recordFetchDuration(durationMs: number): void {
    this.recentFetchMs.push(durationMs);
    this.fetchDurationSumMs += durationMs;
    this.fetchSampleCount += 1;
    if (this.recentFetchMs.length > this.maxDurationSamples) {
      const removed = this.recentFetchMs.shift() ?? 0;
      this.fetchDurationSumMs = Math.max(0, this.fetchDurationSumMs - removed);
      this.fetchSampleCount = this.recentFetchMs.length;
    }
  }

  recordDecodeDuration(durationMs: number): void {
    this.recentDecodeMs.push(durationMs);
    this.decodeDurationSumMs += durationMs;
    this.decodeSampleCount += 1;
    if (this.recentDecodeMs.length > this.maxDurationSamples) {
      const removed = this.recentDecodeMs.shift() ?? 0;
      this.decodeDurationSumMs = Math.max(
        0,
        this.decodeDurationSumMs - removed
      );
      this.decodeSampleCount = this.recentDecodeMs.length;
    }
  }

  recordFailedRequest(): void {
    this.failedRequestsCount += 1;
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
    if (this.fetchSampleCount === 0) return 0;
    return this.fetchDurationSumMs / this.fetchSampleCount;
  }

  getAverageDecodeMs(): number {
    if (this.decodeSampleCount === 0) return 0;
    return this.decodeDurationSumMs / this.decodeSampleCount;
  }

  getFailedRequests(): number {
    return this.failedRequestsCount;
  }

  resetRates(): void {
    this.rafTimestamps.length = 0;
    this.presentedTimestamps.length = 0;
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
    // Scale to 1 second if window isn't full yet, capped reasonably once warm.
    if (spanMs < 250) {
      return timestamps.length;
    }
    return Math.round(((timestamps.length - 1) / spanMs) * 1000);
  }
}
