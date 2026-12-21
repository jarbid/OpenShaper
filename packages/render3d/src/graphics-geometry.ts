// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Pure geometry for the graphics layer: the plan-view rectangle the design textures cover
 * and the stripe paths. Kept apart from painting so it can be unit-tested without a canvas.
 */
export interface Rect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface PlanMap {
  width: number;
  height: number;
  /** Pixels per cm, equal on both axes so a circle stays a circle. */
  pxPerCm: number;
  /**
   * Board (x, y) cm → texture pixel, origin top-left, as a viewer sees it: nose to the
   * right on both faces, and "up" on screen at the top of the texture. Looking down at the
   * deck +y is up; looking up at the bottom (nose still right) −y is up.
   */
  toPx: (x: number, y: number) => { x: number; y: number };
}

/** The mapping for a texture `maxWidth` pixels long covering `rect` (aspect preserved). */
export function planMap(rect: Rect, maxWidth: number, side: 'deck' | 'bottom' = 'deck'): PlanMap {
  const spanX = Math.max(1e-6, rect.maxX - rect.minX);
  const spanY = Math.max(1e-6, rect.maxY - rect.minY);
  const pxPerCm = maxWidth / spanX;
  const width = Math.max(1, Math.round(maxWidth));
  const height = Math.max(1, Math.round(spanY * pxPerCm));
  return {
    width,
    height,
    pxPerCm,
    toPx: (x, y) => ({
      x: (x - rect.minX) * pxPerCm,
      y: (side === 'deck' ? rect.maxY - y : y - rect.minY) * pxPerCm,
    }),
  };
}

/**
 * A stripe's centre line: the rail's apex line moved `inset` cm toward the stringer on the
 * plan view. Points where the line would cross the stringer are dropped, so a stripe near
 * the tips ends where there is no room rather than folding over.
 */
export function stripeLine(
  apex: readonly { x: number; y: number }[],
  inset: number,
): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const p of apex) {
    const y = p.y - Math.sign(p.y) * inset;
    // Crossed the centreline (or sits on it): no room for the stripe here.
    if (Math.sign(y) !== Math.sign(p.y) || Math.abs(y) < 1e-9) continue;
    out.push({ x: p.x, y });
  }
  return out;
}
