"use client";

import gsap from "gsap";
import { useCallback, useEffect, useRef, useState } from "react";

export interface HeroStillSpec {
  id: string;
  styleLabel: string;
  src: string;
  alt: string;
  desktopObjectPos: string;
  mobileObjectPos: string;
  /** CSS transform-origin percentages keeping face & makeup centered during scroll zoom. */
  desktopZoomOrigin: string;
  mobileZoomOrigin: string;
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
    desktopZoomOrigin: "24% 28%",
    mobileZoomOrigin: "45% 27%",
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
    desktopZoomOrigin: "27% 25%",
    mobileZoomOrigin: "46% 26%",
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
    desktopZoomOrigin: "29% 25%",
    mobileZoomOrigin: "48% 26%",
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
    desktopZoomOrigin: "26% 25%",
    mobileZoomOrigin: "45% 26%",
    desktopMaskStartPct: 70,
    desktopMaskEndPct: 97,
  },
];

export interface HeroOpeningLayerProps {
  /** True once ivory loader panels begin parting horizontally. */
  revealed: boolean;
  /** Advances cleanly to Chapter 01 when the hero scroll chevron is clicked. */
  onAdvanceSection?: () => void;
  /** Registers imperative scroll-progress callback (0..1 across hero intro travel) for 60/120fps rAF updates without React re-renders. */
  registerHeroUpdater?: (fn: (progress: number) => void) => () => void;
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
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export function HeroOpeningLayer({
  revealed,
  onAdvanceSection,
  registerHeroUpdater,
}: HeroOpeningLayerProps) {
  const rootRef = useRef<HTMLElement | null>(null);

  // Outer transition progress stage driver (strictly decoupled from pointer & GSAP entrance transforms)
  const blackStageBackdropRef = useRef<HTMLDivElement | null>(null);
  const portraitScrollRef = useRef<HTMLDivElement | null>(null);
  const heroTitleScrollRef = useRef<HTMLDivElement | null>(null);
  const metaDesktopScrollRef = useRef<HTMLDivElement | null>(null);
  const metaMobileScrollRef = useRef<HTMLDivElement | null>(null);
  const leftLabelScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollCueScrollRef = useRef<HTMLButtonElement | null>(null);
  const quoteWrapRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressRef = useRef(0);
  const activeStillRef = useRef<HeroStillSpec>(HERO_STILLS[0]);

  // Pointer-parallax & hover interaction wrappers (desktop fine-pointer only)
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
  const inViewportRef = useRef(true);
  const needsRemeasureRef = useRef(false);
  const measureDesktopLettersRef = useRef<() => void>(() => {});
  const scheduleMotionRef = useRef<() => void>(() => {});
  const rafIdRef = useRef<number | null>(null);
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
  const [inViewport, setInViewport] = useState(true);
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

    if (prefersReduced || document.hidden) {
      entranceSettledRef.current = true;
      queueMicrotask(() => setEntranceSettled(true));
      return;
    }

    let tl: gsap.core.Timeline;
    try {
      tl = gsap.timeline({
        onComplete: () => {
          entranceSettledRef.current = true;
          setEntranceSettled(true);
          if (pointerCoordsRef.current.active) {
            scheduleMotionRef.current();
          }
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
    if (!entranceSettled || !inViewport) return;
    const nextIdx = (activeIndex + 1) % HERO_STILLS.length;
    const img = new Image();
    img.decoding = "async";
    img.src = HERO_STILLS[nextIdx].src;
  }, [entranceSettled, inViewport, activeIndex]);

  // Sequential portrait rotation (~4.6s per look), pausing when offscreen or tab hidden
  useEffect(() => {
    if (!entranceSettled || !inViewport) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let swapClearTimer: number | null = null;
    let enterRafId: number | null = null;

    const advance = () => {
      if (document.hidden || !inViewportRef.current || scrollProgressRef.current > 0.02) {
        return;
      }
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
  }, [entranceSettled, inViewport]);

  // Cache resting desktop PRIYANKA letter geometry (updated ONLY on mount/resize/settle, never per pointermove)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const measureDesktopLetters = () => {
      const svg = desktopSvgRef.current;
      if (!svg || window.innerWidth < 768) {
        letterGeometryRef.current = null;
        needsRemeasureRef.current = false;
        return;
      }
      if (scrollProgressRef.current > 0.002) {
        needsRemeasureRef.current = true;
        return;
      }
      const svgRect = svg.getBoundingClientRect();
      if (svgRect.width <= 0 || svgRect.height <= 0) return;

      // Express SVG bounds in resting hero section space so offscreen scroll resizes never poison hover bounds
      const rootRect = rootRef.current?.getBoundingClientRect();
      const svgLeft = rootRect ? svgRect.left - rootRect.left : svgRect.left;
      const svgTop = rootRect ? svgRect.top - rootRect.top : svgRect.top;

      const scaleX = svgRect.width / DESK_SVG_WIDTH;
      const scaleY = svgRect.height / DESK_SVG_HEIGHT;

      const centers = PRIYANKA_LETTERS.map((spec, idx) => {
        const textEl = deskLetterRefs.current[idx];
        if (!textEl) {
          const cx = svgLeft + spec.deskX * scaleX;
          const cy = svgTop + DESK_SVG_HEIGHT * 0.5 * scaleY;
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
        const left = svgLeft + bbox.x * scaleX;
        const right = left + bbox.width * scaleX;
        const top = svgTop + bbox.y * scaleY;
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
        haloRadius: Math.max(200, svgRect.width * 0.19),
        wordBounds,
        centers,
      };
      needsRemeasureRef.current = false;
    };

    measureDesktopLettersRef.current = measureDesktopLetters;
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

  // Self-contained on-demand rAF loop for desktop pointer parallax & PRIYANKA silk hover fill (sleeps when idle)
  const runMotionLoopRef = useRef<() => void>(() => {});
  const stepPointerMotion = useCallback((now: number) => {
    const dt =
      lastTickAtRef.current > 0
        ? Math.min(50, Math.max(1, now - lastTickAtRef.current))
        : 16.67;
    lastTickAtRef.current = now;
    const alpha = 1 - Math.pow(0.86, dt / (1000 / 60));

    const allowPointer =
      finePointerRef.current &&
      entranceSettledRef.current &&
      inViewportRef.current &&
      scrollProgressRef.current <= 0.02 &&
      !document.hidden;

    let needsMoreFrames = false;

    if (portraitParallaxRef.current) {
      const tx =
        allowPointer && pointerCoordsRef.current.active
          ? pointerTargetRef.current.nx
          : 0;
      const ty =
        allowPointer && pointerCoordsRef.current.active
          ? pointerTargetRef.current.ny
          : 0;
      const cur = pointerCurrentRef.current;
      cur.nx += (tx - cur.nx) * alpha;
      cur.ny += (ty - cur.ny) * alpha;

      if (Math.abs(cur.nx - tx) > 0.0015 || Math.abs(cur.ny - ty) > 0.0015) {
        needsMoreFrames = true;
      }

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
      if (wave.progress < 1) {
        wave.progress = Math.min(1, wave.progress + dt / 1550);
        needsMoreFrames = true;
      }
    } else {
      wave.hovered = false;
      if (wave.progress > 0) {
        wave.progress = Math.max(0, wave.progress - dt / 820);
        needsMoreFrames = true;
      }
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
        if (nextFill > 0 && nextFill < 1) {
          needsMoreFrames = true;
        } else if (!isWordHovered && nextFill > 0) {
          needsMoreFrames = true;
        }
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
            const o1 = Math.max(0, Math.min(1, lead - 0.3));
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
      } else if (Math.abs(targetFill - prevFill) > 0.001) {
        needsMoreFrames = true;
      }

      const st = letterStates[i];
      st.x += (targetX - st.x) * alpha;
      st.y += (targetY - st.y) * alpha;
      st.scale += (targetScale - st.scale) * alpha;
      st.rot += (targetRot - st.rot) * alpha;

      if (
        Math.abs(st.x - targetX) > 0.02 ||
        Math.abs(st.y - targetY) > 0.02 ||
        Math.abs(st.scale - targetScale) > 0.0002 ||
        Math.abs(st.rot - targetRot) > 0.005
      ) {
        needsMoreFrames = true;
      }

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

    if (needsMoreFrames) {
      rafIdRef.current = window.requestAnimationFrame(runMotionLoopRef.current);
    } else {
      rafIdRef.current = null;
      lastTickAtRef.current = 0;
    }
  }, []);

  useEffect(() => {
    runMotionLoopRef.current = () => {
      stepPointerMotion(performance.now());
    };
  }, [stepPointerMotion]);

  const scheduleMotionLoop = useCallback(() => {
    if (rafIdRef.current === null && typeof window !== "undefined") {
      rafIdRef.current = window.requestAnimationFrame(runMotionLoopRef.current);
    }
  }, []);

  useEffect(() => {
    scheduleMotionRef.current = scheduleMotionLoop;
  }, [scheduleMotionLoop]);

  // Pause portrait rotation and pointer effects cleanly when hero leaves the viewport
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries[0]?.isIntersecting ?? true;
        inViewportRef.current = visible;
        setInViewport(visible);
        if (!visible) {
          pointerCoordsRef.current.active = false;
          pointerTargetRef.current.nx = 0;
          pointerTargetRef.current.ny = 0;
          scheduleMotionLoop();
        }
      },
      { threshold: 0.05 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scheduleMotionLoop]);

  // Restrained desktop fine-pointer tracking (disabled on touch devices & reduced motion)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const fineMq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncFinePointer = () => {
      finePointerRef.current = fineMq.matches && !reducedMq.matches;
    };
    syncFinePointer();

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !finePointerRef.current) return;
      pointerCoordsRef.current.x = e.clientX;
      pointerCoordsRef.current.y = e.clientY;
      pointerCoordsRef.current.active = true;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      pointerTargetRef.current.nx = Math.max(-1, Math.min(1, nx));
      pointerTargetRef.current.ny = Math.max(-1, Math.min(1, ny));
      if (
        entranceSettledRef.current &&
        inViewportRef.current &&
        scrollProgressRef.current <= 0.02
      ) {
        scheduleMotionLoop();
      }
    };

