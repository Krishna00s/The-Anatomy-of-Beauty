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

const DESK_SVG_WIDTH = 1800;
const DESK_SVG_HEIGHT = 420;
const MOB_SVG_WIDTH = 900;
const MOB_SVG_HEIGHT = 220;

const PRIYANKA_LETTERS = [
  { ch: "P", deskX: 168, mobX: 84, enterX: -30, enterY: 22, enterScale: 1.07, mobEnterX: -14, mobEnterY: 10 },
  { ch: "R", deskX: 380, mobX: 190, enterX: -18, enterY: -22, enterScale: 1.06, mobEnterX: -8, mobEnterY: -12 },
  { ch: "I", deskX: 554, mobX: 277, enterX: -8, enterY: 20, enterScale: 1.06, mobEnterX: -4, mobEnterY: 10 },
  { ch: "Y", deskX: 723, mobX: 362, enterX: -2, enterY: -22, enterScale: 1.05, mobEnterX: -1, mobEnterY: -12 },
  { ch: "A", deskX: 942, mobX: 471, enterX: 6, enterY: 22, enterScale: 1.05, mobEnterX: 3, mobEnterY: 10 },
  { ch: "N", deskX: 1172, mobX: 586, enterX: 14, enterY: -20, enterScale: 1.06, mobEnterX: 6, mobEnterY: -10 },
  { ch: "K", deskX: 1405, mobX: 702, enterX: 22, enterY: 22, enterScale: 1.06, mobEnterX: 10, mobEnterY: 10 },
  { ch: "A", deskX: 1632, mobX: 816, enterX: 30, enterY: -22, enterScale: 1.07, mobEnterX: 14, mobEnterY: -12 },
] as const;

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
  const heroTitleScrollRef = useRef<HTMLDivElement | null>(null);
  const metaDesktopScrollRef = useRef<HTMLDivElement | null>(null);
  const metaMobileScrollRef = useRef<HTMLDivElement | null>(null);
  const leftLabelScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollCueScrollRef = useRef<HTMLButtonElement | null>(null);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const frameLinesRef = useRef<HTMLDivElement | null>(null);

  // Pointer-parallax intermediate wrappers (desktop fine-pointer only in settled State A)
  const portraitParallaxRef = useRef<HTMLDivElement | null>(null);
  const desktopSvgRef = useRef<SVGSVGElement | null>(null);
  const deskLetterProxyRefs = useRef<(SVGGElement | null)[]>([]);
  const letterFillRefs = useRef<(SVGTextElement | null)[]>([]);
  const fillStopRefs = useRef<
    {
      s1: SVGStopElement | null;
      s2: SVGStopElement | null;
      s3: SVGStopElement | null;
      s4: SVGStopElement | null;
    }[]
  >([]);

  // Inner GSAP choreographed entrance refs
  const portraitEntranceRef = useRef<HTMLDivElement | null>(null);
  const deskLetterRefs = useRef<(SVGTextElement | null)[]>([]);
  const mobLetterRefs = useRef<(SVGTextElement | null)[]>([]);
  const sigClipDeskRef = useRef<HTMLDivElement | null>(null);
  const sigLineDeskRef = useRef<HTMLDivElement | null>(null);
  const locDeskRef = useRef<HTMLParagraphElement | null>(null);
  const sigClipMobRef = useRef<HTMLDivElement | null>(null);
  const locMobRef = useRef<HTMLParagraphElement | null>(null);
  const leftLabelEntranceRef = useRef<HTMLSpanElement | null>(null);
  const scrollCueEntranceRef = useRef<HTMLSpanElement | null>(null);

  const entranceTlRef = useRef<gsap.core.Timeline | null>(null);
  const entranceSettledRef = useRef(false);
  const scrollLockRef = useRef(false);
  const introProgressRef = useRef(0);
  const lastTickAtRef = useRef(0);
  const pointerTargetRef = useRef({ nx: 0, ny: 0 });
  const pointerCurrentRef = useRef({ nx: 0, ny: 0 });
  const pointerCoordsRef = useRef({ x: 0, y: 0, active: false });
  const wordWaveRef = useRef({ hovered: false, progress: 0, anchorIdx: 0 });
  const letterGeometryRef = useRef<{
    scaleX: number;
    scaleY: number;
    haloRadius: number;
    wordBounds: { left: number; right: number; top: number; bottom: number };
    centers: {
      cx: number;
      cy: number;
      left: number;
      right: number;
      top: number;
      bottom: number;
    }[];
  } | null>(null);
  const letterStatesRef = useRef(
    PRIYANKA_LETTERS.map(() => ({ x: 0, y: 0, scale: 1, rot: 0 }))
  );
  const letterFillProgressRef = useRef<number[]>(
    PRIYANKA_LETTERS.map(() => 0)
  );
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
      ...deskLetterRefs.current,
      ...mobLetterRefs.current,
      sigClipDeskRef.current,
      sigLineDeskRef.current,
      locDeskRef.current,
      sigClipMobRef.current,
      locMobRef.current,
      leftLabelEntranceRef.current,
      scrollCueEntranceRef.current,
    ].filter(Boolean);

    const snapAllToRest = () => {
      gsap.killTweensOf(allEntranceTargets);
      gsap.set(allEntranceTargets, {
        x: 0,
        y: 0,
        scale: 1,
        opacity: 1,
      });
      if (sigClipDeskRef.current) {
        sigClipDeskRef.current.style.clipPath = "";
      }
      if (sigClipMobRef.current) {
        sigClipMobRef.current.style.clipPath = "";
      }
      if (sigLineDeskRef.current) {
        sigLineDeskRef.current.style.transform = "";
      }
    };

    // Baseline guarantee: all desktop & mobile targets rest cleanly visible even if GSAP is skipped or fails.
    snapAllToRest();

    if (prefersReduced || scrollLockRef.current) {
      entranceSettledRef.current = true;
      setEntranceSettled(true);
      return;
    }

    let tl: gsap.core.Timeline;
    try {
      tl = gsap.timeline({
        onComplete: () => {
          entranceSettledRef.current = true;
          setEntranceSettled(true);
        },
      });
      entranceTlRef.current = tl;

      // Portrait parallax entrance (~1.5x extended): 1.08 -> 1.0 + gentle positional drift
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
            duration: 1.28,
            ease: "power3.out",
            force3D: true,
          },
          0.06
        );
      }

      // Kinetic PRIYANKA outline assembly (~1.5x extended): per-letter staggered trajectories
      if (isDesktop) {
        for (let i = 0; i < PRIYANKA_LETTERS.length; i += 1) {
          const el = deskLetterRefs.current[i];
          if (!el) continue;
          const spec = PRIYANKA_LETTERS[i];
          tl.fromTo(
            el,
            { x: spec.enterX, y: spec.enterY, scale: spec.enterScale, opacity: 0 },
            {
              x: 0,
              y: 0,
              scale: 1,
              opacity: 1,
              duration: 1.18,
              ease: "power3.out",
            },
            0.14 + i * 0.05
          );
        }
      } else {
        for (let i = 0; i < PRIYANKA_LETTERS.length; i += 1) {
          const el = mobLetterRefs.current[i];
          if (!el) continue;
          const spec = PRIYANKA_LETTERS[i];
          tl.fromTo(
            el,
            {
              x: spec.mobEnterX,
              y: spec.mobEnterY,
              scale: 1.045,
              opacity: 0,
            },
            {
              x: 0,
              y: 0,
              scale: 1,
              opacity: 1,
              duration: 1.12,
              ease: "power3.out",
            },
            0.14 + i * 0.05
          );
        }
      }

      // Handwritten Makeup artist signature left-to-right sweep (~1.5x extended)
      const sigTarget = isDesktop ? sigClipDeskRef.current : sigClipMobRef.current;
      if (sigTarget) {
        tl.fromTo(
          sigTarget,
          { clipPath: "inset(0 100% 0 0)", opacity: 0.2 },
          {
            clipPath: "inset(0 0% 0 0)",
            opacity: 1,
            duration: 0.93,
            ease: "power2.out",
          },
          0.82
        );
      }
      if (isDesktop && sigLineDeskRef.current) {
        tl.fromTo(
          sigLineDeskRef.current,
          { scaleX: 0, opacity: 0 },
          { scaleX: 1, opacity: 1, duration: 0.68, ease: "power2.out" },
          1.08
        );
      }

      // Location (JHARKHAND), vertical annotation & scroll cue settle cleanly (~1.5x extended)
      const locTarget = isDesktop ? locDeskRef.current : locMobRef.current;
      if (locTarget) {
        tl.fromTo(
          locTarget,
          { y: 10, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.72, ease: "power2.out" },
          1.17
        );
      }
      if (isDesktop && leftLabelEntranceRef.current) {
        tl.fromTo(
          leftLabelEntranceRef.current,
          { opacity: 0, y: 12 },
          { opacity: 1, y: 0, duration: 0.75, ease: "power2.out" },
          1.17
        );
      }
      if (scrollCueEntranceRef.current) {
        tl.fromTo(
          scrollCueEntranceRef.current,
          { opacity: 0, y: 6 },
          { opacity: 1, y: 0, duration: 0.68, ease: "power2.out" },
          1.32
        );
      }
    } catch {
      snapAllToRest();
      entranceSettledRef.current = true;
      queueMicrotask(() => setEntranceSettled(true));
      return;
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

  // Cache resting desktop PRIYANKA letter geometry (updated ONLY on mount/resize/settle, never per pointermove)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const measureDesktopLetters = () => {
      const svg = desktopSvgRef.current;
      if (!svg || window.innerWidth < 768) {
        letterGeometryRef.current = null;
        return;
      }
      const svgRect = svg.getBoundingClientRect();
      if (svgRect.width <= 0 || svgRect.height <= 0) return;

      // Normalize back to u = 0 resting coordinates even if resized slightly scrolled.
      const scrollScale = Math.max(
        0.01,
        1 + range(introProgressRef.current, 0.04, 0.56) * 0.42
      );
      const baseWidth = svgRect.width / scrollScale;
      const baseHeight = svgRect.height / scrollScale;
      const centerXView = svgRect.left + svgRect.width * 0.5;
      const centerYView = svgRect.top + svgRect.height * 0.5;
      const baseLeft = centerXView - baseWidth * 0.5;
      const baseTop = centerYView - baseHeight * 0.5;

      const scaleX = baseWidth / DESK_SVG_WIDTH;
      const scaleY = baseHeight / DESK_SVG_HEIGHT;

      const centers = PRIYANKA_LETTERS.map((spec, idx) => {
        const textEl = deskLetterRefs.current[idx];
        if (!textEl) {
          const cx = baseLeft + spec.deskX * scaleX;
          const cy = baseTop + DESK_SVG_HEIGHT * 0.5 * scaleY;
          return {
            cx,
            cy,
            left: cx - 75 * scaleX,
            right: cx + 75 * scaleX,
            top: cy - 95 * scaleY,
            bottom: cy + 95 * scaleY,
          };
        }
        const bbox = textEl.getBBox();
        const left = baseLeft + bbox.x * scaleX;
        const right = left + bbox.width * scaleX;
        const top = baseTop + bbox.y * scaleY;
        const bottom = top + bbox.height * scaleY;
        return {
          cx: left + bbox.width * 0.5 * scaleX,
          cy: top + bbox.height * 0.5 * scaleY,
          left,
          right,
          top,
          bottom,
        };
      });

      const wordBounds = centers.reduce(
        (acc, c) => ({
          left: Math.min(acc.left, c.left),
          right: Math.max(acc.right, c.right),
          top: Math.min(acc.top, c.top),
          bottom: Math.max(acc.bottom, c.bottom),
        }),
        {
          left: Number.POSITIVE_INFINITY,
          right: Number.NEGATIVE_INFINITY,
          top: Number.POSITIVE_INFINITY,
          bottom: Number.NEGATIVE_INFINITY,
        }
      );

      letterGeometryRef.current = {
        scaleX,
        scaleY,
        haloRadius: Math.max(200, baseWidth * 0.19),
        wordBounds,
        centers,
      };
    };

    measureDesktopLetters();

    let active = true;
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (active) measureDesktopLetters();
      });
    }

    const observer = new ResizeObserver(measureDesktopLetters);
    if (desktopSvgRef.current) {
      observer.observe(desktopSvgRef.current);
    }
    window.addEventListener("resize", measureDesktopLetters, { passive: true });
    return () => {
      active = false;
      observer.disconnect();
      window.removeEventListener("resize", measureDesktopLetters);
    };
  }, [entranceSettled]);

  // Restrained desktop fine-pointer tracking (disabled on touch devices, during opening, & on scroll)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const isFine =
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    finePointerRef.current = isFine;
    if (!isFine) return;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (!entranceSettledRef.current || introProgressRef.current >= 0.025) return;
      pointerCoordsRef.current.x = e.clientX;
      pointerCoordsRef.current.y = e.clientY;
      pointerCoordsRef.current.active = true;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      pointerTargetRef.current.nx = Math.max(-1, Math.min(1, nx));
      pointerTargetRef.current.ny = Math.max(-1, Math.min(1, ny));
    };

    const onPointerLeave = () => {
      pointerCoordsRef.current.active = false;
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

  // Unified single-rAF scroll, portrait parallax & per-letter proximity updater
  useEffect(() => {
    const applyFrame = ({ introProgress, timestampMs }: ScrollHeroSyncState) => {
      const u = clamp01(introProgress);
      introProgressRef.current = u;

      const now = timestampMs ?? performance.now();
      const dt =
        lastTickAtRef.current > 0
          ? Math.min(50, Math.max(1, now - lastTickAtRef.current))
          : 16.67;
      lastTickAtRef.current = now;
      const alpha = 1 - Math.pow(0.86, dt / (1000 / 60));

      // Scroll takes absolute priority: cancel unfinished entrance tweens & stop rotation
      if (u >= 0.02 && !scrollLockRef.current) {
        scrollLockRef.current = true;
        if (entranceTlRef.current?.isActive()) {
          entranceTlRef.current.progress(1).kill();
          entranceSettledRef.current = true;
          setEntranceSettled(true);
        }
        pointerCoordsRef.current.active = false;
        pointerTargetRef.current.nx = 0;
        pointerTargetRef.current.ny = 0;
        setIdleActive(false);
        setPrevIndex(null);
      } else if (u < 0.012 && scrollLockRef.current) {
        scrollLockRef.current = false;
        setIdleActive(true);
      }

      if (rootRef.current) {
        rootRef.current.style.visibility = u >= 0.985 ? "hidden" : "visible";
      }

      // Pointer interactions are strictly limited to settled State A on desktop fine pointers
      const allowPointer =
        finePointerRef.current &&
        entranceSettledRef.current &&
        !scrollLockRef.current &&
        u < 0.025 &&
        !document.hidden;

      if (portraitParallaxRef.current) {
        const tx = allowPointer && pointerCoordsRef.current.active ? pointerTargetRef.current.nx : 0;
        const ty = allowPointer && pointerCoordsRef.current.active ? pointerTargetRef.current.ny : 0;
        const cur = pointerCurrentRef.current;
        cur.nx += (tx - cur.nx) * alpha;
        cur.ny += (ty - cur.ny) * alpha;

        if (Math.abs(cur.nx) > 0.0015 || Math.abs(cur.ny) > 0.0015) {
          portraitParallaxRef.current.style.transform = `translate3d(${(cur.nx * 7).toFixed(2)}px, ${(cur.ny * 4.5).toFixed(2)}px, 0)`;
        } else if (portraitParallaxRef.current.style.transform) {
          cur.nx = 0;
          cur.ny = 0;
          portraitParallaxRef.current.style.transform = "";
        }
      }

      const proxies = deskLetterProxyRefs.current;
      const fillEls = letterFillRefs.current;
      const fillStops = fillStopRefs.current;
      const fillProgress = letterFillProgressRef.current;
      const geom = letterGeometryRef.current;
      const ptr = pointerCoordsRef.current;
      const letterStates = letterStatesRef.current;
      const wave = wordWaveRef.current;

      const isWordHovered =
        allowPointer &&
        ptr.active &&
        geom !== null &&
        ptr.x >= geom.wordBounds.left - 24 &&
        ptr.x <= geom.wordBounds.right + 24 &&
        ptr.y >= geom.wordBounds.top - 20 &&
        ptr.y <= geom.wordBounds.bottom + 20;

      if (isWordHovered && geom) {
        if (!wave.hovered) {
          wave.hovered = true;
          // Anchor wave origin at whichever letter cursor entered closest to
          let bestIdx = 0;
          let bestDx = Number.POSITIVE_INFINITY;
          for (let k = 0; k < geom.centers.length; k += 1) {
            const d = Math.abs(ptr.x - geom.centers[k].cx);
            if (d < bestDx) {
              bestDx = d;
              bestIdx = k;
            }
          }
          wave.anchorIdx = bestIdx;
        }
        wave.progress = Math.min(1, wave.progress + dt / 1550);
      } else {
        wave.hovered = false;
        wave.progress = Math.max(0, wave.progress - dt / 820);
      }

      const maxAnchorDist = Math.max(
        1,
        wave.anchorIdx,
        PRIYANKA_LETTERS.length - 1 - wave.anchorIdx
      );

      for (let i = 0; i < PRIYANKA_LETTERS.length; i += 1) {
        const proxy = proxies[i];
        if (!proxy) continue;

        let targetX = 0;
        let targetY = 0;
        let targetScale = 1;
        let targetRot = 0;

        if (allowPointer && ptr.active && geom) {
          const center = geom.centers[i];
          const dx = ptr.x - center.cx;
          const dy = ptr.y - center.cy;
          const dist = Math.hypot(dx, dy);
          const prox = Math.exp(
            -1.45 * (dist / geom.haloRadius) * (dist / geom.haloRadius)
          );

          if (prox > 0.002) {
            const dirNorm = Math.hypot(dx, dy, 170);
            targetX = (dx / dirNorm) * 16 * prox;
            targetY = (dy / dirNorm) * 12 * prox;
            targetScale = 1 + 0.032 * prox;
            targetRot = Math.max(
              -0.85,
              Math.min(0.85, (dx / geom.haloRadius) * 1.15 * prox)
            );
          }
        }

        // Cascading liquid silk-ink white fill across ALL 8 letters when hovering PRIYANKA
        const distNorm = Math.abs(i - wave.anchorIdx) / maxAnchorDist;
        const targetFill = isWordHovered
          ? clamp01((wave.progress - distNorm * 0.44) / 0.56)
          : 0;
        const prevFill = fillProgress[i];
        const nextFill = isWordHovered
          ? targetFill > prevFill
            ? Math.min(targetFill, prevFill + dt / 720)
            : targetFill
          : Math.max(0, prevFill - dt / 780);

        if (nextFill !== prevFill) {
          fillProgress[i] = nextFill;
          const fillEl = fillEls[i];
          const stops = fillStops[i];
          if (fillEl && stops) {
            if (nextFill <= 0.001) {
              fillEl.style.opacity = "0";
              fillEl.style.visibility = "hidden";
              if (!fillEl.getAttribute("mask")) {
                fillEl.setAttribute("mask", `url(#priyanka-fill-mask-${i})`);
              }
            } else if (nextFill >= 0.995) {
              // Remove mask at 100% so every serif & ascender renders crisp pure #FFFFFF with zero clipping
              fillEl.removeAttribute("mask");
              fillEl.style.visibility = "visible";
              fillEl.style.opacity = "1";
            } else {
              if (!fillEl.getAttribute("mask")) {
                fillEl.setAttribute("mask", `url(#priyanka-fill-mask-${i})`);
              }
              const eased =
                nextFill < 0.5
                  ? 4 * nextFill * nextFill * nextFill
                  : 1 - Math.pow(-2 * nextFill + 2, 3) / 2;
              const lead = eased * 1.32;
              const o1 = Math.max(0, Math.min(1, lead - 0.30));
              const o2 = Math.max(0, Math.min(1, lead - 0.15));
              const o3 = Math.max(0, Math.min(1, lead - 0.02));
              const o4 = Math.max(0, Math.min(1, lead));
              stops.s1?.setAttribute("offset", `${(o1 * 100).toFixed(2)}%`);
              stops.s2?.setAttribute("offset", `${(o2 * 100).toFixed(2)}%`);
              stops.s3?.setAttribute("offset", `${(o3 * 100).toFixed(2)}%`);
              stops.s4?.setAttribute("offset", `${(o4 * 100).toFixed(2)}%`);
              fillEl.style.visibility = "visible";
              fillEl.style.opacity = String(Math.min(1, eased * 4.5));
            }
          }
        }

        const st = letterStates[i];
        st.x += (targetX - st.x) * alpha;
        st.y += (targetY - st.y) * alpha;
        st.scale += (targetScale - st.scale) * alpha;
        st.rot += (targetRot - st.rot) * alpha;

        const atRest =
          Math.abs(st.x) < 0.02 &&
          Math.abs(st.y) < 0.02 &&
          Math.abs(st.scale - 1) < 0.0002 &&
          Math.abs(st.rot) < 0.005;

        if (atRest) {
          st.x = 0;
          st.y = 0;
          st.scale = 1;
          st.rot = 0;
          if (proxy.style.transform) {
            proxy.style.transform = "";
          }
        } else if (geom) {
          const svgX = (st.x / geom.scaleX).toFixed(2);
          const svgY = (st.y / geom.scaleY).toFixed(2);
          proxy.style.transform = `translate(${svgX}px, ${svgY}px) rotate(${st.rot.toFixed(3)}deg) scale(${st.scale.toFixed(4)})`;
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

      // State B: Giant outlined PRIYANKA expands & drifts outward smoothly
      if (heroTitleScrollRef.current) {
        const expand = range(u, 0.04, 0.56);
        const fadeOut = smooth(range(u, 0.22, 0.54));
        const scale = 1 + expand * 0.42;
        heroTitleScrollRef.current.style.opacity = String(1 - fadeOut);
        heroTitleScrollRef.current.style.transform = `translate3d(0, 0, 0) scale(${scale.toFixed(4)})`;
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

      {/* Kinetic Outlined PRIYANKA Typography (Scroll outer -> Independent per-letter cursor <g> -> GSAP entrance <text>) */}
      <div
        ref={heroTitleScrollRef}
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center will-change-[opacity,transform]"
      >
        <div className="flex h-full w-full items-center justify-center">
          {/* Desktop SVG */}
          <svg
            ref={desktopSvgRef}
            viewBox={`0 0 ${DESK_SVG_WIDTH} ${DESK_SVG_HEIGHT}`}
            className="hidden md:block aspect-[30/7] w-[94vw] max-w-[1820px] overflow-visible drop-shadow-[0_1px_8px_rgba(11,11,11,0.5)]"
          >
            <defs>
              {PRIYANKA_LETTERS.map(({ ch, deskX }, idx) => (
                <g key={`fill-def-${ch}-${idx}`}>
                  <linearGradient
                    id={`priyanka-fill-grad-${idx}`}
                    gradientUnits="userSpaceOnUse"
                    x1={deskX - 70}
                    y1="325"
                    x2={deskX + 55}
                    y2="100"
                  >
                    <stop
                      ref={(el) => {
                        fillStopRefs.current[idx] ??= {
                          s1: null,
                          s2: null,
                          s3: null,
                          s4: null,
                        };
                        fillStopRefs.current[idx].s1 = el;
                      }}
                      offset="0%"
                      stopColor="#FFFFFF"
                      stopOpacity="1"
                    />
                    <stop
                      ref={(el) => {
                        fillStopRefs.current[idx] ??= {
                          s1: null,
                          s2: null,
                          s3: null,
                          s4: null,
                        };
                        fillStopRefs.current[idx].s2 = el;
                      }}
                      offset="0%"
                      stopColor="#FFFFFF"
                      stopOpacity="0.92"
                    />
                    <stop
                      ref={(el) => {
                        fillStopRefs.current[idx] ??= {
                          s1: null,
                          s2: null,
                          s3: null,
                          s4: null,
                        };
                        fillStopRefs.current[idx].s3 = el;
                      }}
                      offset="0%"
                      stopColor="#FFFFFF"
                      stopOpacity="0.22"
                    />
                    <stop
                      ref={(el) => {
                        fillStopRefs.current[idx] ??= {
                          s1: null,
                          s2: null,
                          s3: null,
                          s4: null,
                        };
                        fillStopRefs.current[idx].s4 = el;
                      }}
                      offset="0%"
                      stopColor="#FFFFFF"
                      stopOpacity="0"
                    />
                  </linearGradient>
                  <mask
                    id={`priyanka-fill-mask-${idx}`}
                    maskUnits="userSpaceOnUse"
                  >
                    <rect
                      x={deskX - 180}
                      y="40"
                      width="360"
                      height="340"
                      fill={`url(#priyanka-fill-grad-${idx})`}
                    />
                  </mask>
                </g>
              ))}
            </defs>
            {PRIYANKA_LETTERS.map(({ ch, deskX }, idx) => (
              <g
                key={`${ch}-${idx}`}
                ref={(el) => {
                  deskLetterProxyRefs.current[idx] = el;
                }}
                className="[transform-box:fill-box] origin-center"
              >
                <text
                  ref={(el) => {
                    letterFillRefs.current[idx] = el;
                  }}
                  x={deskX}
                  y="310"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  stroke="none"
                  mask={`url(#priyanka-fill-mask-${idx})`}
                  fontFamily="var(--font-display), 'Playfair Display', Georgia, serif"
                  fontSize="265"
                  fontWeight="400"
                  style={{ opacity: 0, visibility: "hidden" }}
                >
                  {ch}
                </text>
                <text
                  ref={(el) => {
                    deskLetterRefs.current[idx] = el;
                  }}
                  x={deskX}
                  y="310"
                  textAnchor="middle"
                  fill="none"
                  stroke="#F4F0EA"
                  strokeOpacity="0.92"
                  strokeWidth="1.15"
                  vectorEffect="non-scaling-stroke"
                  fontFamily="var(--font-display), 'Playfair Display', Georgia, serif"
                  fontSize="265"
                  fontWeight="400"
                  className="[transform-box:fill-box] origin-center"
                  style={{
                    opacity: revealed ? undefined : 0,
                  }}
                >
                  {ch}
                </text>
              </g>
            ))}
          </svg>

          {/* Mobile SVG */}
          <div className="md:hidden absolute inset-x-0 top-[53dvh] flex justify-center px-2">
            <svg
              viewBox={`0 0 ${MOB_SVG_WIDTH} ${MOB_SVG_HEIGHT}`}
              className="aspect-[45/11] w-[94vw] overflow-visible drop-shadow-[0_1px_6px_rgba(11,11,11,0.65)]"
            >
              {PRIYANKA_LETTERS.map(({ ch, mobX }, idx) => (
                <text
                  key={`${ch}-${idx}`}
                  ref={(el) => {
                    mobLetterRefs.current[idx] = el;
                  }}
                  x={mobX}
                  y="156"
                  textAnchor="middle"
                  fill="none"
                  stroke="#F4F0EA"
                  strokeOpacity="0.90"
                  strokeWidth="1.0"
                  vectorEffect="non-scaling-stroke"
                  fontFamily="var(--font-display), 'Playfair Display', Georgia, serif"
                  fontSize="132"
                  fontWeight="400"
                  className="[transform-box:fill-box] origin-center"
                  style={{
                    opacity: revealed ? undefined : 0,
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
