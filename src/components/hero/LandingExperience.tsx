"use client";

import gsap from "gsap";
import { Observer } from "gsap/Observer";
import { useCallback, useEffect, useRef, useState } from "react";
import { EditorialApproachSection } from "@/components/editorial/EditorialApproachSection";
import { EditorialChaptersSection } from "@/components/editorial/EditorialChaptersSection";
import { EditorialClosingSection } from "@/components/editorial/EditorialClosingSection";
import { BrandLoader } from "@/components/hero/BrandLoader";
import {
  BrandNav,
  type BrandDrawerMode,
} from "@/components/hero/BrandNav";
import {
  HERO_STILLS,
  HeroOpeningLayer,
} from "@/components/hero/HeroOpeningLayer";

const LOADER_SAFETY_FALLBACK_MS = 2600;
const SECTION_LABELS = [
  "Opening",
  "Eyes & Complexion",
  "Editorial Craft",
  "Enquire",
] as const;
const TOTAL_SECTIONS = SECTION_LABELS.length;
const TRANSITION_DURATION_S = 1.05;
const WHEEL_GESTURE_IDLE_MS = 160;
const HERO_TRANSITION_FORWARD_S = 3.6;
const HERO_TRANSITION_REVERSE_S = 2.65;
const PANELS_EXIT_FORWARD_S = 1.62;
const PANELS_EXIT_REVERSE_S = 1.42;