    const onPointerLeave = () => {
      pointerCoordsRef.current.active = false;
      pointerTargetRef.current.nx = 0;
      pointerTargetRef.current.ny = 0;
      scheduleMotionLoop();
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (entranceTlRef.current && !entranceSettledRef.current) {
          entranceTlRef.current.progress(1);
        }
        if (rafIdRef.current !== null) {
          window.cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        lastTickAtRef.current = 0;
        pointerCoordsRef.current.active = false;
        wordWaveRef.current.hovered = false;
        return;
      }

      syncFinePointer();
      lastTickAtRef.current = 0;
      if (rootRef.current) {
        const rect = rootRef.current.getBoundingClientRect();
        const visible = rect.bottom > 40 && rect.top < window.innerHeight - 40;
        inViewportRef.current = visible;
        setInViewport(visible);
      }
      if (scrollProgressRef.current <= 0.002) {
        measureDesktopLettersRef.current();
      }
      const hasResidualState =
        wordWaveRef.current.progress > 0 ||
        letterFillProgressRef.current.some((v) => v > 0) ||
        Boolean(portraitParallaxRef.current?.style.transform) ||
        deskLetterProxyRefs.current.some((el) => Boolean(el?.style.transform));
      if (hasResidualState) {
        scheduleMotionLoop();
      }
    };

