"use client";

import gsap from "gsap";
import { useEffect, useLayoutEffect, useRef } from "react";

export interface EditorialChaptersSectionProps {
  /** Zero-based index of the active full-screen section across the page. */
  activeSectionIndex: number;
  /** Registers imperative sequential 3-layer exit/restore handler (progress 0 = settled panels, 1 = lifted above viewport). */
  registerPanelsUpdater?: (fn: (progress: number) => void) => () => void;
}

interface EditorialPanelSpec {
  id: string;
  src: string;
  alt: string;
  desktopPos: string;
  mobilePos: string;
  lines: readonly string[];
}

const EDITORIAL_PANELS: readonly EditorialPanelSpec[] = [
  {
    id: "define-look",
    src: "/images/hero/black-berry.webp",
    alt: "Glamorous close-up beauty study highlighting luminous sculpted skin, smoky lid pigment, and deep berry lip",
    desktopPos: "24% 18%",
    mobilePos: "26% 16%",
    lines: ["DEFINE", "YOUR", "LOOK"],
  },
  {
    id: "shades-tone",
    src: "/images/hero/winged-roses.webp",
    alt: "Editorial eye makeup close-up featuring bronze pigment, crisp graphic wing, and warm undertones",
    desktopPos: "30% 22%",
    mobilePos: "44% 22%",
    lines: ["SHADES", "FOR ANY", "SKIN TONE"],
  },
  {
    id: "explore-selection",
    src: "/images/hero/maroon-bridal.webp",
    alt: "Bridal couture portrait showcasing kundan jewellery, embroidered velvet, and refined makeup artistry",
    desktopPos: "20% 12%",
    mobilePos: "34% 16%",
    lines: ["EXPLORE", "OUR", "SELECTION"],
  },
];

function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function range(u: number, start: number, end: number): number {
  return clamp01((u - start) / Math.max(1e-5, end - start));
}

