// SPDX-License-Identifier: GPL-3.0-or-later
/** How close together the points on a curve must lie for the straight lines between them to be near it. */
import { createScratch, curveDomain, curveEvalInto } from '@openshaper/geom';
import type { NurbsCurve } from '@openshaper/geom';

/**
 * `cuts`, in order either way, and places between them, so close together that the straight lines from one to the next
 * are within `near` of every one of `curves`, cubics that have no knot but the cuts. Between two knots a cubic's second
 * derivative is linear, so it is greatest at an end, and a step h leaves the line at most h² / 8 times that away. A
 * curve counts between the cuts that its domain covers.
 *
 * A cut is left out where it is nearer to the place before it than the share `crowd` of the longest such step.
 */
export function placesOn(
  cuts: readonly number[],
  curves: readonly NurbsCurve[],
  near: number,
  crowd = 0,
): number[] {
  if (curves.some((c) => c.rational)) throw new Error('placesOn: polynomial curves only');
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  const d = new Float64Array(9);
  const second = (curve: NurbsCurve, t: number): readonly number[] => {
    curveEvalInto(curve, t, 2, d, 0, sc);
    return [d[6]!, d[7]!, d[8]!];
  };
  /** The largest second derivative between two cuts. */
  const bendOf = (a: number, b: number): number => {
    let bend = 0;
    for (const curve of curves) {
      const [lo, hi] = curveDomain(curve);
      if (Math.min(a, b) < lo || Math.max(a, b) > hi) continue;
      // read inside the span, as it jumps at a knot
      const [p, q] = [second(curve, a + (b - a) / 4), second(curve, b - (b - a) / 4)];
      bend = Math.max(
        bend,
        Math.hypot(...p.map((v, i) => 1.5 * v - 0.5 * q[i]!)),
        Math.hypot(...q.map((v, i) => 1.5 * v - 0.5 * p[i]!)),
      );
    }
    return bend;
  };
  const bends = cuts.slice(1).map((b, k) => bendOf(cuts[k]!, b));
  const out = [cuts[0]!];
  let bend = 0;
  cuts.slice(1).forEach((b, k) => {
    const a = out[out.length - 1]!;
    const stepsAt = (q: number): number => Math.abs(b - a) * Math.sqrt(q / (8 * near));
    bend = Math.max(bend, bends[k]!);
    const next = bends[k + 1];
    if (next !== undefined && stepsAt(Math.max(bend, next)) < crowd) return;
    const steps = Math.max(1, Math.ceil(stepsAt(bend)));
    for (let j = 1; j <= steps; j++) out.push(j === steps ? b : a + ((b - a) * j) / steps);
    bend = 0;
  });
  return out;
}
