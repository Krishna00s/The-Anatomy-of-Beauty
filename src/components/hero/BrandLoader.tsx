"use client";

import { useEffect, useRef, useState } from "react";

export interface BrandLoaderProps {
  /** Real progress percentage [0..100] computed from hero assets, fonts, and canvas opening readiness. */
  progress: number;
  /** True once critical hero image, fonts, and opening canvas frame are ready (or grace fallback). */
  isReady: boolean;
  /** Fires when the ivory curtains begin sliding open so hero entrance choreography starts in sync. */
  onPanelsOpening?: () => void;
  /** Fires after panels finish sliding open cleanly so the loader unmounts without intercepting clicks. */
  onRevealComplete?: () => void;
}

type LoaderPhase = "loading" | "prepare" | "opening" | "done";

export function BrandLoader({
  progress,
  isReady,
  onPanelsOpening,
  onRevealComplete,
}: BrandLoaderProps) {
  const [phase, setPhase] = useState<LoaderPhase>("loading");
  const startedTransitionRef = useRef(false);
  const onPanelsOpeningRef = useRef(onPanelsOpening);
  const onRevealCompleteRef = useRef(onRevealComplete);
  useEffect(() => {
    onPanelsOpeningRef.current = onPanelsOpening;
    onRevealCompleteRef.current = onRevealComplete;
  });

  const mountedAtRef = useRef<number | null>(null);

  useEffect(() => {
    mountedAtRef.current ??= performance.now();
    if (!isReady || startedTransitionRef.current) return;
    startedTransitionRef.current = true;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const elapsed = performance.now() - mountedAtRef.current;
    // Fast/cached returning visitors get minimal delay (~240ms total floor); cold loads open cleanly.
    const settleDelayMs = prefersReduced ? 40 : Math.max(80, 320 - elapsed);

    const t1 = window.setTimeout(() => {
      setPhase("prepare");
    }, settleDelayMs);

    // Extended anticipation beat (~330ms, 1.5x) before curtains part cleanly
    const t2 = window.setTimeout(
      () => {
        setPhase("opening");
        onPanelsOpeningRef.current?.();
      },
      settleDelayMs + (prefersReduced ? 20 : 330)
    );

    const t3 = window.setTimeout(
      () => {
        setPhase("done");
        onRevealCompleteRef.current?.();
      },
      settleDelayMs + (prefersReduced ? 120 : 1590)
    );

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [isReady]);

  if (phase === "done") {
    return null;
  }

  const isPreparingOrOpening = phase === "prepare" || phase === "opening";
  const isOpening = phase === "opening";
  const displayPct = Math.min(100, Math.max(0, Math.round(progress)));

  return (
    <div
      role="status"
      aria-label="Loading Priyanka Makeover experience"
      className={`fixed inset-0 z-40 overflow-hidden select-none ${
        isOpening ? "pointer-events-none" : ""
      }`}
    >
      {/* Left split ivory curtain */}
      <div
        className={`absolute inset-y-0 left-0 w-1/2 bg-[#F4F0EA] will-change-transform transition-transform duration-[1200ms] ease-[cubic-bezier(0.77,0,0.175,1)] ${
          isOpening ? "-translate-x-full" : "translate-x-0"
        } ${
          isPreparingOrOpening
            ? "border-r border-[#0B0B0B]/10"
            : "border-r border-transparent"
        }`}
      />

      {/* Right split ivory curtain */}
      <div
        className={`absolute inset-y-0 right-0 w-1/2 bg-[#F4F0EA] will-change-transform transition-transform duration-[1200ms] ease-[cubic-bezier(0.77,0,0.175,1)] ${
          isOpening ? "translate-x-full" : "translate-x-0"
        }`}
      />

      {/* Side hairline framing guides shown briefly in storyboard 02 -> 03 */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-[4vw] w-px bg-[#0B0B0B]/12 transition-opacity duration-[450ms] ${
          phase === "prepare" ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-[4vw] w-px bg-[#0B0B0B]/12 transition-opacity duration-[450ms] ${
          phase === "prepare" ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Descending vertical hairline + Brand lockup + Progress (subtle anticipation before parting) */}
      <div
        className={`pointer-events-none relative z-10 flex h-full w-full flex-col items-center justify-center px-6 transition-all duration-[330ms] ease-out ${
          isPreparingOrOpening
            ? "scale-[1.03] -translate-y-1 opacity-0"
            : "scale-100 translate-y-0 opacity-100"
        }`}
      >
        {/* Fine vertical line descending from the upper viewport edge */}
        <div
          aria-hidden="true"
          className={`animate-loader-line absolute left-1/2 top-0 h-[25dvh] w-px -translate-x-1/2 bg-[#0B0B0B]/55 transition-transform duration-300 md:h-[27dvh] ${
            isPreparingOrOpening ? "scale-y-0" : "scale-y-100"
          }`}
        />

        {/* Wordmark with sweeping calligraphic deep burgundy signature stroke */}
        <div className="animate-loader-wordmark relative flex flex-col items-center text-center">
          <div className="relative">
            <h1 className="font-display text-[clamp(2.15rem,6.4vw,4.85rem)] font-normal leading-none tracking-[0.06em] text-[#0B0B0B]">
              PRIYANKA
            </h1>

            {/* Sweeping calligraphic burgundy (#681B27) pigment gesture with upper-right loop & tapered exit */}
            <svg
              aria-hidden="true"
              viewBox="0 0 520 220"
              className="pointer-events-none absolute left-1/2 top-1/2 h-[155px] w-[350px] -translate-x-1/2 -translate-y-[47%] overflow-visible md:h-[210px] md:w-[540px]"
              fill="none"
            >
              <defs>
                <linearGradient
                  id="loader-burgundy-stroke"
                  x1="60"
                  y1="170"
                  x2="465"
                  y2="25"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#681B27" stopOpacity="0.34" />
                  <stop offset="22%" stopColor="#681B27" stopOpacity="0.88" />
                  <stop offset="78%" stopColor="#681B27" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#681B27" stopOpacity="0.45" />
                </linearGradient>
                <linearGradient
                  id="loader-burgundy-body"
                  x1="90"
                  y1="150"
                  x2="455"
                  y2="35"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#681B27" stopOpacity="0" />
                  <stop offset="25%" stopColor="#681B27" stopOpacity="0.46" />
                  <stop offset="75%" stopColor="#681B27" stopOpacity="0.48" />
                  <stop offset="100%" stopColor="#681B27" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M 62 166 C 164 134, 318 42, 432 22 C 476 14, 486 42, 438 72 C 392 101, 316 148, 224 198"
                pathLength={100}
                stroke="url(#loader-burgundy-stroke)"
                strokeWidth="1.2"
                strokeLinecap="round"
                className="animate-loader-stroke"
              />
              <path
                d="M 62 166 C 164 134, 318 42, 432 22 C 476 14, 486 42, 438 72 C 392 101, 316 148, 224 198"
                pathLength={100}
                stroke="url(#loader-burgundy-body)"
                strokeWidth="2.05"
                strokeLinecap="round"
                className="animate-loader-stroke"
              />
            </svg>
          </div>

          <span className="mt-2 font-sans text-[10px] font-medium uppercase tracking-[0.62em] text-[#0B0B0B]/85 md:text-[12px]">
            MAKEOVER
          </span>
        </div>

        {/* Minimal loading percentage + hairline indicator */}
        <div className="mt-14 flex w-36 flex-col items-center md:mt-16 md:w-44">
          <span className="mb-2 font-sans text-[9px] font-medium uppercase tracking-[0.34em] text-[#0B0B0B]/70 tabular-nums">
            LOADING {displayPct}%
          </span>
          <div className="h-[1.5px] w-full overflow-hidden bg-[#0B0B0B]/15">
            <div
              className="h-full bg-[#0B0B0B] transition-[width] duration-200 ease-out"
              style={{ width: `${displayPct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
