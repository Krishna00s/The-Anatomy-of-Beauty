# The Anatomy of Beauty

A cinematic makeup artist portfolio and interactive showcase centered around high-resolution, scroll-driven Canvas 2D WebP image sequences.

## Campaigns & Sequence Assets

| Campaign | Theme | Logical Frames | Unique WebP Assets | Resolution | Timeline FPS |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Aadhya** | Traditional Bridal Makeup | 600 | 480 | 1920 × 1080 | 30 FPS |
| **Meera** | Contemporary Glamour | 300 | 240 | 1920 × 1080 | 30 FPS |

Original high-quality source ZIP archives are kept locally under `Docs/` (excluded from Git tracking). Production sequences and manifests are generated into `public/sequences/` using exact byte-identical SHA-256 deduplication per scene without recompression or visual alteration:

```bash
npm run assets:prepare
```

## Technical Architecture

- **Framework:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Native Canvas Rendering Engine (`src/engine/`):**
  - `canvas/SequenceRenderer.ts` — Single persistent opaque Canvas 2D (`{ alpha: false }`) driven by `ResizeObserver` and a dirty-checked `requestAnimationFrame` loop.
  - `composition/coverComposition.ts` — Aspect-preserving DPR backing buffer sizing (capped at ~2.07M pixels / `1920 × 1080`) and configurable focal-point cover cropping.
  - `cache/DecodedFrameCache.ts` — Shared 128 MiB RGBA memory-bounded cache (`width × height × 4`) across scenes, accounting for pending decodes and calling `ImageBitmap.close()` on eviction and unmount.
  - `loader/FrameLoaderScheduler.ts` — Manifest-driven directional window loader separating network fetching (4 concurrent, `AbortController`-cancellable) from bitmap decoding (2 concurrent, `createImageBitmap` with `HTMLImageElement.decode()` fallback).
  - `timeline/TimelineController.ts` — Elapsed-time 30 FPS logical timeline supporting forward/reverse playback and instant frame skipping when decoding lags.
  - `telemetry/TelemetryTracker.ts` — Rolling 1 s tracking of browser rAF cadence vs. unique physical image presentation rate and fetch/decode durations.
- **Asset Pipeline (`scripts/prepare_sequences.py`):** Python stdlib pipeline validating ZIP CRCs, WebP headers, dimensions, and sequential naming while producing deduplicated assets and `manifest.json` per scene.

## Development Scripts

```bash
npm run dev             # Start Next.js development server
npm run build           # Production build verification
npm run lint            # ESLint checks
npm run assets:prepare  # Regenerate deduplicated WebP sequences & manifests from Docs/
```

## Branching Workflow

This repository uses two branches exclusively:

- `development` — Active local working branch for verified feature and phase work.
- `main` — Stable release branch merged from verified `development` commits.
