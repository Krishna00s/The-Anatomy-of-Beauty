"use client";

import gsap from "gsap";
import { useEffect, useRef, useState } from "react";
import type { ScrollHeroSyncState } from "@/engine/timeline/scrollTimeline";

export interface HeroStillSpec {
  id: string;
  styleLabel: string;
  src: string;
  alt: string;
  desktopObjectPos: string;
  mobileObjectPos: string;
  /** Percentage across the desktop portrait box where the right alpha fade to #0B0B0B starts (keeps faces 100% un-darkened). */
  desktopMaskStartPct: number;
  desktopMaskEndPct: number;
}

export const HERO_STILLS: readonly HeroStillSpec[] = [
  {
    id: "champagne-peek",
    styleLabel: "Cocktail makeup",
    src: "/images/hero/champagne-peek.webp",
    alt: "Cocktail makeup look in sequined champagne attire holding the edge of the darkness",
    desktopObjectPos: "0% 5%",
    mobileObjectPos: "18% 4%",
    desktopMaskStartPct: 68,
    desktopMaskEndPct: 95,
  },
  {
    id: "maroon-bridal",
    styleLabel: "Traditional bridal makeup",
    src: "/images/hero/maroon-bridal.webp",
    alt: "Traditional bridal makeup look with bold crimson lip, kundan choker, and jhumka",
    desktopObjectPos: "8% 4%",
    mobileObjectPos: "20% 4%",
    desktopMaskStartPct: 72,
    desktopMaskEndPct: 98,
  },
  {
    id: "winged-roses",
    styleLabel: "Editorial makeup",
    src: "/images/hero/winged-roses.webp",
    alt: "Editorial makeup look featuring winged kohl eyeliner, berry lip, and red roses",
    desktopObjectPos: "50% 6%",
    mobileObjectPos: "32% 4%",
    desktopMaskStartPct: 78,
    desktopMaskEndPct: 99,
  },
  {
    id: "ivory-floral",
    styleLabel: "Soft glam",
    src: "/images/hero/ivory-floral.webp",
    alt: "Soft glam makeup look with luminous coral blush and ivory floral saree",
    desktopObjectPos: "50% 6%",
    mobileObjectPos: "22% 4%",
    desktopMaskStartPct: 76,
    desktopMaskEndPct: 99,
  },
  {
    id: "black-berry",
    styleLabel: "Reception makeup",
    src: "/images/hero/black-berry.webp",
    alt: "Reception makeup look in black sequined gown with smoky eye and deep berry lip",
    desktopObjectPos: "12% 4%",
    mobileObjectPos: "22% 4%",
    desktopMaskStartPct: 70,
    desktopMaskEndPct: 97,
  },
];

export interface HeroOpeningLayerProps {
  /** True once ivory loader panels begin parting horizontally. */
  revealed: boolean;
  /** Live sync ref emitter updated by the single rAF loop (zero React re-renders per scroll frame). */
  registerHeroUpdater: (fn: (state: ScrollHeroSyncState) => void) => () => void;
  /** Smoothly scrolls into The Anatomy of Beauty opening frame. */
  onEnterCinematic?: () => void;
}

const ROTATION_INTERVAL_MS = 4600;
const TRANSITION_DURATION_MS = 950;

function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

function range(u: number, start: number, end: number): number {
  return clamp01((u - start) / Math.max(1e-5, end - start));
}

