"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  PortfolioSequenceEngine,
  type BufferingState,
} from "@/engine/canvas/PortfolioSequenceEngine";
import { ScrollSequenceEngine } from "@/engine/canvas/ScrollSequenceEngine";
import {
  SCROLL_TIMELINE_SEGMENTS,
  type ScrollDiagnosticsSnapshot,
} from "@/engine/timeline/scrollTimeline";
import type { RendererMode } from "@/engine/timeline/types";

type ActiveEngineInstance = PortfolioSequenceEngine | ScrollSequenceEngine;

const subscribeNoop = () => () => {};

function formatMiB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function formatMs(ms: number | null): string {
  if (ms === null || ms < 0) return "—";
  return `${ms.toFixed(1)} ms`;
}

function formatDelta(delta: number | null): string {
  if (delta === null) return "—";
  if (delta === 0) return "0";
  return delta > 0 ? `+${delta}` : `${delta}`;
}

function formatDirection(dir: 1 | -1 | 0): string {
  if (dir === 1) return "DOWN (+1)";
  if (dir === -1) return "UP (-1)";
  return "IDLE (0)";
}

function resolveRendererModeClient(): RendererMode {
  const params = new URLSearchParams(window.location.search);
  return params.get("engine") === "bounded" ? "bounded" : "portfolio";
}

function resolveRendererModeServer(): RendererMode {
  return "portfolio";
}

