// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Fit a length-wise curve (outline half-width, bottom or deck rocker) to measured points.
 *
 * ## Formulation
 *
 * The curve is a piecewise cubic Bézier y(x). The fit keeps the curve's structure: the
 * same knots, the same x of every knot and handle. Only heights move. Because every x
 * control coordinate is fixed, x(t) on each segment is a fixed polynomial, so a measured
 * point at x lands on a fixed parameter t, and the curve's height there,
 *
 *     y(t) = Σ Bⱼ(t)·yⱼ,   j = 0…3,
 *
 * is LINEAR in the control heights yⱼ. Fitting is therefore a linear least-squares
 * problem: closed form, no iteration, nothing to converge or diverge.
 *
 * Unknowns per knot are its height and its handle SLOPES (handle height = knot height +
 * slope · handle dx), not the handle heights themselves. That is what keeps the curve
 * the way the editor keeps it:
 *   - a continuous knot (collinear handles) shares one slope, so the join stays C1;
 *   - a locked handle keeps its stored direction (its slope is a constant);
 *   - a handle with no x extent (vertical, e.g. at a nose) keeps its height offset from
 *     its knot and moves with it;
 *   - the first and last knot keep their height: the ends are shared with the other
 *     curves (the deck/bottom tip join, the outline tips), and fitting must not break that.
 *
 * ## Strength
 *
 * The objective is  Σ rₖ²  +  μ · Σ (yⱼ − yⱼ⁰)²  over measured points k and control
 * heights j, where yⱼ⁰ are the heights the curve has now (a Tikhonov pull toward the
 * current curve). `strength` ∈ [0, 1] sets μ = κ(1 − strength)/strength, κ = 1 cm²/cm²:
 *   - 0: μ = ∞, the curve is unchanged;
 *   - 1: μ → 0, a pure least-squares fit. With no more free heights than points it passes
 *     through every point (interpolation); with more points it is the best smooth fit and
 *     measurement noise is averaged rather than chased.
 * A tiny floor ridge keeps the problem determined at 1, where a free height with no
 * point near it should stay where it is rather than wander.
 *
 * ## Continuity, ends, failure modes
 *
 * Continuity is exactly that of the input curve (C1 where its knots are continuous, G0
 * at corner knots); no smoothing pass is added. At the ends the heights are pinned, so a
 * point at the very tail or nose cannot move the end: it shows as a residual. The result
 * can overshoot between sparse, inconsistent points (a cubic does that): the report's
 * residuals are measured at the points only, so the caller should look at the curve too.
 * Not handled: a curve that is not single-valued in x (a concave tail outline), reported
 * as `not-single-valued`; points outside the curve's x range, counted as `skipped`.
 */
import { yForX, tForX } from './bezier-curve';
import { splineFromKnots, type Spline } from './bezier-spline';
import { knot, type Knot } from './knot';
import { solveLeastSquares } from './numerics';
import { vec2, type Vec2 } from './vec2';

/** Weight of the pull toward the current curve at strength s: μ = κ(1 − s)/s. */
const KAPPA = 1;
/** Ridge at full strength, so a height no point constrains stays where it is. */
const MU_FLOOR = 1e-9;
/** Handles whose x extent is below this are treated as vertical. */
const VERTICAL = 1e-9;

export interface FitReport {
  /** Points the fit used (inside the curve's x range). */
  readonly used: number;
  /** Points left out: outside the curve's x range. */
  readonly skipped: number;
  /** Root-mean-square and worst |curve − point| over the used points, before and after, cm. */
  readonly rmsBefore: number;
  readonly maxBefore: number;
  readonly rmsAfter: number;
  readonly maxAfter: number;
}

export type FitResult =
  | { readonly ok: true; readonly spline: Spline; readonly report: FitReport }
  | { readonly ok: false; readonly reason: 'not-single-valued' | 'no-points' | 'too-few-knots' };

/** An affine function of the unknowns: c + Σ coef·θ[idx]. */
interface Expr {
  readonly c: number;
  readonly terms: readonly (readonly [number, number])[];
}
const konst = (c: number): Expr => ({ c, terms: [] });
const plus = (a: Expr, b: Expr): Expr => ({ c: a.c + b.c, terms: [...a.terms, ...b.terms] });
const scale = (a: Expr, f: number): Expr => ({
  c: a.c * f,
  terms: a.terms.map(([i, v]) => [i, v * f] as const),
});

/** Whether x is non-decreasing along every segment's control polygon. */
const singleValued = (s: Spline): boolean => {
  for (let i = 0; i < s.knots.length - 1; i++) {
    const p0 = s.knots[i]!.end.x;
    const c1 = s.knots[i]!.tangentToNext.x;
    const c2 = s.knots[i + 1]!.tangentToPrev.x;
    const p3 = s.knots[i + 1]!.end.x;
    const e = 1e-9;
    if (!(p3 > p0 + e) || c1 < p0 - e || c2 < c1 - e || p3 < c2 - e) return false;
  }
  return true;
};

const locate = (s: Spline, x: number): number => {
  let seg = 0;
  for (let i = 0; i < s.curves.length; i++) if (s.knots[i]!.end.x <= x) seg = i;
  return seg;
};

const residuals = (s: Spline, pts: readonly Vec2[]) => {
  let sum = 0;
  let max = 0;
  for (const p of pts) {
    const d = Math.abs(yForX(s.coeffs[locate(s, p.x)]!, p.x) - p.y);
    sum += d * d;
    if (d > max) max = d;
  }
  return { rms: pts.length ? Math.sqrt(sum / pts.length) : 0, max };
};

