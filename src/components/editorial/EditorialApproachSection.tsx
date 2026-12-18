"use client";

import gsap from "gsap";
import { useEffect, useRef } from "react";

export interface EditorialApproachSectionProps {
  /** True when Composition 2 is active in viewport. */
  isActive: boolean;
}

interface EditorialBlock {
  code: string;
  heading: string;
  side: "right" | "left";
  copy: string;
}

const EDITORIAL_BLOCKS: readonly EditorialBlock[] = [
  {
    code: "01",
    heading: "Complexion & Skin Craft",
    side: "right",
    copy: "Luminous base preparation calibrated to your natural skin texture, undertone warmth, and breathable radiance from ceremony light to late evening.",
  },
  {
    code: "02",
    heading: "Shades & Eye Pigments",
    side: "left",
    copy: "Fine-milled shimmer, softly smoked pigment depth, and razor-balanced liner blended specifically across every complexion tone.",
  },
  {
    code: "03",
    heading: "Curated Beauty Selection",
    side: "right",
    copy: "Heirloom red bridal traditions alongside quiet contemporary cocktail and reception finishes—harmonized with jewellery, textiles, and posture.",
  },
];

export function EditorialApproachSection({
  isActive,
}: EditorialApproachSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const spineRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const blockRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const spine = spineRef.current;
    const nodes = nodeRefs.current.filter(Boolean) as HTMLSpanElement[];
    const blocks = blockRefs.current.filter(Boolean) as HTMLDivElement[];

    if (prefersReduced) {
      gsap.set([spine, ...nodes, ...blocks].filter(Boolean), {
        clearProps: "transform,opacity",
        opacity: 1,
      });
      return;
    }

    if (!isActive) return;

    const tl = gsap.timeline();

    if (spine) {
      tl.fromTo(
        spine,
        { scaleY: 0, opacity: 0 },
        {
          scaleY: 1,
          opacity: 1,
          duration: 0.92,
          ease: "power3.out",
        },
        0.08
      );
    }

    if (nodes.length > 0) {
      tl.fromTo(
        nodes,
        { scale: 0, opacity: 0 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.48,
          stagger: 0.14,
          ease: "back.out(1.6)",
        },
        0.22
      );
    }

    if (blocks.length > 0) {
      tl.fromTo(
        blocks,
        { y: 24, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.84,
          stagger: 0.15,
          ease: "power3.out",
        },
        0.26
      );
    }

    return () => {
      tl.kill();
    };
  }, [isActive]);

  return (
    <section
      id="editorial-approach"
      ref={sectionRef}
      data-chapter-section="2"
      aria-label="Editorial Craft — Complexion, Eyes, and Selection"
      className="relative flex h-[100svh] w-full snap-start snap-always items-center overflow-hidden bg-[#0E0C0A] md:h-dvh"
    >
      {/* Subtle monumental watermark anchoring deep charcoal negative space */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden select-none"
      >
        <span className="font-display text-[clamp(7rem,22vw,20rem)] font-normal uppercase leading-none tracking-[0.14em] text-[#F4F0EA]/[0.024]">
          CRAFT
        </span>
      </div>

      {/* Desktop Composition — Center Vertical Hairline Spine + Alternating Asymmetric Columns (matches frame_011) */}
      <div className="relative z-10 mx-auto hidden h-[64dvh] w-full max-w-[1180px] flex-col justify-between px-12 md:flex">
        {/* Continuous Vertical Center Spine */}
        <div
          ref={spineRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-2 bottom-2 w-px -translate-x-1/2 origin-top bg-[#F4F0EA]/22"
        />

        {EDITORIAL_BLOCKS.map((item, idx) => {
          const isRight = item.side === "right";
          return (
            <div
              key={item.code}
              className="relative grid grid-cols-2 items-start gap-16 lg:gap-24"
            >
              {/* Crisp Circular Spine Node */}
              <span
                ref={(el) => {
                  nodeRefs.current[idx] = el;
                }}
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#B69A70]"
              />

              {isRight ? (
                <>
                  <div />
                  <div
                    ref={(el) => {
                      blockRefs.current[idx] = el;
                    }}
                    className="max-w-md pl-2 text-left will-change-transform"
                  >
                    <h2 className="font-sans text-[10px] font-medium uppercase tracking-[0.34em] text-[#B69A70]">
                      {item.code} · {item.heading}
                    </h2>
                    <p className="mt-3 font-display text-[17px] leading-[1.68] text-[#F4F0EA]/84 lg:text-[18.5px]">
                      {item.copy}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div
                    ref={(el) => {
                      blockRefs.current[idx] = el;
                    }}
                    className="ml-auto max-w-md pr-2 text-right will-change-transform"
                  >
                    <h2 className="font-sans text-[10px] font-medium uppercase tracking-[0.34em] text-[#C89D8B]">
                      {item.code} · {item.heading}
                    </h2>
                    <p className="mt-3 font-display text-[17px] leading-[1.68] text-[#F4F0EA]/84 lg:text-[18.5px]">
                      {item.copy}
                    </p>
                  </div>
                  <div />
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Mobile Art-Directed Layout — Left Hairline Spine + Spacious Single Column inside 100svh */}
      <div className="relative z-10 mx-auto w-full px-6 md:hidden">
        <div className="relative border-l border-[#F4F0EA]/18 pl-6 space-y-8">
          {EDITORIAL_BLOCKS.map((item) => (
            <article key={item.code} className="relative">
              <span
                aria-hidden="true"
                className="absolute -left-[27.5px] top-1.5 h-1.5 w-1.5 rounded-full bg-[#B69A70]"
              />
              <h2 className="font-sans text-[9.5px] font-medium uppercase tracking-[0.32em] text-[#B69A70]">
                {item.code} · {item.heading}
              </h2>
              <p className="mt-2.5 font-display text-[15.5px] leading-[1.62] text-[#F4F0EA]/86">
                {item.copy}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
