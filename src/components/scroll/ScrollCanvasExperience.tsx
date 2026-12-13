"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { BrandLoader } from "@/components/hero/BrandLoader";
import { BrandNav } from "@/components/hero/BrandNav";
import {
  HERO_STILLS,
  HeroOpeningLayer,
} from "@/components/hero/HeroOpeningLayer";
import {
  PortfolioSequenceEngine,
  type BufferingState,
} from "@/engine/canvas/PortfolioSequenceEngine";
import { ScrollSequenceEngine } from "@/engine/canvas/ScrollSequenceEngine";
import {
  SCROLL_TIMELINE_SEGMENTS,
  type ScrollDiagnosticsSnapshot,
  type ScrollHeroSyncState,
} from "@/engine/timeline/scrollTimeline";
import type { RendererMode } from "@/engine/timeline/types";

type ActiveEngineInstance = PortfolioSequenceEngine | ScrollSequenceEngine;

const subscribeNoop = () => () => {};
const LOADER_SAFETY_FALLBACK_MS = 2600;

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
  const heroUpdaterRef = useRef<((state: ScrollHeroSyncState) => void) | null>(
    null
  );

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

  const [heroPortraitReady, setHeroPortraitReady] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [safetyReady, setSafetyReady] = useState(false);
  const [heroRevealed, setHeroRevealed] = useState(false);
  const [loaderDone, setLoaderDone] = useState(false);

  // Critical hero asset readiness (no fake progress timers)
  useEffect(() => {
    let active = true;
    const primaryImg = new Image();
    primaryImg.decoding = "async";
    const markPortrait = () => {
      if (active) setHeroPortraitReady(true);
    };
    primaryImg.onload = () => {
      if (typeof primaryImg.decode === "function") {
        primaryImg.decode().then(markPortrait, markPortrait);
      } else {
        markPortrait();
      }
    };
    primaryImg.onerror = markPortrait;
    primaryImg.src = HERO_STILLS[0].src;

    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(
        () => {
          if (active) setFontsReady(true);
        },
        () => {
          if (active) setFontsReady(true);
        }
      );
    } else {
      queueMicrotask(() => {
        if (active) setFontsReady(true);
      });
    }

    const fallbackId = window.setTimeout(() => {
      if (active) setSafetyReady(true);
    }, LOADER_SAFETY_FALLBACK_MS);

    return () => {
      active = false;
      window.clearTimeout(fallbackId);
      primaryImg.onload = null;
      primaryImg.onerror = null;
    };
  }, []);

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
    const unsubscribeHero = engine.subscribeHeroSync((state) => {
      heroUpdaterRef.current?.(state);
    });

    return () => {
      unsubscribeHero();
      engine.dispose();
      engineRef.current = null;
    };
  }, [rendererMode]);

  const registerHeroUpdater = useCallback(
    (fn: (state: ScrollHeroSyncState) => void) => {
      heroUpdaterRef.current = fn;
      return () => {
        if (heroUpdaterRef.current === fn) {
          heroUpdaterRef.current = null;
        }
      };
    },
    []
  );

  const handleNavigateSection = useCallback(
    (section: "hero" | "aadhya" | "meera") => {
      engineRef.current?.scrollToSection(section);
    },
    []
  );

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

  const canvasOpeningReady =
    rendererMode === "bounded" || buffering.hasVisibleFrame || buffering.isReady;
  const loaderProgress = safetyReady
    ? 100
    : (fontsReady ? 20 : 0) +
      (heroPortraitReady ? 50 : 0) +
      (canvasOpeningReady ? 30 : Math.round((buffering.progress / 100) * 20));
  const criticalAssetsReady =
    safetyReady || (fontsReady && heroPortraitReady && canvasOpeningReady);

  return (
    <div className="relative w-full bg-[#0B0B0B]">
      {/* Fixed persistent fullscreen opaque Canvas 2D surface */}
      <canvas
        ref={canvasRef}
        aria-label="Cinematic makeup sequence canvas"
        className="pointer-events-none fixed inset-0 block h-dvh w-screen"
      />

      {/* Editorial Hero Opening + Scroll Transition into The Anatomy of Beauty */}
      <HeroOpeningLayer
        revealed={heroRevealed}
        registerHeroUpdater={registerHeroUpdater}
        onEnterCinematic={() => handleNavigateSection("aadhya")}
      />

      {/* Minimal Top Navigation */}
      <BrandNav
        visible={heroRevealed}
        onNavigateSection={handleNavigateSection}
      />

      {/* Full-viewport Ivory Loader separating horizontally into the Hero */}
      {!loaderDone && (
        <BrandLoader
          progress={loaderProgress}
          isReady={criticalAssetsReady}
          onPanelsOpening={() => setHeroRevealed(true)}
          onRevealComplete={() => setLoaderDone(true)}
        />
      )}

      {/* Single continuous native scroll-driving layout: Intro Hero + 570vh (Aadhya) + 300vh (Meera) + 100dvh */}
      <div aria-hidden="true" className="pointer-events-none w-full">
        <div
          data-scroll-intro="true"
          className="h-[150dvh] w-full md:h-[165dvh]"
        />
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
          className="fixed right-3 top-20 z-30 w-[min(92vw,370px)] rounded-md border border-white/12 bg-black/84 p-3 font-mono text-[11px] leading-relaxed text-neutral-200 backdrop-blur-sm sm:right-5 sm:top-20"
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
