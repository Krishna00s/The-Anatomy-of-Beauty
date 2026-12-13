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

    // Subtle anticipation beat (~220ms) as NEHA MAKEOVER lifts & curtain seams align before parting
    const t2 = window.setTimeout(
      () => {
        setPhase("opening");
        onPanelsOpeningRef.current?.();
      },
      settleDelayMs + (prefersReduced ? 20 : 220)
    );

    const t3 = window.setTimeout(
      () => {
        setPhase("done");
        onRevealCompleteRef.current?.();
      },
      settleDelayMs + (prefersReduced ? 120 : 1060)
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
      aria-label="Loading Neha Makeover experience"
      className="fixed inset-0 z-40 overflow-hidden select-none"
    >
      {/* Left split ivory curtain */}
      <div
        className={`absolute inset-y-0 left-0 w-1/2 bg-[#F4F0EA] will-change-transform transition-transform duration-[800ms] ease-[cubic-bezier(0.77,0,0.175,1)] ${
          isOpening ? "-translate-x-full" : "translate-x-0"
        } ${
          isPreparingOrOpening
            ? "border-r border-[#0B0B0B]/10"
            : "border-r border-transparent"
        }`}
      />

      {/* Right split ivory curtain */}
      <div
        className={`absolute inset-y-0 right-0 w-1/2 bg-[#F4F0EA] will-change-transform transition-transform duration-[800ms] ease-[cubic-bezier(0.77,0,0.175,1)] ${
          isOpening ? "translate-x-full" : "translate-x-0"
        }`}
      />

      {/* Side hairline framing guides shown briefly in storyboard 02 -> 03 */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 left-[4vw] w-px bg-[#0B0B0B]/12 transition-opacity duration-300 ${
          phase === "prepare" ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 right-[4vw] w-px bg-[#0B0B0B]/12 transition-opacity duration-300 ${
          phase === "prepare" ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Descending vertical hairline + Brand lockup + Progress (subtle anticipation before parting) */}
      <div
        className={`pointer-events-none relative z-10 flex h-full w-full flex-col items-center justify-center px-6 transition-all duration-[220ms] ease-out ${
          isPreparingOrOpening
            ? "scale-[1.03] -translate-y-1 opacity-0"
            : "scale-100 translate-y-0 opacity-100"
        }`}
      >
        {/* Fine vertical line descending from the upper viewport edge */}
        <div
          aria-hidden="true"
          className={`animate-loader-line absolute left-1/2 top-0 h-[25dvh] w-px -translate-x-1/2 bg-[#0B0B0B]/55 transition-transform duration-200 md:h-[27dvh] ${
            isPreparingOrOpening ? "scale-y-0" : "scale-y-100"
          }`}
        />

        {/* Wordmark with delicate signature flourish stroke */}
        <div className="animate-loader-wordmark relative flex flex-col items-center text-center">
          <div className="relative">
            <h1 className="font-display text-[clamp(2.85rem,7vw,5.25rem)] font-normal leading-none tracking-[0.06em] text-[#0B0B0B]">
              NEHA
            </h1>

            {/* Delicate sweeping bronze-nude signature accent */}
            <svg
              aria-hidden="true"
              viewBox="0 0 260 110"
              className="pointer-events-none absolute -right-7 -top-4 h-[112px] w-[220px] md:-right-10 md:-top-5 md:h-[145px] md:w-[270px]"
              fill="none"
            >
              <path
                d="M 105 30 C 165 4, 232 2, 224 22 C 216 42, 134 74, 82 98"
                stroke="#B69A70"
                strokeWidth="1.25"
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
