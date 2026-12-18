"use client";

import gsap from "gsap";
import { useLayoutEffect, useRef } from "react";

export interface EditorialClosingSectionProps {
  /** True when the Closing chapter is active in viewport. */
  isActive: boolean;
  /** Opens the Studio Enquiry drawer. */
  onEnquire: () => void;
}

export function EditorialClosingSection({
  isActive,
  onEnquire,
}: EditorialClosingSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const floral = el.querySelector<HTMLElement>("[data-closing-floral]");
    const copy = el.querySelector<HTMLElement>("[data-closing-copy]");
    const cta = el.querySelector<HTMLElement>("[data-closing-cta]");
    const targets = [floral, copy, cta].filter(Boolean) as HTMLElement[];

    if (prefersReduced) {
      gsap.killTweensOf(targets);
      gsap.set(targets, {
        clearProps: "transform,opacity",
        opacity: 1,
      });
      return;
    }

    if (!isActive) {
      gsap.killTweensOf(targets);
      if (floral) gsap.set(floral, { scale: 1.07, opacity: 0 });
      if (copy) gsap.set(copy, { y: 18, opacity: 0 });
      if (cta) gsap.set(cta, { y: 14, opacity: 0 });
      return;
    }

    gsap.killTweensOf(targets);
    if (floral) gsap.set(floral, { scale: 1.07, opacity: 0 });
    if (copy) gsap.set(copy, { y: 18, opacity: 0 });
    if (cta) gsap.set(cta, { y: 14, opacity: 0 });

    const tl = gsap.timeline();

    if (floral) {
      tl.to(
        floral,
        { scale: 1, opacity: 0.64, duration: 1.35, ease: "power2.out" },
        0.04
      );
    }

    if (copy) {
      tl.to(
        copy,
        { y: 0, opacity: 1, duration: 0.9, ease: "power3.out" },
        0.2
      );
    }

    if (cta) {
      tl.to(
        cta,
        { y: 0, opacity: 1, duration: 0.8, ease: "power3.out" },
        0.38
      );
    }

    return () => {
      tl.kill();
    };
  }, [isActive]);

  return (
    <section
      id="enquire"
      ref={sectionRef}
      data-chapter-section="3"
      aria-label="Private Bookings & Closing"
      className="relative flex h-[100svh] w-full snap-start snap-always flex-col items-center justify-center overflow-hidden bg-[#0B0B0B] px-6 md:h-dvh"
    >
      {/* Full-screen dark photographic portrait merging softly into #0B0B0B */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="h-full w-full"
          style={{
            WebkitMaskImage:
              "radial-gradient(ellipse 68% 66% at 50% 62%, #000 16%, transparent 84%)",
            maskImage:
              "radial-gradient(ellipse 68% 66% at 50% 62%, #000 16%, transparent 84%)",
          }}
        >
          <img
            data-closing-floral="true"
            src="/images/hero/champagne-peek.webp"
            alt=""
            decoding="async"
            className="h-full w-full object-cover object-[24%_22%] opacity-64 will-change-transform sm:object-[24%_20%] md:object-[24%_18%]"
          />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0B0B0B] via-[#0B0B0B]/62 via-48% to-[#0B0B0B]/78" />
      </div>

      {/* Centered Small Editorial Statement + Refined Pill CTA */}
      <div className="relative z-10 mx-auto -mt-8 flex max-w-xl flex-col items-center text-center md:-mt-10">
        <p
          data-closing-copy="true"
          className="font-display text-[clamp(0.85rem,1.25vw,1.08rem)] font-normal uppercase leading-[1.95] tracking-[0.2em] text-[#F4F0EA]/88"
        >
          From luminous complexions to timeless bridal finishes,
          <br className="hidden sm:inline" /> tailored for every cherished moment.
        </p>

        <div data-closing-cta="true" className="mt-8 md:mt-10">
          <button
            type="button"
            onClick={onEnquire}
            className="rounded-full border border-[#B69A70]/45 bg-[#2A221A]/82 px-11 py-3.5 font-sans text-[10px] font-medium uppercase tracking-[0.34em] text-[#D8C5A8] transition-all duration-300 hover:border-[#B69A70] hover:bg-[#B69A70] hover:text-[#0B0B0B] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#B69A70] md:px-14 md:py-4"
          >
            ENQUIRE NOW
          </button>
        </div>
      </div>

      {/* Minimal architectural baseline */}
      <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-10 mx-auto flex w-full max-w-[1920px] items-center justify-between gap-4 px-6 py-5 font-sans text-[8.5px] uppercase tracking-[0.28em] text-[#F4F0EA]/48 sm:px-10 sm:text-[9px] sm:tracking-[0.34em] md:px-16">
        <span>PRIYANKA MAKEOVER</span>
        <span>
          <span className="hidden sm:inline">MAKEUP ARTIST · </span>JHARKHAND
        </span>
      </footer>
    </section>
  );
}
