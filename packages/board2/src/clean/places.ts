// SPDX-License-Identifier: GPL-3.0-or-later
/** How close together the points on a curve must lie for the straight lines between them to be near it. */
import { createScratch, curveDomain, curveEvalInto } from '@openshaper/geom';
import type { NurbsCurve } from '@openshaper/geom';

/**
 * `cuts`, and places between them, so close together that the straight lines from one to the next are within `near` of
 * every one of `curves`, cubics that have no knot but the cuts. Between two knots a cubic's second derivative is
 * linear, so it is greatest at an end, and a step h leaves the line at most h² / 8 times that away. A curve counts
 * between the cuts that its domain covers.
 */
export function placesOn(
  cuts: readonly number[],
  curves: readonly NurbsCurve[],
  near: number,
): number[] {
  if (curves.some((c) => c.rational)) throw new Error('placesOn: polynomial curves only');
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  const d = new Float64Array(9);
  const second = (curve: NurbsCurve, t: number): readonly number[] => {
    curveEvalInto(curve, t, 2, d, 0, sc);
    return [d[6]!, d[7]!, d[8]!];
  };
  const out = [cuts[0]!];
  for (let k = 1; k < cuts.length; k++) {
    const [a, b] = [cuts[k - 1]!, cuts[k]!];
    let bend = 0;
    for (const curve of curves) {
      const [lo, hi] = curveDomain(curve);
      if (a < lo || b > hi) continue;
      // read inside the span, as it jumps at a knot
      const [p, q] = [second(curve, a + (b - a) / 4), second(curve, b - (b - a) / 4)];
      bend = Math.max(
        bend,
        Math.hypot(...p.map((v, i) => 1.5 * v - 0.5 * q[i]!)),
        Math.hypot(...q.map((v, i) => 1.5 * v - 0.5 * p[i]!)),
      );
    }
    const steps = Math.max(1, Math.ceil((b - a) * Math.sqrt(bend / (8 * near))));
    for (let j = 1; j <= steps; j++) out.push(j === steps ? b : a + ((b - a) * j) / steps);
  }
  return out;
}