/**
 * `spline` refit to `points` (x along the curve, y its height; for an outline pass the
 * half-width). `strength` is clamped to [0, 1]; see the module note.
 */
export const fitSplineToPoints = (
  spline: Spline,
  points: readonly Vec2[],
  strength: number,
): FitResult => {
  const knots = spline.knots;
  const n = knots.length;
  if (n < 2) return { ok: false, reason: 'too-few-knots' };
  if (!singleValued(spline)) return { ok: false, reason: 'not-single-valued' };

  const x0 = knots[0]!.end.x;
  const x1 = knots[n - 1]!.end.x;
  const used = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= x0 && p.x <= x1); // prettier-ignore
  if (used.length === 0) return { ok: false, reason: 'no-points' };
  const skipped = points.length - used.length;
  const before = residuals(spline, used);
  const s = Math.min(1, Math.max(0, strength));
  if (s === 0) {
    return { ok: true, spline, report: { used: used.length, skipped, rmsBefore: before.rms, maxBefore: before.max, rmsAfter: before.rms, maxAfter: before.max } }; // prettier-ignore
  }

  // --- unknowns: knot heights (interior) and handle slopes ---
  let unknowns = 0;
  const fresh = (): Expr => ({ c: 0, terms: [[unknowns++, 1]] });
  const endY: Expr[] = [];
  const prevY: Expr[] = [];
  const nextY: Expr[] = [];
  knots.forEach((k, i) => {
    const y = i === 0 || i === n - 1 ? konst(k.end.y) : fresh();
    endY.push(y);
    const dxp = k.tangentToPrev.x - k.end.x;
    const dxn = k.tangentToNext.x - k.end.x;
    const dyp = k.tangentToPrev.y - k.end.y;
    const dyn = k.tangentToNext.y - k.end.y;
    const vertP = Math.abs(dxp) < VERTICAL;
    const vertN = Math.abs(dxn) < VERTICAL;
    const lockP = k.lock?.prev && Math.abs(k.lock.prev.x) > VERTICAL ? k.lock.prev.y / k.lock.prev.x : null; // prettier-ignore
    const lockN = k.lock?.next && Math.abs(k.lock.next.x) > VERTICAL ? k.lock.next.y / k.lock.next.x : null; // prettier-ignore
    const shared =
      k.continuous && !vertP && !vertN && Math.abs(dyp / dxp - dyn / dxn) <= 1e-6 * (1 + Math.abs(dyn / dxn)); // prettier-ignore
    const sharedSlope: Expr | null = shared
      ? lockP !== null || lockN !== null
        ? konst((lockP ?? lockN)!)
        : fresh()
      : null;
    const handle = (vert: boolean, lock: number | null, dx: number, dy: number): Expr => {
      if (vert) return plus(endY[i]!, konst(dy));
      const slope = sharedSlope ?? (lock !== null ? konst(lock) : fresh());
      return plus(endY[i]!, scale(slope, dx));
    };
    prevY.push(handle(vertP, lockP, dxp, dyp));
    nextY.push(handle(vertN, lockN, dxn, dyn));
  });
  if (unknowns === 0) return { ok: false, reason: 'too-few-knots' };

  const dense = (e: Expr): number[] => {
    const row = new Array<number>(unknowns).fill(0);
    for (const [i, v] of e.terms) row[i]! += v;
    return row;
  };

  // --- measured-point rows ---
  const rows: number[][] = [];
  const rhs: number[] = [];
  for (const p of used) {
    const seg = locate(spline, p.x);
    const t = tForX(spline.coeffs[seg]!, p.x);
    const w = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
    const ctrl = [endY[seg]!, nextY[seg]!, prevY[seg + 1]!, endY[seg + 1]!];
    const row = new Array<number>(unknowns).fill(0);
    let c = 0;
    ctrl.forEach((e, j) => {
      c += w[j]! * e.c;
      e.terms.forEach(([i, v]) => (row[i]! += w[j]! * v));
    });
    rows.push(row);
    rhs.push(p.y - c);
  }

  // --- pull toward the current heights ---
  const mu = Math.max(MU_FLOOR, (KAPPA * (1 - s)) / s);
  const sq = Math.sqrt(mu);
  const pulls: [Expr, number][] = [];
  knots.forEach((k, i) => {
    pulls.push([endY[i]!, k.end.y], [prevY[i]!, k.tangentToPrev.y], [nextY[i]!, k.tangentToNext.y]);
  });
  for (const [e, y0] of pulls) {
    if (e.terms.length === 0) continue;
    rows.push(dense(e).map((v) => v * sq));
    rhs.push(sq * (y0 - e.c));
  }

  const sol = solveLeastSquares(rows, rhs);
  if (!sol) return { ok: false, reason: 'no-points' };
  const val = (e: Expr): number => e.terms.reduce((acc, [i, v]) => acc + v * sol.x[i]!, e.c);

  const fitted: Knot[] = knots.map((k, i) => {
    const end = vec2(k.end.x, val(endY[i]!));
    const prev = vec2(k.tangentToPrev.x, val(prevY[i]!));
    const next = vec2(k.tangentToNext.x, val(nextY[i]!));
    return { ...knot(end, prev, next, k.continuous, k.other, k.lock) };
  });
  const out = splineFromKnots(fitted);
  const after = residuals(out, used);
  return {
    ok: true,
    spline: out,
    report: { used: used.length, skipped, rmsBefore: before.rms, maxBefore: before.max, rmsAfter: after.rms, maxAfter: after.max }, // prettier-ignore
  };
};