export function LandingExperience() {
  const mainRef = useRef<HTMLElement | null>(null);
  const activeIndexRef = useRef(0);
  const isTransitioningRef = useRef(false);
  const gestureLockedRef = useRef(false);
  const wheelUnlockTimerRef = useRef<number | null>(null);
  const scrollTweenRef = useRef<gsap.core.Tween | null>(null);
  const cinemaTweenRef = useRef<gsap.core.Tween | null>(null);
  const drawerModeRef = useRef<BrandDrawerMode>("closed");
  const heroRevealedRef = useRef(false);
  const heroUpdaterRef = useRef<((progress: number) => void) | null>(null);
  const panelsUpdaterRef = useRef<((progress: number) => void) | null>(null);
  const scrollTrackRef = useRef<HTMLDivElement | null>(null);
  const scrollThumbRef = useRef<HTMLDivElement | null>(null);

  const [heroPortraitReady, setHeroPortraitReady] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [safetyReady, setSafetyReady] = useState(false);
  const [heroRevealed, setHeroRevealed] = useState(false);
  const [loaderDone, setLoaderDone] = useState(false);
  const [drawerMode, setDrawerMode] = useState<BrandDrawerMode>("closed");
  const [activeSection, setActiveSection] = useState(0);

  useEffect(() => {
    drawerModeRef.current = drawerMode;
  }, [drawerMode]);

  useEffect(() => {
    heroRevealedRef.current = heroRevealed;
  }, [heroRevealed]);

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

  // Warm-decode the 3 panel portraits quietly after Hero reveals so Panel 1-3 slides never stall on image decoding
  useEffect(() => {
    if (!heroRevealed || typeof window === "undefined") return;
    let active = true;
    const warmImgs = HERO_STILLS.slice(1).map((still) => {
      const img = new Image();
      img.decoding = "async";
      img.src = still.src;
      if (typeof img.decode === "function") {
        void img.decode().catch(() => {});
      }
      return img;
    });
    return () => {
      active = false;
      if (!active) warmImgs.length = 0;
    };
  }, [heroRevealed]);

  const getSectionElements = useCallback((): HTMLElement[] => {
    const main = mainRef.current;
    if (!main) return [];
    return Array.from(
      main.querySelectorAll<HTMLElement>("[data-chapter-section]")
    ).sort(
      (a, b) =>
        Number(a.dataset.chapterSection ?? 0) -
        Number(b.dataset.chapterSection ?? 0)
    );
  }, []);

  const playHeroLookTransition = useCallback(
    (direction: "forward" | "reverse") => {
      const sections = getSectionElements();
      const chapterLookEl = sections[1];
      if (!chapterLookEl) return;

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      scrollTweenRef.current?.kill();
      scrollTweenRef.current = null;
      cinemaTweenRef.current?.kill();
      cinemaTweenRef.current = null;
      isTransitioningRef.current = true;
      gestureLockedRef.current = true;

      const targetIndex = direction === "forward" ? 1 : 0;

      if (prefersReduced) {
        const destY = direction === "forward" ? chapterLookEl.offsetTop : 0;
        heroUpdaterRef.current?.(direction === "forward" ? 1 : 0);
        window.scrollTo({ top: destY, behavior: "auto" });
        activeIndexRef.current = targetIndex;
        setActiveSection(targetIndex);
        isTransitioningRef.current = false;
        if (wheelUnlockTimerRef.current === null) {
          gestureLockedRef.current = false;
        }
        return;
      }

      panelsUpdaterRef.current?.(0);

      const updateScrollbarThumb = (frac: number) => {
        const track = scrollTrackRef.current;
        const thumb = scrollThumbRef.current;
        if (!track || !thumb) return;
        const clamped = Math.max(0, Math.min(1, frac));
        const travel = Math.max(0, track.clientHeight - thumb.clientHeight);
        thumb.style.transform = `translate3d(0, ${(clamped * travel).toFixed(2)}px, 0)`;
      };

      const startP = direction === "forward" ? 0 : 1;
      const endP = direction === "forward" ? 1 : 0;
      const proxy = { p: startP };
      const firstChapterFrac = 1 / Math.max(1, TOTAL_SECTIONS - 1);
      let committed = false;

      const commitUnderlyingChapter = () => {
        if (committed) return;
        committed = true;
        const destY = direction === "forward" ? chapterLookEl.offsetTop : 0;
        window.scrollTo(0, destY);
        activeIndexRef.current = targetIndex;
        setActiveSection(targetIndex);
      };

      cinemaTweenRef.current = gsap.to(proxy, {
        p: endP,
        duration:
          direction === "forward"
            ? HERO_TRANSITION_FORWARD_S
            : HERO_TRANSITION_REVERSE_S,
        ease: "none",
        onUpdate: () => {
          heroUpdaterRef.current?.(proxy.p);
          updateScrollbarThumb(proxy.p * firstChapterFrac);
          if (direction === "forward" && proxy.p >= 0.76) {
            commitUnderlyingChapter();
          } else if (direction === "reverse" && proxy.p <= 0.76) {
            commitUnderlyingChapter();
          }
        },
        onComplete: () => {
          commitUnderlyingChapter();
          heroUpdaterRef.current?.(endP);
          updateScrollbarThumb(endP * firstChapterFrac);
          cinemaTweenRef.current = null;
          isTransitioningRef.current = false;
          if (wheelUnlockTimerRef.current === null) {
            gestureLockedRef.current = false;
          }
        },
      });
    },
    [getSectionElements]
  );

  const playPanelsEditorialTransition = useCallback(
    (direction: "forward" | "reverse") => {
      const sections = getSectionElements();
      const chapterLookEl = sections[1];
      const editorialEl = sections[2];
      if (!chapterLookEl || !editorialEl) return;

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      scrollTweenRef.current?.kill();
      scrollTweenRef.current = null;
      cinemaTweenRef.current?.kill();
      cinemaTweenRef.current = null;
      isTransitioningRef.current = true;
      gestureLockedRef.current = true;

      const targetIndex = direction === "forward" ? 2 : 1;

      if (prefersReduced) {
        const destY =
          direction === "forward" ? editorialEl.offsetTop : chapterLookEl.offsetTop;
        panelsUpdaterRef.current?.(0);
        window.scrollTo({ top: destY, behavior: "auto" });
        activeIndexRef.current = targetIndex;
        setActiveSection(targetIndex);
        isTransitioningRef.current = false;
        if (wheelUnlockTimerRef.current === null) {
          gestureLockedRef.current = false;
        }
        return;
      }

      const updateScrollbarThumb = (frac: number) => {
        const track = scrollTrackRef.current;
        const thumb = scrollThumbRef.current;
        if (!track || !thumb) return;
        const clamped = Math.max(0, Math.min(1, frac));
        const travel = Math.max(0, track.clientHeight - thumb.clientHeight);
        thumb.style.transform = `translate3d(0, ${(clamped * travel).toFixed(2)}px, 0)`;
      };

      const startE = direction === "forward" ? 0 : 1;
      const endE = direction === "forward" ? 1 : 0;
      const proxy = { e: startE };
      const firstFrac = 1 / Math.max(1, TOTAL_SECTIONS - 1);
      const secondFrac = 2 / Math.max(1, TOTAL_SECTIONS - 1);
      let committed = false;

      if (direction === "reverse") {
        // Tuck all 3 panels above viewport cleanly on the matching #0E0C0A canvas before gliding them back down
        panelsUpdaterRef.current?.(1);
        window.scrollTo(0, chapterLookEl.offsetTop);
        activeIndexRef.current = 1;
        setActiveSection(1);
        committed = true;
      }

      const commitEditorial = () => {
        if (committed) return;
        committed = true;
        window.scrollTo(0, editorialEl.offsetTop);
        activeIndexRef.current = 2;
        setActiveSection(2);
      };

      cinemaTweenRef.current = gsap.to(proxy, {
        e: endE,
        duration:
          direction === "forward"
            ? PANELS_EXIT_FORWARD_S
            : PANELS_EXIT_REVERSE_S,
        ease: "none",
        onUpdate: () => {
          panelsUpdaterRef.current?.(proxy.e);
          updateScrollbarThumb(
            firstFrac + proxy.e * (secondFrac - firstFrac)
          );
          if (direction === "forward" && proxy.e >= 0.96) {
            commitEditorial();
          }
        },
        onComplete: () => {
          if (direction === "forward") {
            commitEditorial();
            panelsUpdaterRef.current?.(1);
            updateScrollbarThumb(secondFrac);
          } else {
            panelsUpdaterRef.current?.(0);
            updateScrollbarThumb(firstFrac);
          }
          cinemaTweenRef.current = null;
          isTransitioningRef.current = false;
          if (wheelUnlockTimerRef.current === null) {
            gestureLockedRef.current = false;
          }
        },
      });
    },
    [getSectionElements]
  );

  const goToSection = useCallback(
    (requestedIndex: number) => {
      const sections = getSectionElements();
      if (sections.length === 0) return;

      const clamped = Math.max(0, Math.min(sections.length - 1, requestedIndex));
      const curIdx = activeIndexRef.current;

      if (curIdx === 0 && clamped === 1) {
        playHeroLookTransition("forward");
        return;
      }
      if (curIdx === 1 && clamped === 0) {
        playHeroLookTransition("reverse");
        return;
      }
      if (curIdx === 1 && clamped === 2) {
        playPanelsEditorialTransition("forward");
        return;
      }
      if (curIdx === 2 && clamped === 1) {
        playPanelsEditorialTransition("reverse");
        return;
      }

      const targetEl = sections[clamped];
      if (!targetEl) return;

      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const isDesktopControlled =
        typeof window !== "undefined" &&
        window.innerWidth >= 768 &&
        !prefersReduced;

      cinemaTweenRef.current?.kill();
      cinemaTweenRef.current = null;
      heroUpdaterRef.current?.(0);
      panelsUpdaterRef.current?.(0);

      activeIndexRef.current = clamped;
      setActiveSection(clamped);

      if (!isDesktopControlled) {
        targetEl.scrollIntoView({
          behavior: prefersReduced ? "auto" : "smooth",
          block: "start",
        });
        return;
      }

      scrollTweenRef.current?.kill();
      isTransitioningRef.current = true;

      const targetY = targetEl.offsetTop;
      const proxy = { y: window.scrollY };

      scrollTweenRef.current = gsap.to(proxy, {
        y: targetY,
        duration: TRANSITION_DURATION_S,
        ease: "power3.inOut",
        onUpdate: () => {
          window.scrollTo(0, proxy.y);
        },
        onComplete: () => {
          window.scrollTo(0, targetEl.offsetTop);
          isTransitioningRef.current = false;
          scrollTweenRef.current = null;
          if (wheelUnlockTimerRef.current === null) {
            gestureLockedRef.current = false;
          }
        },
      });
    },
    [
      getSectionElements,
      playHeroLookTransition,
      playPanelsEditorialTransition,
    ]
  );

  const registerHeroUpdater = useCallback(
    (fn: (progress: number) => void) => {
      heroUpdaterRef.current = fn;
      fn(0);
      return () => {
        if (heroUpdaterRef.current === fn) {
          heroUpdaterRef.current = null;
        }
      };
    },
    []
  );

  const registerPanelsUpdater = useCallback(
    (fn: (progress: number) => void) => {
      panelsUpdaterRef.current = fn;
      return () => {
        if (panelsUpdaterRef.current === fn) {
          panelsUpdaterRef.current = null;
        }
      };
    },
    []
  );

  // Unified single scroll controller across Desktop (GSAP Observer + keyboard) & Mobile Hero boundary swipes
  useEffect(() => {
    if (typeof window === "undefined") return;

    gsap.registerPlugin(Observer);

    const scheduleWheelUnlock = () => {
      if (wheelUnlockTimerRef.current !== null) {
        window.clearTimeout(wheelUnlockTimerRef.current);
      }
      wheelUnlockTimerRef.current = window.setTimeout(() => {
        wheelUnlockTimerRef.current = null;
        if (!isTransitioningRef.current) {
          gestureLockedRef.current = false;
        }
      }, WHEEL_GESTURE_IDLE_MS);
    };

    const mm = gsap.matchMedia();
    let activeObserver: Observer | null = null;

    mm.add(
      "(min-width: 768px) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
      () => {
        activeObserver = Observer.create({
          target: window,
          type: "wheel",
          preventDefault: true,
          wheelSpeed: 1,
          tolerance: 8,
          onWheel: (self) => {
            if (drawerModeRef.current !== "closed" || !heroRevealedRef.current) {
              return;
            }

            const dy = self.deltaY;
            if (Math.abs(dy) < 4) return;

            scheduleWheelUnlock();

            if (isTransitioningRef.current || gestureLockedRef.current) {
              return;
            }

            const direction = dy > 0 ? 1 : -1;
            const targetIdx = Math.max(
              0,
              Math.min(TOTAL_SECTIONS - 1, activeIndexRef.current + direction)
            );
            if (targetIdx === activeIndexRef.current) {
              return;
            }

            gestureLockedRef.current = true;
            goToSection(targetIdx);
          },
        });

        const onKeyDown = (event: KeyboardEvent) => {
          if (
            drawerModeRef.current !== "closed" ||
            !heroRevealedRef.current ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey
          ) {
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

          let nextIdx: number | null = null;
          if (
            event.key === "ArrowDown" ||
            event.key === "PageDown" ||
            (event.key === " " && !event.shiftKey)
          ) {
            nextIdx = activeIndexRef.current + 1;
          } else if (
            event.key === "ArrowUp" ||
            event.key === "PageUp" ||
            (event.key === " " && event.shiftKey)
          ) {
            nextIdx = activeIndexRef.current - 1;
          } else if (event.key === "Home") {
            nextIdx = 0;
          } else if (event.key === "End") {
            nextIdx = TOTAL_SECTIONS - 1;
          }

          if (nextIdx === null) return;
          event.preventDefault();

          if (isTransitioningRef.current) return;
          const clamped = Math.max(0, Math.min(TOTAL_SECTIONS - 1, nextIdx));
          if (clamped !== activeIndexRef.current) {
            goToSection(clamped);
          }
        };

        const onResize = () => {
          if (isTransitioningRef.current) return;
          const sections = getSectionElements();
          const currentEl = sections[activeIndexRef.current];
          if (currentEl) {
            window.scrollTo(0, currentEl.offsetTop);
          }
        };

        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("resize", onResize, { passive: true });
        return () => {
          window.removeEventListener("keydown", onKeyDown);
          window.removeEventListener("resize", onResize);
          activeObserver?.kill();
          activeObserver = null;
          scrollTweenRef.current?.kill();
          scrollTweenRef.current = null;
          cinemaTweenRef.current?.kill();
          cinemaTweenRef.current = null;
          if (wheelUnlockTimerRef.current !== null) {
            window.clearTimeout(wheelUnlockTimerRef.current);
            wheelUnlockTimerRef.current = null;
          }
          isTransitioningRef.current = false;
          gestureLockedRef.current = false;
        };
      }
    );

    // Mobile (<768px): polish Hero <-> Panels <-> Editorial swipes without fighting pull-to-refresh or Chapter 02 -> 03 touch scroll
    mm.add(
      "(max-width: 767px) and (prefers-reduced-motion: no-preference)",
      () => {
        let touchStartY = 0;
        let boundaryMode: "none" | "atHero" | "atLook" | "atEditorial" = "none";

        const onTouchStart = (event: TouchEvent) => {
          if (
            event.touches.length !== 1 ||
            drawerModeRef.current !== "closed" ||
            !heroRevealedRef.current
          ) {
            boundaryMode = "none";
            return;
          }
          touchStartY = event.touches[0].clientY;

          const sections = getSectionElements();
          const chapterLookEl = sections[1];
          const editorialEl = sections[2];
          const y = window.scrollY;

          if (y <= 10) {
            boundaryMode = "atHero";
          } else if (
            chapterLookEl &&
            Math.abs(y - chapterLookEl.offsetTop) <= 18
          ) {
            boundaryMode = "atLook";
          } else if (
            editorialEl &&
            Math.abs(y - editorialEl.offsetTop) <= 18
          ) {
            boundaryMode = "atEditorial";
          } else {
            boundaryMode = "none";
          }
        };

        const onTouchMove = (event: TouchEvent) => {
          if (isTransitioningRef.current) {
            event.preventDefault();
            return;
          }
          if (boundaryMode === "none" || event.touches.length !== 1) return;

          const deltaY = touchStartY - event.touches[0].clientY;

          // Hero -> Eyes & Complexion
          if (boundaryMode === "atHero" && deltaY > 10) {
            event.preventDefault();
            if (deltaY >= 26) {
              boundaryMode = "none";
              playHeroLookTransition("forward");
            }
            return;
          }

          // Eyes & Complexion -> Hero (downward swipe) OR -> Editorial Craft sequential lift (upward swipe)
          if (boundaryMode === "atLook") {
            if (deltaY < -10) {
              event.preventDefault();
              if (deltaY <= -26) {
                boundaryMode = "none";
                playHeroLookTransition("reverse");
              }
            } else if (deltaY > 10) {
              event.preventDefault();
              if (deltaY >= 26) {
                boundaryMode = "none";
                playPanelsEditorialTransition("forward");
              }
            }
            return;
          }

          // Editorial Craft -> Eyes & Complexion reverse restore
          if (boundaryMode === "atEditorial" && deltaY < -10) {
            event.preventDefault();
            if (deltaY <= -26) {
              boundaryMode = "none";
              playPanelsEditorialTransition("reverse");
            }
          }
        };

        const onTouchEnd = () => {
          boundaryMode = "none";
        };

        window.addEventListener("touchstart", onTouchStart, { passive: true });
        window.addEventListener("touchmove", onTouchMove, { passive: false });
        window.addEventListener("touchend", onTouchEnd, { passive: true });
        window.addEventListener("touchcancel", onTouchEnd, { passive: true });

        return () => {
          window.removeEventListener("touchstart", onTouchStart);
          window.removeEventListener("touchmove", onTouchMove);
          window.removeEventListener("touchend", onTouchEnd);
          window.removeEventListener("touchcancel", onTouchEnd);
        };
      }
    );

    return () => {
      mm.revert();
    };
  }, [
    getSectionElements,
    goToSection,
    playHeroLookTransition,
    playPanelsEditorialTransition,
  ]);

  // Sync activeSection cleanly during mobile touch swiping in Chapters 01-05 or native scrollbar drags
  useEffect(() => {
    const sections = getSectionElements();
    if (sections.length === 0 || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (isTransitioningRef.current) return;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            const idx = Number(
              (entry.target as HTMLElement).dataset.chapterSection ?? 0
            );
            if (!Number.isNaN(idx) && idx !== activeIndexRef.current) {
              activeIndexRef.current = idx;
              setActiveSection(idx);
            }
          }
        }
      },
      { threshold: 0.55 }
    );

    for (const section of sections) {
      observer.observe(section);
    }
    return () => observer.disconnect();
  }, [getSectionElements]);

  // Continuous live synchronization for slim right-edge custom scroll progress rail
  useEffect(() => {
    if (typeof window === "undefined") return;

    let rafId: number | null = null;
    const syncRail = () => {
      rafId = null;
      if (cinemaTweenRef.current) return;
      const track = scrollTrackRef.current;
      const thumb = scrollThumbRef.current;
      if (!track || !thumb) return;
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const frac = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      const travel = Math.max(0, track.clientHeight - thumb.clientHeight);
      thumb.style.transform = `translate3d(0, ${(frac * travel).toFixed(2)}px, 0)`;
    };

    const scheduleSync = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(syncRail);
      }
    };

    syncRail();
    window.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });
    return () => {
      window.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [heroRevealed]);

  const loaderProgress = safetyReady
    ? 100
    : (fontsReady ? 30 : 0) + (heroPortraitReady ? 70 : 0);
  const criticalAssetsReady = safetyReady || (fontsReady && heroPortraitReady);

  return (
    <main
      ref={mainRef}
      className="relative w-full overflow-x-clip bg-[#0B0B0B]"
    >
      {/* Chapter 00 — Approved Hero Opening + 4-Stage Scroll Intro */}
      <HeroOpeningLayer
        revealed={heroRevealed}
        registerHeroUpdater={registerHeroUpdater}
        onAdvanceSection={() => goToSection(1)}
      />

      {/* Chapter 01 — Full-Screen Three-Panel Editorial Introduction */}
      <EditorialChaptersSection
        activeSectionIndex={activeSection}
        registerPanelsUpdater={registerPanelsUpdater}
      />

      {/* Chapter 02 — Dark Multi-Column Editorial Text Layout */}
      <EditorialApproachSection isActive={activeSection === 2} />

      {/* Chapter 03 — Final Full-Screen Floral Closing & Enquiry */}
      <EditorialClosingSection
        isActive={activeSection === 3}
        onEnquire={() => setDrawerMode("enquire")}
      />

      {/* Custom Slim Right-Edge Scroll Progress Indicator (matches reference rail) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed right-3 top-1/2 z-30 -translate-y-1/2 transition-opacity duration-500 sm:right-5 md:right-7 ${
          heroRevealed ? "opacity-100" : "opacity-0"
        }`}
      >
        <div
          ref={scrollTrackRef}
          className="relative h-[126px] w-px bg-[#F4F0EA]/20 md:h-[168px]"
        >
          <div
            ref={scrollThumbRef}
            className="h-[26%] w-[2px] -translate-x-[0.5px] bg-[#B69A70] will-change-transform"
          />
        </div>
      </div>

      {/* Persistent Editorial Navigation + Index/Enquiry Overlay */}
      <BrandNav
        visible={heroRevealed}
        drawerMode={drawerMode}
        onDrawerModeChange={setDrawerMode}
        onNavigateSection={goToSection}
      />

      {/* Full-viewport Ivory Curtain Loader */}
      {!loaderDone && (
        <BrandLoader
          progress={loaderProgress}
          isReady={criticalAssetsReady}
          onPanelsOpening={() => setHeroRevealed(true)}
          onRevealComplete={() => setLoaderDone(true)}
        />
      )}
    </main>
  );
}
