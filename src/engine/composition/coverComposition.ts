import type { FocalPoint } from "../timeline/types";

export interface BackingDimensions {
  width: number;
  height: number;
}

export interface SourceCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Compute backing buffer dimensions scaled by DPR and capped at `maxBackingPixels`
 * while preserving the container's aspect ratio.
 */
export function computeBackingSize(
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  maxBackingPixels: number
): BackingDimensions {
  const safeCssW = Math.max(1, cssWidth);
  const safeCssH = Math.max(1, cssHeight);
  const safeDpr = Math.max(1, dpr);

  const rawW = safeCssW * safeDpr;
  const rawH = safeCssH * safeDpr;
  const totalPixels = rawW * rawH;

  if (totalPixels <= maxBackingPixels) {
    return {
      width: Math.max(1, Math.round(rawW)),
      height: Math.max(1, Math.round(rawH)),
    };
  }

  const scale = Math.sqrt(maxBackingPixels / totalPixels);
  return {
    width: Math.max(1, Math.round(rawW * scale)),
    height: Math.max(1, Math.round(rawH * scale)),
  };
}

/**
 * Compute cover-style source crop rectangle inside the source frame using a
 * normalized focal point (0..1) without stretching or clipping beyond bounds.
 */
export function computeCoverSourceRect(
  sourceWidth: number,
  sourceHeight: number,
  destWidth: number,
  destHeight: number,
  focalPoint: FocalPoint
): SourceCropRect {
  const srcAspect = sourceWidth / sourceHeight;
  const dstAspect = destWidth / destHeight;
  const fx = clamp(focalPoint.x, 0, 1);
  const fy = clamp(focalPoint.y, 0, 1);

  if (dstAspect > srcAspect) {
    // Destination is wider than source: match width and crop vertically.
    const sw = sourceWidth;
    const sh = Math.min(sourceHeight, sourceWidth / dstAspect);
    const sy = (sourceHeight - sh) * fy;
    return { sx: 0, sy, sw, sh };
  }

  // Destination is narrower/taller than source: match height and crop horizontally.
  const sh = sourceHeight;
  const sw = Math.min(sourceWidth, sourceHeight * dstAspect);
  const sx = (sourceWidth - sw) * fx;
  return { sx, sy: 0, sw, sh };
}