    fineMq.addEventListener("change", syncFinePointer);
    reducedMq.addEventListener("change", syncFinePointer);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      fineMq.removeEventListener("change", syncFinePointer);
      reducedMq.removeEventListener("change", syncFinePointer);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [scheduleMotionLoop]);

  const handleScrollDown = () => {
    if (onAdvanceSection) {
      onAdvanceSection();
      return;
    }
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: window.innerHeight,
      behavior: prefersReduced ? "auto" : "smooth",
    });
  };

  useEffect(() => {
    activeStillRef.current = HERO_STILLS[activeIndex];
  }, [activeIndex]);

  // 4-stage cinema transition choreography driven smoothly from master timeline progress (0 -> 1)
  useEffect(() => {
    if (!registerHeroUpdater) return;

    const applyTransitionProgress = (rawP: number) => {
      const p = clamp01(rawP);
      const prevP = scrollProgressRef.current;
      scrollProgressRef.current = p;

      // Release desktop pointer hover/parallax cleanly during transition, re-enable once returned to rest
      if (p > 0.002 && prevP <= 0.002) {
        pointerCoordsRef.current.active = false;
        pointerTargetRef.current.nx = 0;
        pointerTargetRef.current.ny = 0;
        scheduleMotionLoop();
      } else if (p <= 0.002 && prevP > 0.002) {
        if (window.scrollY <= 10) {
          inViewportRef.current = true;
          setInViewport(true);
        }
        if (needsRemeasureRef.current) {
          measureDesktopLettersRef.current();
        }
        scheduleMotionLoop();
      }

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const isDesktop =
        typeof window !== "undefined" && window.innerWidth >= 768;
      const still = activeStillRef.current;

      // Stage 1 -> Stage 2 -> Stage 3 -> Stage 4 fixed deep-black interstitial veil + centered quote
      if (blackStageBackdropRef.current) {
        if (p <= 0.002 || p >= 0.998) {
          blackStageBackdropRef.current.style.opacity = "0";
          blackStageBackdropRef.current.style.visibility = "hidden";
        } else {
          const blackIn = smooth(range(p, 0.2, 0.47));
          const blackOut = smooth(range(p, 0.78, 0.995));
          const veilOpacity = blackIn * (1 - blackOut);
          blackStageBackdropRef.current.style.visibility =
            veilOpacity <= 0.002 ? "hidden" : "visible";
          blackStageBackdropRef.current.style.opacity = String(veilOpacity);
        }
      }

      // Stage 1: Progressive focal zoom into active hero portrait while darkening smoothly toward black
      if (portraitScrollRef.current) {
        portraitScrollRef.current.style.transformOrigin = isDesktop
          ? still.desktopZoomOrigin
          : still.mobileZoomOrigin;

        if (p <= 0.002) {
          portraitScrollRef.current.style.opacity = "";
          portraitScrollRef.current.style.transform = "";
        } else {
          const zoomT = smooth(range(p, 0.0, 0.48));
          const fadeT = smooth(range(p, 0.24, 0.47));
          const scale = prefersReduced
            ? 1
            : 1 + zoomT * (isDesktop ? 0.38 : 0.26);
          const shiftX = prefersReduced ? 0 : isDesktop ? zoomT * 4.8 : 0;
          portraitScrollRef.current.style.opacity = String(1 - fadeT);
          portraitScrollRef.current.style.transform = `translate3d(${shiftX.toFixed(2)}vw, 0, 0) scale(${scale.toFixed(4)})`;
        }
      }

      // Stage 1: Giant outlined PRIYANKA lettering expands gently outward and dissolves
      if (heroTitleScrollRef.current) {
        if (p <= 0.002) {
          heroTitleScrollRef.current.style.opacity = "";
          heroTitleScrollRef.current.style.transform = "";
        } else {
          const expandT = smooth(range(p, 0.03, 0.42));
          const fadeT = smooth(range(p, 0.09, 0.38));
          const scale = prefersReduced ? 1 : 1 + expandT * 0.42;
          heroTitleScrollRef.current.style.opacity = String(1 - fadeT);
          heroTitleScrollRef.current.style.transform = `translate3d(0, 0, 0) scale(${scale.toFixed(4)})`;
        }
      }

      // Stage 1: Signature, Jharkhand, vertical label & scroll chevron clear briskly
      if (p <= 0.002) {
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
        const metaFade = smooth(range(p, 0.0, 0.22));
        const metaOpacity = String(1 - metaFade);
        const metaTransform = prefersReduced
          ? ""
          : `translate3d(0, ${(metaFade * 16).toFixed(2)}px, 0)`;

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
            p < 0.08 ? "auto" : "none";
        }
      }

      // Stage 2 & Stage 3: Minimal centered serif quote "Beauty is in the details." -> soft rise & hold, graceful departure
      if (quoteWrapRef.current) {
        const qIn = smooth(range(p, 0.47, 0.6));
        const qOut = smooth(range(p, 0.67, 0.785));
        const qOpacity = qIn * (1 - qOut);
        if (qOpacity <= 0.002) {
          quoteWrapRef.current.style.opacity = "0";
          quoteWrapRef.current.style.visibility = "hidden";
          quoteWrapRef.current.style.transform = "";
        } else {
          const yPx = prefersReduced ? 0 : (1 - qIn) * 20 - qOut * 14;
          quoteWrapRef.current.style.visibility = "visible";
          quoteWrapRef.current.style.opacity = String(qOpacity);
          quoteWrapRef.current.style.transform = `translate3d(0, ${yPx.toFixed(2)}px, 0)`;
        }
      }
    };

    return registerHeroUpdater(applyTransitionProgress);
  }, [registerHeroUpdater, scheduleMotionLoop]);

  const currentStill = HERO_STILLS[activeIndex];
  const outgoingStill = prevIndex !== null ? HERO_STILLS[prevIndex] : null;
  const visibleLayers = outgoingStill
    ? [
        { still: outgoingStill, role: "outgoing" as const },
        { still: currentStill, role: "incoming" as const },
      ]
    : [{ still: currentStill, role: "active" as const }];

  return (
    <section
      id="hero"
      ref={rootRef}
      data-chapter-section="0"
      aria-label="Priyanka Makeover Hero"
      className="relative h-[100svh] w-full snap-start snap-always overflow-hidden bg-[#0B0B0B] select-none md:h-dvh"
    >
      <div className="relative h-full w-full overflow-hidden">

        {/* Portrait Layer (Scroll outer -> Pointer parallax mid -> GSAP entrance inner) */}
        <div
          ref={portraitScrollRef}
          className="pointer-events-none absolute inset-0 will-change-[opacity,transform]"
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
          className="pointer-events-none hidden md:flex absolute left-5 top-1/2 -translate-y-1/2 items-center will-change-[opacity]"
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
          className="pointer-events-none absolute inset-0 flex items-center justify-center will-change-[opacity,transform]"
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
          className="pointer-events-none hidden md:flex flex-col items-center absolute right-[11vw] bottom-[15dvh] text-center will-change-[opacity,transform]"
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
          className="pointer-events-none md:hidden inset-x-0 bottom-[max(8.5dvh,env(safe-area-inset-bottom)+52px)] absolute flex flex-col items-center text-center will-change-[opacity,transform]"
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
          aria-label="Scroll down"
          onClick={handleScrollDown}
          className="pointer-events-auto absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 p-2 text-[#F4F0EA]/80 hover:text-[#B69A70] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#B69A70] md:bottom-6 will-change-[opacity,transform]"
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

        {/* Stage 2-4 Full-Viewport Deep-Black Curtain + Centered Quote (fixed over page only during active hero <-> chapter-look transition) */}
        <div
          ref={blackStageBackdropRef}
          aria-hidden="true"
          style={{ opacity: 0, visibility: "hidden" }}
          className="pointer-events-none fixed inset-0 z-[25] flex items-center justify-center bg-[#000000] px-6 will-change-[opacity]"
        >
          <div
            ref={quoteWrapRef}
            style={{ opacity: 0, visibility: "hidden" }}
            className="will-change-[opacity,transform]"
          >
            <blockquote className="mx-auto max-w-3xl text-center">
              <p className="font-display text-[clamp(1.75rem,3.9vw,3.75rem)] font-normal leading-[1.22] tracking-[0.015em] text-[#F4F0EA]">
                Beauty is in the{" "}
                <span className="italic text-[#F4F0EA]">details.</span>
              </p>
            </blockquote>
          </div>
        </div>
      </div>
    </section>
  );
}
