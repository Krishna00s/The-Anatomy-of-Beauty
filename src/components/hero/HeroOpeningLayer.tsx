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
  const desktopSvgRef = useRef<SVGSVGElement | null>(null);
  const deskNProxyRef = useRef<SVGGElement | null>(null);
  const deskEProxyRef = useRef<SVGGElement | null>(null);
  const deskHProxyRef = useRef<SVGGElement | null>(null);
  const deskAProxyRef = useRef<SVGGElement | null>(null);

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
  const entranceSettledRef = useRef(false);
  const scrollLockRef = useRef(false);
  const introProgressRef = useRef(0);
  const lastTickAtRef = useRef(0);
  const pointerTargetRef = useRef({ nx: 0, ny: 0 });
  const pointerCurrentRef = useRef({ nx: 0, ny: 0 });
  const pointerCoordsRef = useRef({ x: 0, y: 0, active: false });
  const letterGeometryRef = useRef<{
    scaleX: number;
    scaleY: number;
    haloRadius: number;
    centers: { cx: number; cy: number }[];
  } | null>(null);
  const letterStatesRef = useRef(
    Array.from({ length: 4 }, () => ({ x: 0, y: 0, scale: 1, rot: 0 }))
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

      // Kinetic NEHA outline assembly (~1.5x extended): per-letter staggered trajectories
      if (isDesktop) {
        const letters = [
          { el: deskNRef.current, x: -34, y: 24, scale: 1.07, at: 0.15 },
          { el: deskERef.current, x: -8, y: -26, scale: 1.06, at: 0.24 },
          { el: deskHRef.current, x: 10, y: 24, scale: 1.06, at: 0.33 },
          { el: deskARef.current, x: 34, y: -24, scale: 1.07, at: 0.42 },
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
              duration: 1.23,
              ease: "power3.out",
            },
            at
          );
        }
      } else {
        const mobLetters = [
          { el: mobNRef.current, x: -16, y: 12, scale: 1.05, at: 0.15 },
          { el: mobERef.current, x: -4, y: -14, scale: 1.04, at: 0.24 },
          { el: mobHRef.current, x: 5, y: 12, scale: 1.04, at: 0.33 },
          { el: mobARef.current, x: 16, y: -12, scale: 1.05, at: 0.42 },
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
              duration: 1.17,
              ease: "power3.out",
            },
            at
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

  // Cache resting desktop NEHA letter geometry (updated ONLY on mount/resize/settle, never per pointermove)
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

      const scaleX = baseWidth / 1600;
      const scaleY = baseHeight / 500;
      const textRefs = [
        deskNRef.current,
        deskERef.current,
        deskHRef.current,
        deskARef.current,
      ];
      const fallbackX = [185, 605, 1015, 1415];

      const centers = textRefs.map((textEl, idx) => {
        if (!textEl) {
          return {
            cx: baseLeft + fallbackX[idx] * scaleX,
            cy: baseTop + 250 * scaleY,
          };
        }
        const bbox = textEl.getBBox();
        return {
          cx: baseLeft + (bbox.x + bbox.width * 0.5) * scaleX,
          cy: baseTop + (bbox.y + bbox.height * 0.5) * scaleY,
        };
      });

      letterGeometryRef.current = {
        scaleX,
        scaleY,
        haloRadius: Math.max(240, baseWidth * 0.28),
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

      const proxies = [
        deskNProxyRef.current,
        deskEProxyRef.current,
        deskHProxyRef.current,
        deskAProxyRef.current,
      ];
      const geom = letterGeometryRef.current;
      const ptr = pointerCoordsRef.current;
      const letterStates = letterStatesRef.current;

      for (let i = 0; i < 4; i += 1) {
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

      {/* Kinetic Outlined NEHA Typography (Scroll outer -> Independent per-letter cursor <g> -> GSAP entrance <text>) */}
      <div
        ref={nehaScrollRef}
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center will-change-[opacity,transform]"
      >
        <div className="flex h-full w-full items-center justify-center">
          {/* Desktop SVG */}
          <svg
            ref={desktopSvgRef}
            viewBox="0 0 1600 500"
            className="hidden md:block aspect-[16/5] w-[93vw] max-w-[1800px] overflow-visible drop-shadow-[0_1px_8px_rgba(11,11,11,0.5)]"
          >
            {(
              [
                { proxyRef: deskNProxyRef, ref: deskNRef, ch: "N", x: 185 },
                { proxyRef: deskEProxyRef, ref: deskERef, ch: "E", x: 605 },
                { proxyRef: deskHProxyRef, ref: deskHRef, ch: "H", x: 1015 },
                { proxyRef: deskAProxyRef, ref: deskARef, ch: "A", x: 1415 },
              ] as const
            ).map(({ proxyRef, ref, ch, x }) => (
              <g
                key={ch}
                ref={proxyRef}
                className="[transform-box:fill-box] origin-center"
              >
                <text
                  ref={ref}
                  x={x}
                  y="395"
                  textAnchor="middle"
                  fill="none"
                  stroke="#F4F0EA"
                  strokeOpacity="0.92"
                  strokeWidth="1.15"
                  vectorEffect="non-scaling-stroke"
                  fontFamily="var(--font-display), 'Playfair Display', Georgia, serif"
                  fontSize="430"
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
          <div className="md:hidden absolute inset-x-0 top-[53dvh] flex justify-center px-3">
            <svg
              viewBox="0 0 800 260"
              className="aspect-[40/13] w-[94vw] overflow-visible drop-shadow-[0_1px_6px_rgba(11,11,11,0.65)]"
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
                  fontFamily="var(--font-display), 'Playfair Display', Georgia, serif"
                  fontSize="225"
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
