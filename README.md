# The Anatomy of Beauty

A cinematic makeup artist portfolio and interactive showcase centered around high-resolution, native scroll-driven Canvas 2D WebP image sequences.

## Campaigns & Sequence Assets

| Campaign | Theme | Frames | Unique WebP Assets | Resolution | Scroll Span | Global Range |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Aadhya** | Traditional Bridal Makeup | 400 | 400 | 1920 × 1080 | 600vh | 0–399 |
| **Meera** | Contemporary Glamour | 200 | 200 | 1920 × 1080 | 300vh | 400–599 |

Original optimized source ZIP archives (`Aadhya_Optimized_1080p.zip` and `Meera_Optimized_1080p.zip`) are kept locally under `Docs/` (excluded from Git tracking). Production sequences and versioned manifests are generated into `public/sequences/` using exact byte-identical SHA-256 verification without recompression or visual alteration:

```bash
npm run assets:prepare
```

## Technical Architecture

- **Framework:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Native Scroll Canvas Engine (`src/engine/`):**
  - `canvas/ScrollSequenceEngine.ts` — Single persistent opaque Canvas 2D (`{ alpha: false }`) driven by passive native scroll events, `ResizeObserver`, and `requestAnimationFrame`.
  - `timeline/scrollTimeline.ts` — Continuous 600-frame scroll mapping across Aadhya (600vh) and Meera (300vh) preserving the 2:1 campaign ratio.
  - `timeline/scenes.ts` — Versioned manifest loader (`opt1080p-v2`) and content-hashed frame URL resolution preventing stale HQ cache hits.
  - `composition/coverComposition.ts` — Aspect-preserving DPR backing buffer sizing (capped at 2,073,600 pixels / `1920 × 1080`) and configurable focal-point cover cropping.
  - `cache/DecodedFrameCache.ts` — Shared 128 MiB RGBA memory-bounded cache (`width × height × 4`) across scenes, accounting for pending decodes and calling `ImageBitmap.close()` on eviction and unmount.
  - `loader/FrameLoaderScheduler.ts` — Manifest-driven directional window loader separating network fetching (4 concurrent, `AbortController`-cancellable) from bitmap decoding (2 concurrent, `createImageBitmap` with `HTMLImageElement.decode()` fallback) and cross-scene boundary lookahead.
  - `telemetry/TelemetryTracker.ts` — Rolling 1 s tracking of browser rAF cadence vs. unique physical image presentation rate and fetch/decode durations (`D` key diagnostics overlay).
- **Asset Pipeline (`scripts/prepare_sequences.py`):** Python stdlib pipeline validating ZIP CRCs, WebP headers, dimensions, and sequential naming while producing content-versioned assets and `manifest.json` per scene.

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
