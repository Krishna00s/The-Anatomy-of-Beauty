"use client";

import { useEffect, useRef, useState } from "react";
import { ScrollSequenceEngine } from "@/engine/canvas/ScrollSequenceEngine";
import {
  SCROLL_TIMELINE_SEGMENTS,
  type ScrollDiagnosticsSnapshot,
} from "@/engine/timeline/scrollTimeline";

function formatMiB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function formatMs(ms: number | null): string {
  if (ms === null || ms <= 0) return "—";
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

export function ScrollCanvasExperience() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ScrollSequenceEngine | null>(null);

  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [snapshot, setSnapshot] = useState<ScrollDiagnosticsSnapshot | null>(
    null
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new ScrollSequenceEngine(canvas);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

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
  }, [showDiagnostics]);

  return (
    <div className="relative w-full bg-[#080808]">
      {/* Fixed persistent fullscreen opaque Canvas 2D surface */}
      <canvas
        ref={canvasRef}
        aria-label="Cinematic makeup sequence canvas"
        className="pointer-events-none fixed inset-0 block h-dvh w-screen"
      />

      {/* Invisible native scroll-driving layout: 600vh (Aadhya) + 300vh (Meera) + 100vh viewport */}
      <div aria-hidden="true" className="pointer-events-none w-full">
        {SCROLL_TIMELINE_SEGMENTS.map((segment) => (
          <div
            key={segment.sceneId}
            data-scroll-segment={segment.sceneId}
            style={{ height: `${segment.scrollVh}vh` }}
          />
        ))}
        <div style={{ height: "100vh" }} />
      </div>

      {/* Hidden-by-default engineering diagnostics overlay (toggle with D key) */}
      {showDiagnostics && snapshot && (
        <aside
          aria-label="Scroll renderer diagnostics"
          className="fixed right-3 top-3 z-20 w-[min(92vw,340px)] rounded-md border border-white/12 bg-black/82 p-3 font-mono text-[11px] leading-relaxed text-neutral-200 backdrop-blur-sm sm:right-5 sm:top-5"
        >
          <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5 text-[10px] uppercase tracking-[0.18em] text-neutral-400">
            <span>Scroll Diagnostics [D]</span>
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

            <dt className="text-neutral-400">Requested Frame</dt>
            <dd className="text-right tabular-nums">
              {snapshot.requestedGlobalFrame} /{" "}
              {snapshot.totalGlobalFrames - 1} (L:{snapshot.requestedLocalFrame})
            </dd>

            <dt className="text-neutral-400">Displayed Frame</dt>
            <dd className="text-right tabular-nums">
              {snapshot.displayedGlobalFrame ?? "—"}
              {snapshot.displayedLocalFrame !== null
                ? ` (L:${snapshot.displayedLocalFrame})`
                : ""}
            </dd>

            <dt className="text-neutral-400">Physical Asset</dt>
            <dd className="text-right tabular-nums">
              {snapshot.physicalAssetIndex !== null
                ? `#${snapshot.physicalAssetIndex}`
                : "—"}
              {snapshot.displayedScene &&
              snapshot.displayedScene !== snapshot.activeScene
                ? ` (${snapshot.displayedScene})`
                : ""}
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

            <dt className="text-neutral-400">Scroll Direction</dt>
            <dd className="text-right tabular-nums">
              {formatDirection(snapshot.scrollDirection)}
            </dd>

            <dt className="text-neutral-400">Convergence</dt>
            <dd
              className={`text-right tabular-nums ${
                snapshot.isConverged ? "text-emerald-300" : "text-amber-300"
              }`}
            >
              {snapshot.isConverged
                ? snapshot.lastConvergenceMs !== null
                  ? `${snapshot.lastConvergenceMs.toFixed(1)} ms`
                  : "0.0 ms"
                : "converging..."}
            </dd>

            <dt className="text-neutral-400">Browser rAF Rate</dt>
            <dd className="text-right tabular-nums">{snapshot.browserFps} Hz</dd>

            <dt className="text-neutral-400">Unique Frame Rate</dt>
            <dd className="text-right tabular-nums">
              {snapshot.presentedFps} fps
            </dd>

            <dt className="text-neutral-400">Decoded Memory</dt>
            <dd className="text-right tabular-nums">
              {formatMiB(snapshot.estimatedMemoryBytes)} /{" "}
              {formatMiB(snapshot.cacheBudgetBytes)} ({snapshot.cachedBitmapCount})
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
    </div>
  );
}