export function ScrollCanvasExperience() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ActiveEngineInstance | null>(null);

  const rendererMode = useSyncExternalStore(
    subscribeNoop,
    resolveRendererModeClient,
    resolveRendererModeServer
  );

  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [snapshot, setSnapshot] = useState<ScrollDiagnosticsSnapshot | null>(
    null
  );
  const [buffering, setBuffering] = useState<BufferingState>({
    progress: 0,
    isReady: false,
    hasVisibleFrame: false,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine: ActiveEngineInstance =
      rendererMode === "bounded"
        ? new ScrollSequenceEngine(canvas)
        : new PortfolioSequenceEngine(canvas, (nextState) => {
            setBuffering(nextState);
          });

    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [rendererMode]);

  // Toggle diagnostics with the D key; hidden by default with zero React updates.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "d" || event.key === "D") {
        setShowDiagnostics((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Subscribe to low-frequency (10 Hz) diagnostics only while overlay is visible.
  useEffect(() => {
    const engine = engineRef.current;
    if (!showDiagnostics || !engine) {
      return;
    }

    return engine.subscribeDiagnostics((next) => {
      setSnapshot(next);
    }, 100);
  }, [showDiagnostics, rendererMode]);

  const showBufferingIndicator =
    rendererMode === "portfolio" && !buffering.isReady;

  return (
    <div className="relative w-full bg-[#080808]">
      {/* Fixed persistent fullscreen opaque Canvas 2D surface */}
      <canvas
        ref={canvasRef}
        aria-label="Cinematic makeup sequence canvas"
        className="pointer-events-none fixed inset-0 block h-dvh w-screen"
      />

      {/* Minimal buffering indicator (pointer-events-none so scroll stays unblocked) */}
      <div
        aria-hidden={!showBufferingIndicator}
        className={`pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center transition-opacity duration-500 ease-out ${
          showBufferingIndicator
            ? buffering.hasVisibleFrame
              ? "bg-black/45 opacity-100"
              : "bg-[#080808] opacity-100"
            : "opacity-0"
        }`}
      >
        <div className="flex w-full max-w-xs flex-col items-center px-6 text-center">
          <div className="mb-3 font-mono text-[10px] uppercase tracking-[0.26em] text-neutral-400">
            Buffering Sequence
          </div>
          <div className="mb-2 h-[2px] w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full bg-white transition-all duration-200 ease-out"
              style={{ width: `${buffering.progress}%` }}
            />
          </div>
          <div className="font-mono text-[10px] tabular-nums text-neutral-400">
            {buffering.progress}%
          </div>
        </div>
      </div>

      {/* Invisible native scroll-driving layout derived from SCROLL_TIMELINE_SEGMENTS + 100dvh viewport */}
      <div aria-hidden="true" className="pointer-events-none w-full">
        {SCROLL_TIMELINE_SEGMENTS.map((segment) => (
          <div
            key={segment.sceneId}
            data-scroll-segment={segment.sceneId}
            style={{ height: `${segment.scrollVh}vh` }}
          />
        ))}
        <div style={{ height: "100dvh" }} />
      </div>

      {/* Hidden-by-default engineering diagnostics overlay (toggle with D key) */}
      {showDiagnostics && snapshot && (
        <aside
          aria-label="Scroll renderer diagnostics"
          className="fixed right-3 top-3 z-20 w-[min(92vw,370px)] rounded-md border border-white/12 bg-black/84 p-3 font-mono text-[11px] leading-relaxed text-neutral-200 backdrop-blur-sm sm:right-5 sm:top-5"
        >
          <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5 text-[10px] uppercase tracking-[0.18em] text-neutral-400">
            <span>
              Diagnostics [D] · {snapshot.activeRenderer}
            </span>
            <span>
              {snapshot.backingWidth}×{snapshot.backingHeight}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
            <dt className="text-neutral-400">Scroll Progress</dt>
            <dd className="text-right tabular-nums">
              {(snapshot.scrollProgress * 100).toFixed(1)}% (
              {Math.round(snapshot.scrollY)}/{Math.round(snapshot.maxScrollY)})
            </dd>

            <dt className="text-neutral-400">Active Scene</dt>
            <dd className="text-right uppercase text-white">
              {snapshot.activeScene}
              {!snapshot.manifestsReady ? " (loading)" : ""}
            </dd>

            <dt className="text-neutral-400">Target / Interp</dt>
            <dd className="text-right tabular-nums">
              {snapshot.targetFrameFloat.toFixed(2)} /{" "}
              {snapshot.interpolatedFrameFloat.toFixed(2)}
            </dd>

            <dt className="text-neutral-400">Requested / Displayed</dt>
            <dd className="text-right tabular-nums">
              {snapshot.requestedGlobalFrame} /{" "}
              {snapshot.displayedGlobalFrame ?? "—"} (L:
              {snapshot.displayedLocalFrame ?? "—"})
            </dd>

            <dt className="text-neutral-400">Target-Disp Delta</dt>
            <dd
              className={`text-right tabular-nums ${
                snapshot.frameDelta !== null && Math.abs(snapshot.frameDelta) > 2
                  ? "text-amber-300"
                  : "text-emerald-300"
              }`}
            >
              {formatDelta(snapshot.frameDelta)}
            </dd>

            <dt className="text-neutral-400">Scroll Direction</dt>
            <dd className="text-right tabular-nums">
              {formatDirection(snapshot.scrollDirection)}
            </dd>

            <dt className="text-neutral-400">Loaded (A / M)</dt>
            <dd className="text-right tabular-nums">
              {snapshot.loadedAadhyaCount}/{snapshot.aadhyaTotalFrames} ·{" "}
              {snapshot.loadedMeeraCount}/{snapshot.meeraTotalFrames}
            </dd>

            <dt className="text-neutral-400">Reqs (Act / Q)</dt>
            <dd className="text-right tabular-nums">
              {snapshot.activeFetches} / {snapshot.queuedFetches}
            </dd>

            <dt className="text-neutral-400">Fail / Cancel / Dup</dt>
            <dd className="text-right tabular-nums">
              <span
                className={
                  snapshot.failedRequests > 0 ? "text-rose-400" : "text-neutral-200"
                }
              >
                {snapshot.failedRequests}
              </span>{" "}
              / {snapshot.cancelledRequests} / {snapshot.duplicatePrevented}
            </dd>

            <dt className="text-neutral-400">Pres (Exact / Fall)</dt>
            <dd className="text-right tabular-nums">
              {snapshot.exactPresentations} / {snapshot.fallbackPresentations}
            </dd>

            <dt className="text-neutral-400">Unique FPS / rAF</dt>
            <dd className="text-right tabular-nums">
              {snapshot.presentedFps} fps / {snapshot.browserFps} Hz
            </dd>

            <dt className="text-neutral-400">Draw (Avg / Last)</dt>
            <dd className="text-right tabular-nums">
              {formatMs(snapshot.avgDrawMs)} / {formatMs(snapshot.lastDrawMs)}
            </dd>

            <dt className="text-neutral-400">Longest Freeze</dt>
            <dd className="text-right tabular-nums">
              {formatMs(snapshot.longestFreezeMs)}
            </dd>

            <dt className="text-neutral-400">Init Vis / Ready</dt>
            <dd className="text-right tabular-nums">
              {formatMs(snapshot.initialVisibilityMs)} /{" "}
              {formatMs(snapshot.initialReadyMs)}
            </dd>

            <dt className="text-neutral-400">Transferred Data</dt>
            <dd className="text-right tabular-nums">
              {formatMiB(snapshot.transferredFrameBytes)}
              {snapshot.isDataConstrained ? " (save-data)" : ""}
            </dd>

            {snapshot.activeRenderer === "bounded" && (
              <>
                <dt className="text-neutral-400">Bitmap Mem (Cap)</dt>
                <dd className="text-right tabular-nums">
                  {formatMiB(snapshot.estimatedMemoryBytes)} /{" "}
                  {formatMiB(snapshot.cacheBudgetBytes)} ({snapshot.cachedBitmapCount})
                </dd>
              </>
            )}

            <dt className="text-neutral-400">Convergence</dt>
            <dd
              className={`text-right tabular-nums ${
                snapshot.isConverged ? "text-emerald-300" : "text-amber-300"
              }`}
            >
              {snapshot.isConverged
                ? formatMs(snapshot.lastConvergenceMs)
                : "converging..."}
            </dd>
          </dl>
        </aside>
      )}
    </div>
  );
}
