// SPDX-License-Identifier: GPL-3.0-or-later
/** How close together the points on a curve must lie for the straight lines between them to be near it. */
import { createScratch, curveDomain, curveEvalInto, surfaceEvalGridInto } from '@openshaper/geom';
import type { NurbsCurve, NurbsSurface } from '@openshaper/geom';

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

/**
 * `rows` across a surface, and even places between them, so close together that its twist takes it no further than `near`
 * from the triangles between them and the `columns`. A cell h long and k wide on which the mixed derivative has the part M
 * along the normal lies h k M / 4 off its two triangles in its middle.
 */
export function rowsForTwist(
  surface: NurbsSurface,
  columns: readonly number[],
  rows: readonly number[],
  near: number,
): number[] {
  const d = new Float64Array(18 * columns.length * rows.length);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  surfaceEvalGridInto(surface, Float64Array.from(columns), Float64Array.from(rows), 2, d, sc);
  const twist = (i: number, j: number): number => {
    const [ux, uy, uz, vx, vy, vz] = d.subarray(
      18 * (i * rows.length + j) + 3,
    ) as unknown as number[];
    const [mx, my, mz] = d.subarray(18 * (i * rows.length + j) + 12) as unknown as number[];
    const n = [uy! * vz! - uz! * vy!, uz! * vx! - ux! * vz!, ux! * vy! - uy! * vx!];
    return Math.abs(mx! * n[0]! + my! * n[1]! + mz! * n[2]!) / Math.hypot(...n);
  };
  return rows.flatMap((to, j) => {
    if (j === 0) return [to];
    const from = rows[j - 1]!;
    let most = 0;
    for (let i = 1; i < columns.length; i++)
      for (const [p, q] of [
        [i - 1, j - 1],
        [i - 1, j],
        [i, j - 1],
        [i, j],
      ] as const)
        most = Math.max(most, (columns[i]! - columns[i - 1]!) * twist(p, q));
    const steps = Math.max(1, Math.ceil((most * (to - from)) / (4 * near)));
    return Array.from({ length: steps }, (_, k) =>
      k + 1 === steps ? to : from + ((to - from) * (k + 1)) / steps,
    );
  });
}
