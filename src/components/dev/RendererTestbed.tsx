"use client";

import { useEffect, useRef, useState } from "react";
import { SequenceRenderer } from "@/engine/canvas/SequenceRenderer";
import { SCENE_LIST } from "@/engine/timeline/scenes";
import type {
  PlaybackDirection,
  RendererDiagnosticsSnapshot,
  SceneId,
} from "@/engine/timeline/types";

function formatMiB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function formatMs(ms: number): string {
  return ms > 0 ? `${ms.toFixed(1)} ms` : "—";
}

function formatDelta(delta: number | null): string {
  if (delta === null) return "—";
  if (delta === 0) return "0";
  return delta > 0 ? `+${delta}` : `${delta}`;
}

export function RendererTestbed() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<SequenceRenderer | null>(null);

  const [showDiagnostics, setShowDiagnostics] = useState(true);
  const [snapshot, setSnapshot] = useState<RendererDiagnosticsSnapshot | null>(
    null
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new SequenceRenderer(canvas, "aadhya");
    rendererRef.current = renderer;

    // Low-frequency (10 Hz) snapshot updates keep React overhead minimal.
    const unsubscribe = renderer.subscribeDiagnostics((next) => {
      setSnapshot(next);
    }, 100);

    return () => {
      unsubscribe();
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  const activeScene: SceneId = snapshot?.activeScene ?? "aadhya";
  const frameCount = snapshot?.logicalFrameCount ?? 0;
  const maxFrameIndex = Math.max(0, frameCount - 1);
  const requestedFrame = snapshot?.requestedLogicalFrame ?? 0;
  const isPlaying = snapshot?.isPlaying ?? false;
  const direction: PlaybackDirection = snapshot?.direction ?? 1;

  const handleSceneChange = (sceneId: SceneId) => {
    void rendererRef.current?.setScene(sceneId);
  };

  const handleTogglePlay = () => {
    rendererRef.current?.togglePlay();
  };

  const handleDirectionChange = (nextDir: PlaybackDirection) => {
    rendererRef.current?.setDirection(nextDir);
  };

  const handleRestart = () => {
    rendererRef.current?.restart();
  };

  const handleScrub = (nextFrame: number) => {
    rendererRef.current?.seekToFrame(nextFrame);
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#080808] select-none">
      {/* Persistent fullscreen opaque Canvas 2D surface */}
      <canvas
        ref={canvasRef}
        aria-label="Sequence renderer validation canvas"
        className="block h-full w-full"
      />

      {/* Top-left minimal label & diagnostics toggle */}
      <div className="pointer-events-none fixed inset-x-3 top-3 z-20 flex items-start justify-between gap-3 sm:inset-x-5 sm:top-4">
        <div className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/10 bg-black/75 px-3 py-1.5 backdrop-blur-sm">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-neutral-300">
            Phase 02 · Native Canvas Validation
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowDiagnostics((prev) => !prev)}
          aria-pressed={showDiagnostics}
          className="pointer-events-auto rounded-md border border-white/15 bg-black/75 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-neutral-200 transition-colors hover:border-white/30 hover:bg-black/90"
        >
          {showDiagnostics ? "Hide Diagnostics" : "Show Diagnostics"}
        </button>
      </div>

      {/* Lightweight toggleable diagnostics overlay */}
      {showDiagnostics && snapshot && (
        <aside
          aria-label="Renderer diagnostics"
          className="fixed right-3 top-14 z-20 w-[min(92vw,320px)] rounded-md border border-white/12 bg-black/82 p-3 font-mono text-[11px] leading-relaxed text-neutral-200 backdrop-blur-sm sm:right-5 sm:top-16"
        >
          <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5 text-[10px] uppercase tracking-[0.18em] text-neutral-400">
            <span>Diagnostics (10 Hz)</span>
            <span>
              {snapshot.backingWidth}×{snapshot.backingHeight}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
            <dt className="text-neutral-400">Active Scene</dt>
            <dd className="text-right uppercase text-white">
              {snapshot.activeScene}
              {snapshot.isManifestLoading ? " (loading)" : ""}
            </dd>

            <dt className="text-neutral-400">Requested Frame</dt>
            <dd className="text-right tabular-nums">
              {snapshot.requestedLogicalFrame} / {maxFrameIndex}
            </dd>

            <dt className="text-neutral-400">Displayed Frame</dt>
            <dd className="text-right tabular-nums">
              {snapshot.displayedLogicalFrame ?? "—"}
              {snapshot.displayedScene &&
              snapshot.displayedScene !== snapshot.activeScene
                ? ` (${snapshot.displayedScene})`
                : ""}
            </dd>

            <dt className="text-neutral-400">Physical Asset</dt>
            <dd className="text-right tabular-nums">
              {snapshot.physicalAssetIndex !== null
                ? `#${snapshot.physicalAssetIndex}`
                : "—"}
            </dd>

            <dt className="text-neutral-400">Frame Delta</dt>
            <dd
              className={`text-right tabular-nums ${
                snapshot.frameDelta !== null && Math.abs(snapshot.frameDelta) > 2
                  ? "text-amber-300"
                  : "text-emerald-300"
              }`}
            >
              {formatDelta(snapshot.frameDelta)}
            </dd>

            <dt className="text-neutral-400">Browser rAF Rate</dt>
            <dd className="text-right tabular-nums">{snapshot.browserFps} Hz</dd>

            <dt className="text-neutral-400">Unique Image Rate</dt>
            <dd className="text-right tabular-nums">
              {snapshot.presentedFps} fps (/{snapshot.fps})
            </dd>

            <dt className="text-neutral-400">Cached Bitmaps</dt>
            <dd className="text-right tabular-nums">
              {snapshot.cachedBitmapCount}
            </dd>

            <dt className="text-neutral-400">Decoded Memory</dt>
            <dd className="text-right tabular-nums">
              {formatMiB(snapshot.estimatedMemoryBytes)} /{" "}
              {formatMiB(snapshot.cacheBudgetBytes)}
            </dd>

            <dt className="text-neutral-400">Pending Decode</dt>
            <dd className="text-right tabular-nums">
              {formatMiB(snapshot.pendingDecodeMemoryBytes)}
            </dd>

            <dt className="text-neutral-400">Fetches (Act/Q)</dt>
            <dd className="text-right tabular-nums">
              {snapshot.activeFetches} / {snapshot.queuedFetches}
            </dd>

            <dt className="text-neutral-400">Decodes (Act/Q)</dt>
            <dd className="text-right tabular-nums">
              {snapshot.activeDecodes} / {snapshot.queuedDecodes}
            </dd>

            <dt className="text-neutral-400">Avg Fetch / Decode</dt>
            <dd className="text-right tabular-nums">
              {formatMs(snapshot.avgFetchMs)} / {formatMs(snapshot.avgDecodeMs)}
            </dd>

            <dt className="text-neutral-400">Failed Requests</dt>
            <dd
              className={`text-right tabular-nums ${
                snapshot.failedRequests > 0 ? "text-rose-400" : "text-neutral-200"
              }`}
            >
              {snapshot.failedRequests}
            </dd>
          </dl>
        </aside>
      )}

      {/* Bottom temporary transport & scene validation controls */}
      <div className="fixed inset-x-3 bottom-3 z-20 mx-auto max-w-2xl rounded-lg border border-white/12 bg-black/80 p-3 backdrop-blur-md sm:inset-x-5 sm:bottom-5">
        <div className="flex flex-col gap-2.5">
          {/* Logical frame scrubber */}
          <div className="flex items-center gap-3">
            <label
              htmlFor="logical-frame-scrubber"
              className="font-mono text-[11px] uppercase tracking-wider text-neutral-400"
            >
              Frame
            </label>
            <input
              id="logical-frame-scrubber"
              type="range"
              min={0}
              max={maxFrameIndex}
              value={Math.min(requestedFrame, maxFrameIndex)}
              disabled={frameCount === 0}
              onChange={(e) => handleScrub(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
            />
            <span className="min-w-[82px] text-right font-mono text-[11px] tabular-nums text-neutral-200">
              {requestedFrame} / {maxFrameIndex}
            </span>
          </div>

          {/* Controls row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Scene selector */}
            <div className="flex items-center gap-1.5" role="group" aria-label="Scene selector">
              {SCENE_LIST.map((scene) => {
                const selected = activeScene === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => handleSceneChange(scene.id)}
                    aria-pressed={selected}
                    className={`rounded px-2.5 py-1 font-mono text-xs transition-colors ${
                      selected
                        ? "bg-white text-black"
                        : "border border-white/15 bg-white/5 text-neutral-300 hover:bg-white/15"
                    }`}
                  >
                    {scene.title}
                  </button>
                );
              })}
            </div>

            {/* Playback transport */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleTogglePlay}
                disabled={frameCount === 0}
                className="min-w-[68px] rounded bg-white px-3 py-1 font-mono text-xs font-medium text-black transition-colors hover:bg-neutral-200 disabled:opacity-40"
              >
                {isPlaying ? "Pause" : "Play"}
              </button>

              <button
                type="button"
                onClick={() => handleDirectionChange(1)}
                aria-pressed={direction === 1}
                className={`rounded px-2.5 py-1 font-mono text-xs transition-colors ${
                  direction === 1
                    ? "border border-white/50 bg-white/20 text-white"
                    : "border border-white/15 bg-white/5 text-neutral-300 hover:bg-white/15"
                }`}
              >
                Fwd
              </button>

              <button
                type="button"
                onClick={() => handleDirectionChange(-1)}
                aria-pressed={direction === -1}
                className={`rounded px-2.5 py-1 font-mono text-xs transition-colors ${
                  direction === -1
                    ? "border border-white/50 bg-white/20 text-white"
                    : "border border-white/15 bg-white/5 text-neutral-300 hover:bg-white/15"
                }`}
              >
                Rev
              </button>

              <button
                type="button"
                onClick={handleRestart}
                disabled={frameCount === 0}
                className="rounded border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-xs text-neutral-300 transition-colors hover:bg-white/15 disabled:opacity-40"
              >
                Restart
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