function smooth(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

export function HeroOpeningLayer({
  revealed,
  registerHeroUpdater,
  onEnterCinematic,
}: HeroOpeningLayerProps) {
  // Scroll-controlled outer wrappers (never touched by GSAP entrance tweens)
  const rootRef = useRef<HTMLDivElement | null>(null);
  const veilRef = useRef<HTMLDivElement | null>(null);
  const portraitScrollRef = useRef<HTMLDivElement | null>(null);
  const nehaScrollRef = useRef<HTMLDivElement | null>(null);
  const metaDesktopScrollRef = useRef<HTMLDivElement | null>(null);
  const metaMobileScrollRef = useRef<HTMLDivElement | null>(null);
  const leftLabelScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollCueScrollRef = useRef<HTMLButtonElement | null>(null);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const frameLinesRef = useRef<HTMLDivElement | null>(null);

  // Pointer-parallax intermediate wrappers (desktop fine-pointer only in settled State A)
  const portraitParallaxRef = useRef<HTMLDivElement | null>(null);
  const nehaParallaxRef = useRef<HTMLDivElement | null>(null);

  // Inner GSAP choreographed entrance refs
  const portraitEntranceRef = useRef<HTMLDivElement | null>(null);
  const deskNRef = useRef<SVGTextElement | null>(null);
  const deskERef = useRef<SVGTextElement | null>(null);
  const deskHRef = useRef<SVGTextElement | null>(null);
  const deskARef = useRef<SVGTextElement | null>(null);
  const mobNRef = useRef<SVGTextElement | null>(null);
  const mobERef = useRef<SVGTextElement | null>(null);
  const mobHRef = useRef<SVGTextElement | null>(null);
  const mobARef = useRef<SVGTextElement | null>(null);
  const sigClipDeskRef = useRef<HTMLDivElement | null>(null);
  const sigLineDeskRef = useRef<HTMLDivElement | null>(null);
  const locDeskRef = useRef<HTMLParagraphElement | null>(null);
  const sigClipMobRef = useRef<HTMLDivElement | null>(null);
  const locMobRef = useRef<HTMLParagraphElement | null>(null);
  const leftLabelEntranceRef = useRef<HTMLSpanElement | null>(null);
  const scrollCueEntranceRef = useRef<HTMLSpanElement | null>(null);

  const entranceTlRef = useRef<gsap.core.Timeline | null>(null);
  const scrollLockRef = useRef(false);
  const introProgressRef = useRef(0);
  const pointerTargetRef = useRef({ nx: 0, ny: 0 });
  const pointerCurrentRef = useRef({ nx: 0, ny: 0 });
  const finePointerRef = useRef(false);

  const [entranceSettled, setEntranceSettled] = useState(false);
  const [idleActive, setIdleActive] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [prevIndex, setPrevIndex] = useState<number | null>(null);
  const [incomingReady, setIncomingReady] = useState(false);

  // Coordinated GSAP layered entrance starting the instant the ivory curtain parts
  useEffect(() => {
    if (!revealed) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isDesktop =
      typeof window !== "undefined" && window.innerWidth >= 768;

    const allEntranceTargets = [
      portraitEntranceRef.current,
      deskNRef.current,
      deskERef.current,
      deskHRef.current,
      deskARef.current,
      mobNRef.current,
      mobERef.current,
      mobHRef.current,
      mobARef.current,
      sigClipDeskRef.current,
      sigLineDeskRef.current,
      locDeskRef.current,
      sigClipMobRef.current,
      locMobRef.current,
      leftLabelEntranceRef.current,
      scrollCueEntranceRef.current,
    ].filter(Boolean);

    if (prefersReduced || scrollLockRef.current) {
      gsap.set(allEntranceTargets, { clearProps: "all", opacity: 1 });
      if (sigClipDeskRef.current) {
        sigClipDeskRef.current.style.clipPath = "inset(0 0% 0 0)";
      }
      if (sigClipMobRef.current) {
        sigClipMobRef.current.style.clipPath = "inset(0 0% 0 0)";
      }
      if (sigLineDeskRef.current) {
        sigLineDeskRef.current.style.transform = "scaleX(1)";
      }
      setEntranceSettled(true);
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        setEntranceSettled(true);
      },
    });
    entranceTlRef.current = tl;

    // Portrait parallax entrance (50-850ms): 1.08 -> 1.0 + gentle positional drift
    if (portraitEntranceRef.current) {
      tl.fromTo(
        portraitEntranceRef.current,
        {
          scale: 1.08,
          x: isDesktop ? -22 : 0,
          y: isDesktop ? 8 : 16,
          opacity: 0.15,
        },
        {
          scale: 1,
          x: 0,
          y: 0,
          opacity: 1,
          duration: 0.85,
          ease: "power3.out",
          force3D: true,
        },
        0.04
      );
    }

    // Kinetic NEHA outline assembly (100-1000ms): per-letter staggered trajectories
    if (isDesktop) {
      const letters = [
        { el: deskNRef.current, x: -34, y: 24, scale: 1.07, at: 0.1 },
        { el: deskERef.current, x: -8, y: -26, scale: 1.06, at: 0.16 },
        { el: deskHRef.current, x: 10, y: 24, scale: 1.06, at: 0.22 },
        { el: deskARef.current, x: 34, y: -24, scale: 1.07, at: 0.28 },
      ];
      for (const { el, x, y, scale, at } of letters) {
        if (!el) continue;
        tl.fromTo(
          el,
          { x, y, scale, opacity: 0 },
          {
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            duration: 0.82,
            ease: "power3.out",
          },
          at
        );
      }
    } else {
      const mobLetters = [
        { el: mobNRef.current, x: -16, y: 12, scale: 1.05, at: 0.1 },
        { el: mobERef.current, x: -4, y: -14, scale: 1.04, at: 0.16 },
        { el: mobHRef.current, x: 5, y: 12, scale: 1.04, at: 0.22 },
        { el: mobARef.current, x: 16, y: -12, scale: 1.05, at: 0.28 },
      ];
      for (const { el, x, y, scale, at } of mobLetters) {
        if (!el) continue;
        tl.fromTo(
          el,
          { x, y, scale, opacity: 0 },
          {
            x: 0,
            y: 0,
            scale: 1,
            opacity: 1,
            duration: 0.78,
            ease: "power3.out",
          },
          at
        );
      }
    }

    // Handwritten Makeup artist signature left-to-right sweep (550-1150ms)
    const sigTarget = isDesktop ? sigClipDeskRef.current : sigClipMobRef.current;
    if (sigTarget) {
      tl.fromTo(
        sigTarget,
        { clipPath: "inset(0 100% 0 0)", opacity: 0.2 },
        {
          clipPath: "inset(0 0% 0 0)",
          opacity: 1,
          duration: 0.62,
          ease: "power2.out",
        },
        0.55
      );
    }
    if (isDesktop && sigLineDeskRef.current) {
      tl.fromTo(
        sigLineDeskRef.current,
        { scaleX: 0, opacity: 0 },
        { scaleX: 1, opacity: 1, duration: 0.45, ease: "power2.out" },
        0.72
      );
    }

    // Location (JHARKHAND), vertical annotation & scroll cue settle cleanly (750-1200ms)
    const locTarget = isDesktop ? locDeskRef.current : locMobRef.current;
    if (locTarget) {
      tl.fromTo(
        locTarget,
        { y: 10, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.48, ease: "power2.out" },
        0.78
      );
    }
    if (isDesktop && leftLabelEntranceRef.current) {
      tl.fromTo(
        leftLabelEntranceRef.current,
        { opacity: 0, y: 12 },
        { opacity: 1, y: 0, duration: 0.5, ease: "power2.out" },
        0.78
      );
    }
    if (scrollCueEntranceRef.current) {
      tl.fromTo(
        scrollCueEntranceRef.current,
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: 0.45, ease: "power2.out" },
        0.88
      );
    }

    return () => {
      tl.kill();
      if (entranceTlRef.current === tl) {
        entranceTlRef.current = null;
      }
    };
  }, [revealed]);

  // Lazy preload ONLY the next upcoming photograph strictly after entrance settles
  useEffect(() => {
    if (!entranceSettled || !idleActive) return;
    const nextIdx = (activeIndex + 1) % HERO_STILLS.length;
    const img = new Image();
    img.decoding = "async";
    img.src = HERO_STILLS[nextIdx].src;
  }, [entranceSettled, idleActive, activeIndex]);

  // Sequential portrait rotation (~4.6s per look), pausing on scroll or tab hidden
  useEffect(() => {
    if (!entranceSettled || !idleActive) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let swapClearTimer: number | null = null;
    let enterRafId: number | null = null;

    const advance = () => {
      if (document.hidden || introProgressRef.current >= 0.025) return;
      setActiveIndex((cur) => {
        const next = (cur + 1) % HERO_STILLS.length;
        setPrevIndex(cur);
        setIncomingReady(false);
        enterRafId = window.requestAnimationFrame(() => {
          enterRafId = window.requestAnimationFrame(() => {
            setIncomingReady(true);
          });
        });
        if (swapClearTimer !== null) window.clearTimeout(swapClearTimer);
        swapClearTimer = window.setTimeout(() => {
          setPrevIndex(null);
        }, TRANSITION_DURATION_MS + 80);
        return next;
      });
    };

    const interval = window.setInterval(advance, ROTATION_INTERVAL_MS);
    const onVisibility = () => {
      if (document.hidden && swapClearTimer !== null) {
        window.clearTimeout(swapClearTimer);
        setPrevIndex(null);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(interval);
      if (swapClearTimer !== null) window.clearTimeout(swapClearTimer);
      if (enterRafId !== null) window.cancelAnimationFrame(enterRafId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [entranceSettled, idleActive]);

  // Restrained desktop fine-pointer tracking (disabled on touch devices & reduced motion)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const isFine =
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    finePointerRef.current = isFine;
    if (!isFine) return;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (introProgressRef.current >= 0.025) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      pointerTargetRef.current.nx = Math.max(-1, Math.min(1, nx));
      pointerTargetRef.current.ny = Math.max(-1, Math.min(1, ny));
    };

    const onPointerLeave = () => {
      pointerTargetRef.current.nx = 0;
      pointerTargetRef.current.ny = 0;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
    };
  }, []);

  // Unified single-rAF scroll & restrained pointer-parallax updater
  useEffect(() => {
    const applyFrame = ({ introProgress }: ScrollHeroSyncState) => {
      const u = clamp01(introProgress);
      introProgressRef.current = u;

      // Scroll takes absolute priority: cancel unfinished entrance tweens & stop rotation
      if (u >= 0.02 && !scrollLockRef.current) {
        scrollLockRef.current = true;
        if (entranceTlRef.current?.isActive()) {
          entranceTlRef.current.progress(1).kill();
        }
        setIdleActive(false);
        setPrevIndex(null);
      } else if (u < 0.012 && scrollLockRef.current) {
        scrollLockRef.current = false;
        setIdleActive(true);
      }

      if (rootRef.current) {
        rootRef.current.style.visibility = u >= 0.985 ? "hidden" : "visible";
      }

      // Restrained desktop fine-pointer parallax active ONLY in settled State A
      if (finePointerRef.current && portraitParallaxRef.current && nehaParallaxRef.current) {
        const allowPointer = u < 0.025;
        const tx = allowPointer ? pointerTargetRef.current.nx : 0;
        const ty = allowPointer ? pointerTargetRef.current.ny : 0;
        const cur = pointerCurrentRef.current;
        cur.nx += (tx - cur.nx) * 0.08;
        cur.ny += (ty - cur.ny) * 0.08;

        if (Math.abs(cur.nx) > 0.002 || Math.abs(cur.ny) > 0.002 || !allowPointer) {
          portraitParallaxRef.current.style.transform = `translate3d(${(cur.nx * 8).toFixed(2)}px, ${(cur.ny * 5).toFixed(2)}px, 0)`;
          nehaParallaxRef.current.style.transform = `translate3d(${(cur.nx * -4).toFixed(2)}px, ${(cur.ny * -2.5).toFixed(2)}px, 0)`;
        }
      }

      // Canvas scrim stays opaque until State C hands off to Aadhya 0001
      if (veilRef.current) {
        const veilFade = smooth(range(u, 0.66, 0.96));
        veilRef.current.style.opacity = String(1 - veilFade);
      }

      // State B: Hero portrait settles toward darkness before Title Entry
      if (portraitScrollRef.current) {
        const pScale = 1 + range(u, 0.04, 0.6) * 0.06;
        const pFade = smooth(range(u, 0.28, 0.58));
        portraitScrollRef.current.style.opacity = String(1 - pFade);
        portraitScrollRef.current.style.transform = `translate3d(0, 0, 0) scale(${pScale.toFixed(4)})`;
      }

      // State B: Giant outlined NEHA expands & drifts outward smoothly
      if (nehaScrollRef.current) {
        const expand = range(u, 0.04, 0.56);
        const fadeOut = smooth(range(u, 0.22, 0.54));
        const scale = 1 + expand * 0.42;
        nehaScrollRef.current.style.opacity = String(1 - fadeOut);
        nehaScrollRef.current.style.transform = `translate3d(0, 0, 0) scale(${scale.toFixed(4)})`;
      }

      // State B: Signature, Jharkhand, left label & chevron clear rapidly on initial scroll
      if (u <= 0.005) {
        for (const el of [
          metaDesktopScrollRef.current,
          metaMobileScrollRef.current,
          leftLabelScrollRef.current,
          scrollCueScrollRef.current,
        ]) {
          if (el) {
            el.style.opacity = "";
            el.style.transform = "";
          }
        }
        if (scrollCueScrollRef.current) {
          scrollCueScrollRef.current.style.pointerEvents = "auto";
        }
      } else {
        const metaFade = smooth(range(u, 0.015, 0.24));
        const metaOpacity = String(1 - metaFade);
        const metaTransform = `translate3d(0, ${(metaFade * 18).toFixed(2)}px, 0)`;

        if (metaDesktopScrollRef.current) {
          metaDesktopScrollRef.current.style.opacity = metaOpacity;
          metaDesktopScrollRef.current.style.transform = metaTransform;
        }
        if (metaMobileScrollRef.current) {
          metaMobileScrollRef.current.style.opacity = metaOpacity;
          metaMobileScrollRef.current.style.transform = metaTransform;
        }
        if (leftLabelScrollRef.current) {
          leftLabelScrollRef.current.style.opacity = metaOpacity;
        }
        if (scrollCueScrollRef.current) {
          scrollCueScrollRef.current.style.opacity = metaOpacity;
          scrollCueScrollRef.current.style.pointerEvents =
            u < 0.12 ? "auto" : "none";
        }
      }

      // State C: Subtle architectural frame lines & "THE ANATOMY OF Beauty."
      if (frameLinesRef.current) {
        const lineIn = smooth(range(u, 0.42, 0.56));
        const lineOut = smooth(range(u, 0.8, 0.94));
        frameLinesRef.current.style.opacity = String(
          lineIn * (1 - lineOut) * 0.28
        );
      }

      if (titleWrapRef.current) {
        const tIn = smooth(range(u, 0.46, 0.62));
        const tOut = smooth(range(u, 0.78, 0.95));
        const tScale = 0.96 + tIn * 0.04 + tOut * 0.03;
        titleWrapRef.current.style.opacity = String(tIn * (1 - tOut));
        titleWrapRef.current.style.transform = `translate3d(0, 0, 0) scale(${tScale.toFixed(4)})`;
      }
    };

    return registerHeroUpdater(applyFrame);
  }, [registerHeroUpdater]);

  const currentStill = HERO_STILLS[activeIndex];
  const outgoingStill = prevIndex !== null ? HERO_STILLS[prevIndex] : null;
  const visibleLayers = outgoingStill
    ? [
        { still: outgoingStill, role: "outgoing" as const },
        { still: currentStill, role: "incoming" as const },
      ]
    : [{ still: currentStill, role: "active" as const }];

  return (
    <div
      ref={rootRef}
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none"
    >
      {/* Opaque Kohl ground hiding Aadhya frame 0001 until State C -> D handoff */}
      <div
        ref={veilRef}
        aria-hidden="true"
        className="absolute inset-0 bg-[#0B0B0B] will-change-[opacity]"
      />

      {/* Portrait Layer (Scroll outer -> Pointer parallax mid -> GSAP entrance inner) */}
      <div
        ref={portraitScrollRef}
        className="absolute inset-0 will-change-[opacity,transform]"
      >
        <div
          ref={portraitParallaxRef}
          className="h-full w-full will-change-transform"
        >
          <div
            ref={portraitEntranceRef}
            style={{ opacity: revealed ? undefined : 0 }}
            className="relative h-full w-full md:w-[58vw] lg:w-[56vw] will-change-[opacity,transform]"
          >
            {visibleLayers.map(({ still, role }) => {
              const desktopMask = `linear-gradient(to right, rgba(0,0,0,0.85) 0%, #000 5%, #000 ${still.desktopMaskStartPct}%, transparent ${still.desktopMaskEndPct}%)`;
              const desktopBottomMask = `linear-gradient(to bottom, rgba(0,0,0,0.92) 0%, #000 8%, #000 84%, transparent 100%)`;
              const transitionOpacity =
                role === "outgoing"
                  ? incomingReady
                    ? "opacity-0"
                    : "opacity-100"
                  : role === "incoming"
                    ? incomingReady
                      ? "opacity-100 scale-100"
                      : "opacity-0 scale-[1.03]"
                    : "opacity-100 scale-100";

              return (
                <div
                  key={`${still.id}-${role}`}
                  data-hero-still={still.id}
                  style={{
                    transitionDuration: `${TRANSITION_DURATION_MS}ms`,
                  }}
                  className={`absolute inset-0 transition-[opacity,transform] ease-out ${transitionOpacity}`}
                >
                  {/* Desktop portrait with face-safe alpha edge blending */}
                  <div
                    style={{
                      WebkitMaskImage: `${desktopMask}, ${desktopBottomMask}`,
                      WebkitMaskComposite: "source-in",
                      maskImage: `${desktopMask}, ${desktopBottomMask}`,
                      maskComposite: "intersect",
                    }}
                    className="hidden md:block h-full w-full"
                  >
                    <img
                      src={still.src}
                      alt={still.alt}
                      decoding="async"
                      fetchPriority={role === "active" ? "high" : "low"}
                      style={{ objectPosition: still.desktopObjectPos }}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  {/* Mobile portrait keeping full upper face, eyes, and lips bright */}
                  <img
                    src={still.src}
                    alt={still.alt}
                    decoding="async"
                    fetchPriority={role === "active" ? "high" : "low"}
                    style={{ objectPosition: still.mobileObjectPos }}
                    className="block h-full w-full object-cover md:hidden"
                  />
                </div>
              );
            })}

            {/* Subtle top nav scrim & mobile bottom legibility gradient (leaves faces bright) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#0B0B0B]/65 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none md:hidden absolute inset-x-0 bottom-0 h-[36dvh] bg-gradient-to-t from-[#0B0B0B] via-[#0B0B0B]/72 to-transparent"
            />
          </div>
        </div>
      </div>

      {/* Desktop Left Vertical Editorial Annotation */}
      <div
        ref={leftLabelScrollRef}
        aria-hidden="true"
        className="hidden md:flex fixed left-5 top-1/2 -translate-y-1/2 items-center will-change-[opacity]"
      >
        <span
          ref={leftLabelEntranceRef}
          style={{ opacity: revealed ? undefined : 0 }}
          className="origin-center -rotate-90 whitespace-nowrap font-sans text-[9px] font-medium uppercase tracking-[0.42em] text-[#F4F0EA]/72"
        >
          MAKEUP · BEAUTY · BRIDAL
        </span>
      </div>

      {/* Kinetic Outlined NEHA Typography (Scroll outer -> Pointer parallax mid -> Individual SVG letter tweens) */}
      <div
        ref={nehaScrollRef}
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center will-change-[opacity,transform]"
      >
        <div
          ref={nehaParallaxRef}
          className="flex h-full w-full items-center justify-center will-change-transform"
        >
          {/* Desktop SVG */}
          <svg
            viewBox="0 0 1600 500"
            className="hidden md:block w-[93vw] max-w-[1800px] overflow-visible drop-shadow-[0_1px_8px_rgba(11,11,11,0.5)]"
          >
            {(
              [
                { ref: deskNRef, ch: "N", x: 185 },
                { ref: deskERef, ch: "E", x: 605 },
                { ref: deskHRef, ch: "H", x: 1015 },
                { ref: deskARef, ch: "A", x: 1415 },
              ] as const
            ).map(({ ref, ch, x }) => (
              <text
                key={ch}
                ref={ref}
                x={x}
                y="395"
                textAnchor="middle"
                fill="none"
                stroke="#F4F0EA"
                strokeOpacity="0.92"
                strokeWidth="1.15"
                vectorEffect="non-scaling-stroke"
                style={{
                  opacity: revealed ? undefined : 0,
                  transformBox: "fill-box",
                  transformOrigin: "center center",
                  fontFamily:
                    "var(--font-display), 'Playfair Display', Georgia, serif",
                  fontSize: "430px",
                  fontWeight: 400,
                }}
              >
                {ch}
              </text>
            ))}
          </svg>

          {/* Mobile SVG */}
          <div className="md:hidden absolute inset-x-0 top-[53dvh] flex justify-center px-3">
            <svg
              viewBox="0 0 800 260"
              className="w-[94vw] overflow-visible drop-shadow-[0_1px_6px_rgba(11,11,11,0.65)]"
            >
              {(
                [
                  { ref: mobNRef, ch: "N", x: 105 },
                  { ref: mobERef, ch: "E", x: 310 },
                  { ref: mobHRef, ch: "H", x: 505 },
                  { ref: mobARef, ch: "A", x: 695 },
                ] as const
              ).map(({ ref, ch, x }) => (
                <text
                  key={ch}
                  ref={ref}
                  x={x}
                  y="206"
                  textAnchor="middle"
                  fill="none"
                  stroke="#F4F0EA"
                  strokeOpacity="0.90"
                  strokeWidth="1.05"
                  vectorEffect="non-scaling-stroke"
                  style={{
                    opacity: revealed ? undefined : 0,
                    transformBox: "fill-box",
                    transformOrigin: "center center",
                    fontFamily:
                      "var(--font-display), 'Playfair Display', Georgia, serif",
                    fontSize: "225px",
                    fontWeight: 400,
                  }}
                >
                  {ch}
                </text>
              ))}
            </svg>
          </div>
        </div>
      </div>

      {/* Desktop Handwritten Signature + JHARKHAND (Lower-Right) */}
      <div
        ref={metaDesktopScrollRef}
        className="hidden md:flex flex-col items-center fixed right-[11vw] bottom-[15dvh] text-center will-change-[opacity,transform]"
      >
        <div
          ref={sigClipDeskRef}
          style={{
            opacity: revealed ? undefined : 0,
            clipPath: "inset(0 100% 0 0)",
          }}
          className="px-2 will-change-[clip-path,opacity]"
        >
          <p className="font-script text-[clamp(2.5rem,4.4vw,4.35rem)] leading-none text-[#F4F0EA] drop-shadow-[0_1px_12px_rgba(11,11,11,0.9)]">
            Makeup artist
          </p>
        </div>
        <div
          ref={sigLineDeskRef}
          style={{ opacity: revealed ? undefined : 0 }}
          className="mt-3 h-px w-10 origin-left bg-[#B69A70]/70 will-change-[transform,opacity]"
        />
        <p
          ref={locDeskRef}
          style={{ opacity: revealed ? undefined : 0 }}
          className="mt-3 font-sans text-[11px] font-medium uppercase tracking-[0.46em] text-[#F4F0EA]/88 will-change-[transform,opacity]"
        >
          JHARKHAND
        </p>
      </div>

      {/* Mobile Signature + JHARKHAND */}
      <div
        ref={metaMobileScrollRef}
        className="md:hidden fixed inset-x-0 bottom-[max(8.5dvh,env(safe-area-inset-bottom)+52px)] flex flex-col items-center text-center will-change-[opacity,transform]"
      >
        <div
          ref={sigClipMobRef}
          style={{
            opacity: revealed ? undefined : 0,
            clipPath: "inset(0 100% 0 0)",
          }}
          className="px-2 will-change-[clip-path,opacity]"
        >
          <p className="font-script text-[2.4rem] leading-none text-[#F4F0EA] drop-shadow-[0_2px_10px_rgba(11,11,11,0.95)]">
            Makeup artist
          </p>
        </div>
        <p
          ref={locMobRef}
          style={{ opacity: revealed ? undefined : 0 }}
          className="mt-2.5 font-sans text-[9.5px] font-medium uppercase tracking-[0.46em] text-[#F4F0EA]/85 will-change-[transform,opacity]"
        >
          JHARKHAND
        </p>
      </div>

      {/* Bottom Scroll Chevron Cue */}
      <button
        ref={scrollCueScrollRef}
        type="button"
        aria-label="Scroll into The Anatomy of Beauty"
        onClick={onEnterCinematic}
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 p-2 text-[#F4F0EA]/80 hover:text-[#B69A70] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#B69A70] md:bottom-6 will-change-[opacity]"
      >
        <span
          ref={scrollCueEntranceRef}
          style={{ opacity: revealed ? undefined : 0 }}
          className="block"
        >
          <svg
            viewBox="0 0 24 24"
            className="animate-scroll-cue h-4 w-4 md:h-5 md:w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
          >
            <path
              d="M6 9l6 6 6-6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {/* State C: Subtle architectural flanking hairlines */}
      <div
        ref={frameLinesRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 will-change-[opacity]"
      >
        <div className="mx-auto flex h-full max-w-4xl items-center justify-between px-8 md:px-16">
          <div className="h-[64dvh] w-px -rotate-[12deg] bg-gradient-to-b from-transparent via-[#F4F0EA]/70 to-transparent" />
          <div className="h-[64dvh] w-px rotate-[12deg] bg-gradient-to-b from-transparent via-[#F4F0EA]/70 to-transparent" />
        </div>
      </div>

      {/* State C: Centered "THE ANATOMY OF Beauty." Title Handoff */}
      <div
        ref={titleWrapRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center opacity-0 will-change-[opacity,transform]"
      >
        <span className="font-sans text-[10px] font-medium uppercase tracking-[0.44em] text-[#B69A70] md:text-[11px]">
          THE ANATOMY OF
        </span>
        <h2 className="mt-2 font-display text-[clamp(2.8rem,7vw,5.4rem)] font-normal italic leading-none tracking-[0.01em] text-[#F4F0EA]">
          Beauty.
        </h2>
      </div>
    </div>
  );
}
