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
  /** The inverse of `toPx`: a texture pixel back to board (x, y) cm. */
  fromPx: (px: number, py: number) => { x: number; y: number };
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
    fromPx: (px, py) => ({
      x: px / pxPerCm + rect.minX,
      y: side === 'deck' ? rect.maxY - py / pxPerCm : py / pxPerCm + rect.minY,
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

type P = { x: number; y: number };

/**
 * A closed planshape loop from the two rail apex lines (each running tail to nose, one
 * per side): along one rail to the nose, back along the other. The loop is what a border
 * follows, so it goes round the tips instead of stopping at them.
 */
export function outlineLoop(apexLines: readonly (readonly P[])[]): P[] {
  const lines = apexLines.filter((l) => l.length >= 2);
  if (lines.length < 2) return [];
  // The right rail (y > 0) forward, then the left rail (y < 0) back.
  const mean = (l: readonly P[]) => l.reduce((a, p) => a + p.y, 0) / l.length;
  const sorted = [...lines].sort((a, b) => mean(b) - mean(a));
  const upper = [...sorted[0]!].sort((a, b) => a.x - b.x);
  const lower = [...sorted[sorted.length - 1]!].sort((a, b) => b.x - a.x);
  return [...upper, ...lower];
}

/**
 * Samples a Catmull-Rom spline through `pts` (centripetal-free, uniform: the control
 * points a pinstripe is drawn with are spaced by hand, so uniform is smooth and cheap).
 * It passes through every point, with C1 joins. Two points give a straight line.
 */
export function smoothPolyline(pts: readonly P[], stepsPerSegment = 12): P[] {
  if (pts.length < 3) return pts.map((p) => ({ ...p }));
  const out: P[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let k = 0; k < stepsPerSegment; k++) {
      const t = k / stepsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  out.push({ ...pts[pts.length - 1]! });
  return out;
}

/**
 * The decal size and aspect that make an image of `imageAspect` (height / width) cover
 * `rect` fully (`cover`, cropped by the board's edge) or sit wholly inside it (`contain`).
 * Returns the centre as well, so a fit is one assignment.
 */
export function fitImage(
  rect: Rect,
  imageAspect: number,
  mode: 'cover' | 'contain',
): { x: number; y: number; size: number; aspect: number } {
  const w = rect.maxX - rect.minX;
  const h = rect.maxY - rect.minY;
  const a = Math.max(1e-6, imageAspect);
  const widthForHeight = h / a;
  const size = mode === 'cover' ? Math.max(w, widthForHeight) : Math.min(w, widthForHeight);
  return {
    x: (rect.minX + rect.maxX) / 2,
    y: (rect.minY + rect.maxY) / 2,
    size,
    aspect: a,
  };
}
