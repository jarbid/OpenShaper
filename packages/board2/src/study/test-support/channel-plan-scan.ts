// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Study only (rung P1 of docs/design/convert-channel-patch.md): the readings of a plan map with lip rows. Reads samples
 * and control values; fits and smooths nothing.
 */
import { createScratch, surfaceEvalGridInto, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import { planSign, uGrid } from './clean-gates';
import { grevilleOf } from './channel-patch';
import type { PlanBuild } from './channel-plan';

/** The four fill corners' plan points (the plan map's singular points). */
export function cornerPoints(S: NurbsSurface): [number, number][] {
  const [a, b] = [S.u.knots[0]!, S.u.knots[S.u.knots.length - 1]!];
  return [
    [a, 0],
    [a, 1],
    [b, 0],
    [b, 1],
  ].map(([u, w]) => {
    const p = surfacePoint(S, u!, w!);
    return [p.x, p.y] as [number, number];
  });
}

export interface DetReading {
  readonly samples: number;
  /** Samples at or below 0 (in the sign of today's map) farther than `cornerZone` from every corner. */
  readonly wrong: number;
  /** The same inside a corner zone (reported). */
  readonly wrongCorner: number;
  /** The smallest signed det J (sign-normalised) outside the corner zones, and its plan point. */
  readonly min: number;
  readonly minAt: readonly [number, number];
  /** The smallest foot x among the wrong samples outside the zones (NaN if none). */
  readonly firstX: number;
}

/**
 * The plan Jacobian's sign over a dense grid: `us` x `vs`. `sign` is today's map's body sign. A sample is wrong when
 * sign * det <= 0, which is the note's "det J at or below 0".
 */
export function detScan(
  S: NurbsSurface,
  us: Float64Array,
  vs: Float64Array,
  sign: -1 | 1,
): DetReading {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const out = new Float64Array(us.length * vs.length * 9);
  surfaceEvalGridInto(S, us, vs, 1, out, sc);
  const corners = cornerPoints(S);
  let wrong = 0;
  let wrongCorner = 0;
  let min = Infinity;
  let minAt: [number, number] = [NaN, NaN];
  let firstX = NaN;
  for (let i = 0; i < us.length; i++)
    for (let j = 0; j < vs.length; j++) {
      const o = (i * vs.length + j) * 9;
      const [x, y] = [out[o]!, out[o + 1]!];
      const det = sign * (out[o + 3]! * out[o + 7]! - out[o + 4]! * out[o + 6]!);
      const near = corners.some(([cx, cy]) => Math.hypot(x - cx, y - cy) < CLEAN_BUDGET.cornerZone);
      if (near) {
        if (!(det > 0)) wrongCorner++;
        continue;
      }
      if (det < min) [min, minAt] = [det, [us[i]!, vs[j]!]];
      if (!(det > 0)) {
        wrong++;
        firstX = Number.isNaN(firstX) ? x : Math.min(firstX, x);
      }
    }
  return { samples: us.length * vs.length, wrong, wrongCorner, min, minAt, firstX };
}

/** A dense v grid over [0, 1] containing every knot and lip, with `n` uniform samples between. */
export function vGrid(S: NurbsSurface, extra: readonly number[], n: number): Float64Array {
  const g = new Set<number>(extra);
  for (const k of S.v.knots) g.add(k);
  for (let q = 0; q <= n; q++) g.add(q / n);
  return Float64Array.from([...g].sort((a, b) => a - b));
}

export { planSign, uGrid };

/** Controls whose basis support meets the u-interval [lo, hi]. */
export function controlsMeeting(S: NurbsSurface, lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < S.u.count; i++) if (S.u.knots[i + 4]! > lo && S.u.knots[i]! < hi) out.push(i);
  return out;
}

/** E rows monotone: in every column with sigma > 0, y_ij strictly decreases in j on the plus half. Returns the count of violations and the worst step. */
export function monotoneRows(B: PlanBuild): {
  violations: number;
  worstStep: number;
  firstX: number;
} {
  const W = B.plan.v;
  const nw = W.count;
  const mid = (nw - 1) / 2;
  let violations = 0;
  let worstStep = Infinity;
  let firstX = NaN;
  for (let i = 0; i < B.plan.u.count; i++) {
    if (!(B.sigma[i]! > 0)) continue;
    for (let j = 0; j < mid; j++) {
      const a = B.plan.cw[4 * (i * nw + j) + 1]!;
      const b = B.plan.cw[4 * (i * nw + j + 1) + 1]!;
      const step = a - b; // E increases: y decreases
      worstStep = Math.min(worstStep, step);
      if (!(step > 0)) {
        violations++;
        firstX = Number.isNaN(firstX) ? B.footX[i]! : Math.min(firstX, B.footX[i]!);
      }
    }
  }
  return { violations, worstStep, firstX };
}

/** Greville abscissa of W control j of the new plan. */
export const wGreville = (B: PlanBuild, j: number): number => grevilleOf(B.plan.v, j);
