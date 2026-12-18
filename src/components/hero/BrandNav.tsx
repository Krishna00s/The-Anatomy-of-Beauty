"use client";

import { useEffect, useState } from "react";

export type BrandDrawerMode = "closed" | "menu" | "enquire";

export interface BrandNavProps {
  visible: boolean;
  drawerMode?: BrandDrawerMode;
  onDrawerModeChange?: (mode: BrandDrawerMode) => void;
  onNavigateSection?: (index: number) => void;
}

export function BrandNav({
  visible,
  drawerMode: controlledMode,
  onDrawerModeChange,
  onNavigateSection,
}: BrandNavProps) {
  const [internalMode, setInternalMode] = useState<BrandDrawerMode>("closed");
  const drawerMode = controlledMode ?? internalMode;
  const setDrawerMode = (
    next: BrandDrawerMode | ((prev: BrandDrawerMode) => BrandDrawerMode)
  ) => {
    const resolved =
      typeof next === "function" ? next(drawerMode) : next;
    if (onDrawerModeChange) {
      onDrawerModeChange(resolved);
    } else {
      setInternalMode(resolved);
    }
  };

  useEffect(() => {
    if (drawerMode === "closed") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (onDrawerModeChange) onDrawerModeChange("closed");
        else setInternalMode("closed");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerMode, onDrawerModeChange]);

  const navigateTo = (index: number, selector?: string) => {
    setDrawerMode("closed");
    if (onNavigateSection) {
      onNavigateSection(index);
      return;
    }
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = prefersReduced ? "auto" : "smooth";

    if (!selector) {
      window.scrollTo({ top: 0, behavior });
      return;
    }
    const target = document.querySelector<HTMLElement>(selector);
    if (target) {
      target.scrollIntoView({ behavior, block: "start" });
    }
  };

  const scrollToTop = () => navigateTo(0);

  const handleLookbookClick = () => {
    navigateTo(1, "#chapter-look");
  };

  return (
    <>
      <header
        className={`pointer-events-none fixed inset-x-0 top-0 z-30 transition-all duration-[750ms] ease-out motion-reduce:delay-0 motion-reduce:duration-150 ${
          visible
            ? "delay-[1110ms] translate-y-0 opacity-100"
            : "-translate-y-2 opacity-0"
        }`}
      >
        {/* Subtle top gradient scrim for contrast without blocking canvas */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#0B0B0B]/75 via-[#0B0B0B]/28 to-transparent"
        />

        <nav
          aria-label="Primary navigation"
          className="relative mx-auto flex h-16 max-w-[1920px] items-center justify-between px-5 sm:px-8 md:h-20 md:px-11"
        >
          {/* Left: Minimal editorial two-line menu button */}
          <div className="flex flex-1 items-center">
            <button
              type="button"
              aria-label="Open menu"
              aria-expanded={drawerMode !== "closed"}
              onClick={() =>
                setDrawerMode((prev) => (prev === "menu" ? "closed" : "menu"))
              }
              className="pointer-events-auto group flex h-10 w-10 -ml-2 flex-col items-start justify-center gap-[5px] pl-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#B69A70]"
            >
              <span className="block h-[1px] w-5 bg-[#F4F0EA]/90 transition-transform duration-300 group-hover:w-6" />
              <span className="block h-[1px] w-5 bg-[#F4F0EA]/90 transition-transform duration-300 group-hover:w-4" />
            </button>
          </div>

          {/* Center: PRIYANKA MAKEOVER wordmark */}
          <button
            type="button"
            onClick={scrollToTop}
            className="pointer-events-auto flex flex-col items-center text-center focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#B69A70]"
          >
            <span className="font-display text-[15px] font-normal leading-none tracking-[0.18em] text-[#F4F0EA] md:text-[19px] md:tracking-[0.2em]">
              PRIYANKA
            </span>
            <span className="mt-1 font-sans text-[7px] font-medium uppercase tracking-[0.55em] text-[#F4F0EA]/80 md:text-[8px]">
              MAKEOVER
            </span>
          </button>

          {/* Right: Desktop LOOKBOOK + ENQUIRE + ring, Mobile LOOKBOOK */}
          <div className="flex flex-1 items-center justify-end gap-7 md:gap-8">
            <button
              type="button"
              onClick={handleLookbookClick}
              className="pointer-events-auto font-sans text-[10px] font-medium uppercase tracking-[0.28em] text-[#F4F0EA]/90 transition-colors hover:text-[#B69A70] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#B69A70] md:text-[11px]"
            >
              LOOKBOOK
            </button>

            <button
              type="button"
              onClick={() => setDrawerMode("enquire")}
              className="pointer-events-auto hidden font-sans text-[11px] font-medium uppercase tracking-[0.28em] text-[#F4F0EA]/90 transition-colors hover:text-[#B69A70] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#B69A70] md:inline-block"
            >
              ENQUIRE
            </button>

            <button
              type="button"
              aria-label="Editorial studio details"
              onClick={() => setDrawerMode("enquire")}
              className="pointer-events-auto hidden h-4 w-4 rounded-full border border-[#F4F0EA]/80 transition-colors hover:border-[#B69A70] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#B69A70] md:inline-block"
            />
          </div>
        </nav>
      </header>

      {/* Minimal full-screen editorial drawer / enquiry panel */}
      {drawerMode !== "closed" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            drawerMode === "enquire" ? "Studio enquiry" : "Editorial navigation"
          }
          className="fixed inset-0 z-50 flex flex-col justify-between bg-[#0B0B0B]/98 px-6 py-7 text-[#F4F0EA] sm:px-10 md:px-14 md:py-9"
        >
          <div className="flex items-center justify-between">
            <span className="font-sans text-[10px] uppercase tracking-[0.34em] text-[#B69A70]">
              {drawerMode === "enquire" ? "ENQUIRE" : "INDEX"}
            </span>
            <button
              type="button"
              onClick={() => setDrawerMode("closed")}
              className="font-sans text-[10px] uppercase tracking-[0.3em] text-[#F4F0EA]/80 transition-colors hover:text-[#F4F0EA]"
            >
              CLOSE
            </button>
          </div>

          {drawerMode === "menu" ? (
            <div className="my-auto flex flex-col items-start gap-6 md:gap-8">
              <button
                type="button"
                onClick={scrollToTop}
                className="font-display text-4xl tracking-[0.04em] text-[#F4F0EA] transition-colors hover:text-[#B69A70] md:text-6xl"
              >
                PRIYANKA MAKEOVER
              </button>
              <button
                type="button"
                onClick={() => navigateTo(1, "#chapter-look")}
                className="font-display text-3xl italic tracking-[0.02em] text-[#F4F0EA]/85 transition-colors hover:text-[#B69A70] md:text-5xl"
              >
                Lookbook &amp; Craft
              </button>
              <button
                type="button"
                onClick={() => navigateTo(2, "#editorial-approach")}
                className="font-display text-3xl italic tracking-[0.02em] text-[#F4F0EA]/85 transition-colors hover:text-[#B69A70] md:text-5xl"
              >
                Atelier Philosophy
              </button>
              <button
                type="button"
                onClick={() => setDrawerMode("enquire")}
                className="mt-2 border-b border-[#B69A70]/60 pb-1 font-sans text-[11px] uppercase tracking-[0.32em] text-[#C89D8B] transition-colors hover:text-[#F4F0EA]"
              >
                ENQUIRE
              </button>
            </div>
          ) : (
            <div className="my-auto max-w-md space-y-5">
              <div>
                <h2 className="font-display text-4xl tracking-[0.05em] text-[#F4F0EA] md:text-5xl">
                  PRIYANKA
                </h2>
                <p className="mt-1 font-sans text-[11px] uppercase tracking-[0.52em] text-[#F4F0EA]/80">
                  MAKEOVER
                </p>
              </div>
              <p className="font-script text-3xl text-[#C89D8B] md:text-4xl">
                Makeup artist
              </p>
              <div className="h-px w-16 bg-[#B69A70]/50" />
              <p className="font-sans text-[11px] uppercase tracking-[0.36em] text-[#F4F0EA]/85">
                JHARKHAND
              </p>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[#F4F0EA]/10 pt-5 font-sans text-[10px] uppercase tracking-[0.32em] text-[#F4F0EA]/55">
            <span>PRIYANKA MAKEOVER</span>
            <span>JHARKHAND</span>
          </div>
        </div>
      )}
    </>
  );
}
