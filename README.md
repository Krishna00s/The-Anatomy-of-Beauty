# The Anatomy of Beauty

A cinematic makeup artist portfolio and interactive showcase centered around scroll-driven Canvas 2D WebP image sequences.

## Campaigns & Sequence Assets

| Campaign | Theme | Frames | Resolution | Native FPS | Scroll Span | Global Range |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Aadhya** | Traditional Bridal Makeup | 456 | 1280 × 720 | 24 FPS | 570vh | 0–455 |
| **Meera** | Contemporary Glamour | 240 | 1920 × 1080 | 24 FPS | 300vh | 456–695 |

Approved reconstructed source ZIP archives (`Aadhya_Reconstructed_24fps_Optimized.zip` with 480 full frames retained 0001–0456, and `Meera_Reconstructed_24fps_Optimized.zip` with 240 frames) are kept locally outside Git tracking. Versioned `recon24fps-v5` production sequences (`696` total frames) and manifests are generated into `public/sequences/` without recompression or resizing:

```bash
npm run assets:prepare
```

## Technical Architecture

- **Framework:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Portfolio-Inspired Default Renderer (`src/engine/canvas/PortfolioSequenceEngine.ts`):**
  - Lenis smooth wheel scrolling (`duration: 1.2`, exponential easing, respects `prefers-reduced-motion`) coordinated in one `requestAnimationFrame` loop.
  - Separate floating-point target, time-normalized interpolated current (`0.1` @ 60 Hz reference), rounded requested, and displayed frame tracking.
  - 28-frame initial buffer with minimal buffering overlay, distributed cross-scene coverage anchors, and 6-concurrent `HTMLImageElement` background loading (`60 ms` scheduler + immediate slot refill).
  - Mobile memory (`260`-frame cap, `96` on save-data) and throughput-adaptive background safeguards.
- **Reversible Bounded Rollback Renderer (`src/engine/canvas/ScrollSequenceEngine.ts`, `?engine=bounded`):**
  - Retains the previous `createImageBitmap` + 128 MiB bounded cache architecture (`DecodedFrameCache`, `FrameLoaderScheduler`) consuming the exact same manifests.
- **Shared Modules:** `coverComposition.ts` (2,073,600 px backing-buffer cap + scene-calibrated focal points), `scrollTimeline.ts`, `scenes.ts` (`recon24fps-v5` manifest validation), and `TelemetryTracker.ts` (`D`-key diagnostics overlay).
- **HTTP Caching (`next.config.ts`):** Serves versioned `/sequences/:scene/:version/frames/:file*` assets with `Cache-Control: public, max-age=31536000, immutable` while keeping `manifest.json` revalidated (`public, max-age=0, must-revalidate`).

## Development Scripts

```bash
npm run dev             # Start Next.js development server
npm run build           # Production build verification
npm run lint            # ESLint checks
npm run assets:prepare  # Regenerate versioned WebP sequences & manifests from Docs/
```

## Branching Workflow

This repository uses two branches exclusively:

- `development` — Active local working branch for verified feature and phase work.
- `main` — Stable release branch merged from verified `development` commits.