function smoother(t: number): number {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export function EditorialChaptersSection({
  activeSectionIndex,
  registerPanelsUpdater,
}: EditorialChaptersSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const panelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const lineRefs = useRef<(HTMLSpanElement | null)[][]>([[], [], []]);
  const prevActiveRef = useRef<number>(activeSectionIndex);
  const entranceTlRef = useRef<gsap.core.Timeline | null>(null);
  const hasExitProgressRef = useRef(false);

  // Pre-paint deterministic initial-state locking & zoomed-in left arrival
  useLayoutEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const panels = panelRefs.current.filter(Boolean) as HTMLDivElement[];
    const imgs = imgRefs.current.filter(Boolean) as HTMLImageElement[];
    const allLines = lineRefs.current.flat().filter(Boolean) as HTMLSpanElement[];

    if (panels.length === 0) return;

    const prevIdx = prevActiveRef.current;
    prevActiveRef.current = activeSectionIndex;

    if (prefersReduced) {
      entranceTlRef.current?.kill();
      entranceTlRef.current = null;
      gsap.set([...panels, ...imgs, ...allLines], {
        clearProps: "transform,opacity,visibility",
        opacity: 1,
      });
      return;
    }

    // While waiting on Hero (index 0), hold all 3 panels synchronously in their off-left, 120%-zoomed entrance starting state
    // so zero frame of the completed final composition can ever paint prior to arrival.
    if (activeSectionIndex === 0) {
      entranceTlRef.current?.kill();
      entranceTlRef.current = null;
      gsap.set(panels, {
        xPercent: -108,
        yPercent: 0,
        opacity: 0,
        visibility: "hidden",
      });
      gsap.set(imgs, { scale: 1.2 });
      gsap.set(allLines, { yPercent: 105, y: 12, opacity: 0 });
      return;
    }

    // Hero (0) or Closing (3) -> Eyes & Complexion (1) (1 <-> 2 is owned exclusively by registerPanelsUpdater)
    if (activeSectionIndex === 1 && prevIdx !== 2) {
      entranceTlRef.current?.kill();

      // Synchronously enforce starting state before timeline begins (prevents any intermediate paint)
      gsap.set(panels, {
        xPercent: -108,
        yPercent: 0,
        opacity: 0,
        visibility: "visible",
      });
      gsap.set(imgs, { scale: 1.2 });
      gsap.set(allLines, { yPercent: 105, y: 12, opacity: 0 });

      const tl = gsap.timeline();
      entranceTlRef.current = tl;

      const baseDelay = prevIdx === 0 ? 0.14 : 0.02;

      // Panels travel from left while images smoothly scale down 120% -> 100% in exact lockstep
      tl.to(
        panels,
        {
          xPercent: 0,
          yPercent: 0,
          opacity: 1,
          duration: 1.38,
          stagger: 0.17,
          ease: "power3.out",
          force3D: true,
        },
        baseDelay
      ).to(
        imgs,
        {
          scale: 1,
          duration: 1.38,
          stagger: 0.17,
          ease: "power3.out",
          force3D: true,
        },
        baseDelay
      );

      // Bold editorial serif headings arrive and settle softly after each panel enters
      EDITORIAL_PANELS.forEach((_, pIdx) => {
        const panelLines = (lineRefs.current[pIdx] || []).filter(Boolean);
        if (panelLines.length === 0) return;
        tl.to(
          panelLines,
          {
            yPercent: 0,
            y: 0,
            opacity: 1,
            duration: 0.96,
            stagger: 0.09,
            ease: "power3.out",
          },
          baseDelay + 0.84 + pIdx * 0.2
        );
      });

      return () => {
        tl.kill();
      };
    }
  }, [activeSectionIndex]);

  // Imperative 3-layer overlapping upward exit / reverse restore driver (e = 0 settled -> e = 1 lifted cleanly away)
  useEffect(() => {
    if (!registerPanelsUpdater) return;

    const applySequentialProgress = (rawE: number) => {
      const e = clamp01(rawE);
      const isMobile =
        typeof window !== "undefined" && window.innerWidth < 768;

      if (e > 0.001) {
        hasExitProgressRef.current = true;
        entranceTlRef.current?.kill();
        entranceTlRef.current = null;
      }

      // Overlapping upward cascade:
      // Panel 1 leads [0.00..0.72] -> ~10% up before Panel 2 joins [0.13..0.85] -> ~5% up before Panel 3 joins [0.22..0.94]
      const windows: readonly [number, number][] = [
        [0.0, 0.72],
        [0.13, 0.85],
        [0.22, 0.94],
      ];

      for (let i = 0; i < EDITORIAL_PANELS.length; i += 1) {
        const panel = panelRefs.current[i];
        const img = imgRefs.current[i];
        const panelLines = lineRefs.current[i] || [];
        if (!panel) continue;

        if (e <= 0.001) {
          // Never wipe pre-staged entrance transforms on mount; only restore after an active exit
          if (!hasExitProgressRef.current) continue;
          panel.style.visibility = "visible";
          panel.style.transform = "";
          panel.style.opacity = "";
          if (img) img.style.transform = "";
          for (const line of panelLines) {
            if (line) {
              line.style.transform = "";
              line.style.opacity = "";
            }
          }
          continue;
        }

        const [start, end] = windows[i];
        const localT = smoother(range(e, start, end));
        const travelPct = isMobile ? (i + 1) * 114 : 106;
        const yPct = -(localT * travelPct);
        const fade = 1 - smoother(range(localT, 0.78, 1.0));

        panel.style.visibility = fade <= 0.002 ? "hidden" : "visible";
        panel.style.transform = `translate3d(0, ${yPct.toFixed(2)}%, 0)`;
        panel.style.opacity = String(fade);

        if (img) {
          img.style.transform = "";
        }
        for (const line of panelLines) {
          if (line) {
            line.style.opacity = "";
            line.style.transform = "";
          }
        }
      }

      if (e <= 0.001) {
        hasExitProgressRef.current = false;
      }
    };

    return registerPanelsUpdater(applySequentialProgress);
  }, [registerPanelsUpdater]);

  return (
    <section
      id="chapter-look"
      ref={sectionRef}
      data-chapter-section="1"
      aria-label="Eyes and Complexion — Three-Panel Editorial Introduction"
      className="relative h-[100svh] w-full snap-start snap-always overflow-hidden bg-[#0E0C0A] md:h-dvh"
    >
      {/* Full-viewport 3-band (mobile) / 3-column (tablet & desktop) edge-to-edge photographic composition */}
      <div className="grid h-full w-full grid-rows-3 gap-0 md:grid-cols-3 md:grid-rows-1">
        {EDITORIAL_PANELS.map((panel, pIdx) => (
          <div
            key={panel.id}
            ref={(el) => {
              panelRefs.current[pIdx] = el;
            }}
            style={{ zIndex: 30 - pIdx * 10 }}
            className="relative h-full w-full overflow-hidden border-b border-[#F4F0EA]/8 bg-[#0B0B0B] last:border-b-0 will-change-[transform,opacity] md:border-b-0 md:border-r md:last:border-r-0"
          >
            {/* Panel Portrait (responsive focal point + 120% -> 100% scale settlement) */}
            <img
              ref={(el) => {
                imgRefs.current[pIdx] = el;
              }}
              src={panel.src}
              alt={panel.alt}
              decoding="async"
              style={
                {
                  "--mob-pos": panel.mobilePos,
                  "--desk-pos": panel.desktopPos,
                } as React.CSSProperties
              }
              className="h-full w-full object-cover [object-position:var(--mob-pos)] will-change-transform md:[object-position:var(--desk-pos)]"
            />

            {/* Soft lower vignette keeping upper face glowing while giving stronger lower serif headlines deep contrast */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0B0B]/88 via-[#0B0B0B]/34 via-52% to-[#0B0B0B]/28 md:bg-gradient-to-t md:from-[#0B0B0B]/86 md:via-[#0B0B0B]/26 md:via-48% md:to-[#0B0B0B]/22"
            />

            {/* Stronger, slightly lower Editorial Serif Headings anchored directly within each panel */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-end px-4 pb-3.5 text-center md:px-6 md:pb-[10.5dvh]">
              <h2
                style={{ WebkitTextStroke: "0.45px rgba(244, 240, 234, 0.72)" }}
                className="font-display text-[1.38rem] font-medium uppercase leading-[1.08] tracking-[0.11em] text-[#F4F0EA] drop-shadow-[0_3px_22px_rgba(11,11,11,0.92)] sm:text-[1.62rem] md:text-[clamp(1.62rem,2.6vw,2.85rem)]"
              >
                {panel.lines.map((line, lIdx) => (
                  <span
                    key={line}
                    className="block overflow-hidden py-[0.04em]"
                  >
                    <span
                      ref={(el) => {
                        lineRefs.current[pIdx] ??= [];
                        lineRefs.current[pIdx][lIdx] = el;
                      }}
                      className="inline-block will-change-transform"
                    >
                      {line}
                    </span>
                  </span>
                ))}
              </h2>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
