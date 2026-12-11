import type { PlaybackDirection } from "./types";

function wrapFloat(value: number, max: number): number {
  if (max <= 0) return 0;
  return ((value % max) + max) % max;
}

/**
 * Elapsed-time 30 FPS logical timeline controller.
 * Always computes the intended logical frame directly from wall-clock elapsed
 * time so slow decoding skips intermediate frames instead of building lag.
 */
export class TimelineController {
  private logicalFrameCount = 0;
  private fps = 30;
  private isPlaying = false;
  private direction: PlaybackDirection = 1;
  private anchorFrameFloat = 0;
  private anchorTimeMs = 0;

  configure(logicalFrameCount: number, fps: number, resetFrame = true): void {
    this.logicalFrameCount = Math.max(0, logicalFrameCount);
    this.fps = Math.max(1, fps);
    if (resetFrame) {
      this.anchorFrameFloat = 0;
    } else if (this.logicalFrameCount > 0) {
      this.anchorFrameFloat = wrapFloat(
        this.anchorFrameFloat,
        this.logicalFrameCount
      );
    }
    this.anchorTimeMs = performance.now();
  }

  play(now = performance.now()): void {
    if (this.isPlaying) return;
    this.anchorTimeMs = now;
    this.isPlaying = true;
  }

  pause(now = performance.now()): void {
    if (!this.isPlaying) return;
    this.anchorFrameFloat = this.getFrameFloat(now);
    this.anchorTimeMs = now;
    this.isPlaying = false;
  }

  setPlaying(playing: boolean, now = performance.now()): void {
    if (playing) {
      this.play(now);
    } else {
      this.pause(now);
    }
  }

  setDirection(direction: PlaybackDirection, now = performance.now()): void {
    if (this.direction === direction) return;
    this.anchorFrameFloat = this.getFrameFloat(now);
    this.anchorTimeMs = now;
    this.direction = direction;
  }

  seek(logicalFrame: number, now = performance.now()): void {
    if (this.logicalFrameCount <= 0) {
      this.anchorFrameFloat = 0;
      this.anchorTimeMs = now;
      return;
    }
    this.anchorFrameFloat = wrapFloat(logicalFrame, this.logicalFrameCount);
    this.anchorTimeMs = now;
  }

  restart(now = performance.now()): void {
    const startFrame =
      this.direction === -1 && this.logicalFrameCount > 0
        ? this.logicalFrameCount - 1
        : 0;
    this.anchorFrameFloat = startFrame;
    this.anchorTimeMs = now;
  }

  get playing(): boolean {
    return this.isPlaying;
  }

  get currentDirection(): PlaybackDirection {
    return this.direction;
  }

  get currentFps(): number {
    return this.fps;
  }

  get frameCount(): number {
    return this.logicalFrameCount;
  }

  getFrameFloat(now = performance.now()): number {
    if (this.logicalFrameCount <= 0) return 0;
    if (!this.isPlaying) {
      return wrapFloat(this.anchorFrameFloat, this.logicalFrameCount);
    }
    const elapsedSeconds = Math.max(0, (now - this.anchorTimeMs) / 1000);
    const deltaFrames = elapsedSeconds * this.fps * this.direction;
    return wrapFloat(
      this.anchorFrameFloat + deltaFrames,
      this.logicalFrameCount
    );
  }

  getLogicalFrame(now = performance.now()): number {
    if (this.logicalFrameCount <= 0) return 0;
    return Math.floor(this.getFrameFloat(now)) % this.logicalFrameCount;
  }
}
