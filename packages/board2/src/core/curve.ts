// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The one kind of curve a board is stored as: the cubic spline with continuous curvature through its points,
 * whose knots are the points (docs/design/core-design.md, 2.1, rules 1 and 2).
 *
 * At a free end the first point after it is no knot ("not a knot"), so the curve is as smooth there as it is
 * between two points, and three free points give a parabola, two a straight line. Everything follows from the
 * points: a point added on the curve leaves it as it was.
 */
import {
  clampedBasis,
  createScratch,
  curveEvalInto,
  makeCurve,
  prepareInterpolation,
} from '@openshaper/geom';
import type { ClampedBasis, ClampedCurve, InterpolationSite } from '@openshaper/geom';
import type { CurvePoints } from './types';

/**
 * How a curve ends: free, level, or straight (no curvature). Mirrored across the stringer, a level end
 * carries on as an even function and a straight one through 0 as an odd one, each with continuous curvature.
 */
export type End = 'free' | 'level' | 'straight';

const ORDER: Record<Exclude<End, 'free'>, 1 | 2> = { level: 1, straight: 2 };

/** The curves through points at the same places: one factoring, a solve for each curve's values. */
export interface CurvesThrough {
  readonly basis: ClampedBasis;
  /** The control values of the curve with these values at the points, and these `slopes` at an end that is `level`. */
  solve(values: ArrayLike<number>, slopes?: readonly [number, number]): Float64Array;
}

/** Curves through points at `at`, ascending. `to`: the last piece carries on past the last point to here. */
export function curvesThrough(
  at: readonly number[],
  ends: readonly [End, End] = ['free', 'free'],
  to = at[at.length - 1]!,
): CurvesThrough {
  const n = at.length;
  const [first, last] = ends;
  const count = n + (first === 'free' ? 0 : 1) + (last === 'free' ? 0 : 1);
  const degree = Math.min(3, count - 1);
  const knots =
    degree < 3 ? [] : at.slice(first === 'free' ? 2 : 1, last === 'free' ? n - 2 : n - 1);
  const basis = clampedBasis(degree, [
    ...Array<number>(degree + 1).fill(at[0]!),
    ...knots,
    ...Array<number>(degree + 1).fill(to),
  ]);
  const sites: InterpolationSite[] = at.map((t) => ({ t, order: 0 }));
  if (last !== 'free') sites.splice(n - 1, 0, { t: at[n - 1]!, order: ORDER[last] });
  if (first !== 'free') sites.splice(1, 0, { t: at[0]!, order: ORDER[first] });
  const it = prepareInterpolation(basis, sites);
  return {
    basis,
    solve(values, slopes = [0, 0]) {
      const all = Array.from(values);
      if (last !== 'free') all.splice(n - 1, 0, slopes[1]);
      if (first !== 'free') all.splice(1, 0, slopes[0]);
      return it.solve(all);
    },
  };
}

/** The curve through `values` at `at`. */
export function curveThrough(
  at: readonly number[],
  values: readonly number[],
  ends?: readonly [End, End],
): ClampedCurve<1> {
  const c = curvesThrough(at, ends);
  return makeCurve({ dim: 1, basis: c.basis, points: c.solve(values) });
}

/** How far along the chords between `points` each of them is. */
export function chordsTo(points: readonly (readonly [x: number, y: number])[]): number[] {
  const at = [0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    at.push(at[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return at;
}

/**
 * The plan curve through `points`, x and y each over the length of the chords between them. A `square` end
 * lies on the stringer and crosses it at a right angle: x is level there and y straight, so that the curve
 * and its mirror are one smooth curve.
 */
export function planThrough(
  points: readonly (readonly [x: number, y: number])[],
  square: readonly [boolean, boolean],
): ClampedCurve<2> {
  const at = chordsTo(points);
  const X = curvesThrough(at, [square[0] ? 'level' : 'free', square[1] ? 'level' : 'free']);
  const Y = curvesThrough(at, [square[0] ? 'straight' : 'free', square[1] ? 'straight' : 'free']);
  return planCurve(X.basis, X.solve(points.map((p) => p[0])), Y.solve(points.map((p) => p[1])));
}

/** The plan curve whose x and y have these controls. */
export function planCurve(basis: ClampedBasis, x: Float64Array, y: Float64Array): ClampedCurve<2> {
  const cw = new Float64Array(2 * x.length);
  for (let i = 0; i < x.length; i++) {
    cw[2 * i] = x[i]!;
    cw[2 * i + 1] = y[i]!;
  }
  return makeCurve({ dim: 2, basis, points: cw });
}

/** A curve read at a place: its value, slope and second derivative into `out`, one number each per axis. */
export type Reader = (t: number, out: Float64Array) => void;

/**
 * Reads `c`; past an end its last piece carries on (an outline may bulge a hair past the tail or the nose).
 *
 * A piece of a cubic is its own Taylor series at its first knot, so its four terms there are all it takes. The last
 * knot has its own too, and so every knot's value is exact. A build reads these curves tens of thousands of times.
 */
export function readerOf(c: ClampedCurve<1 | 2>): Reader {
  const { dim } = c;
  const at = breaksOf(c.basis);
  const last = at.length - 1;
  const size = 4 * dim;
  const terms = new Float64Array(size * (last + 1));
  const sc = createScratch({ maxDegree: 3, maxDerivs: 3 });
  for (let i = 0; i <= last; i++) curveEvalInto(c, at[i]!, 3, terms, size * i, sc);
  // the piece read last: the next place is most often on it or beside it
  let i = 0;
  return (t, out) => {
    while (i > 0 && t < at[i]!) i--;
    while (i < last && t >= at[i + 1]!) i++;
    const h = t - at[i]!;
    for (let a = 0; a < dim; a++) {
      const o = size * i + a;
      const [p, q, r, s] = [terms[o]!, terms[o + dim]!, terms[o + 2 * dim]!, terms[o + 3 * dim]!];
      out[a] = p + h * (q + (h / 2) * (r + (h / 3) * s));
      out[dim + a] = q + h * (r + (h / 2) * s);
      out[2 * dim + a] = r + h * s;
    }
  };
}

/** A stored curve along a board of this length, over x in cm. */
export function alongBoard(points: CurvePoints, length: number): ClampedCurve<1> {
  return curveThrough(
    points.map(([at]) => at * length),
    points.map(([, value]) => value),
  );
}

/** From 0 up to t = 0 to 1 from t = 1 on, with continuous curvature. */
export const ease = (t: number): number =>
  t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (10 - 15 * t + 6 * t * t);
export const easeSlope = (t: number): number => (t <= 0 || t >= 1 ? 0 : 30 * (t * (1 - t)) ** 2);

/** Between two numbers: the one at t = 0, the other at 1. */
export const mix = (a: number, b: number, t: number): number => (1 - t) * a + t * b;

/** The distinct knots of a basis: where its pieces meet. */
export const breaksOf = (b: ClampedBasis): number[] => [...new Set(b.knots)];

/**
 * Where coordinate `axis` of `c` is stationary inside its pieces, ascending: a cubic piece's slope is a
 * parabola, so its places are exact. Between two of them (and the pieces' ends) the coordinate only rises or
 * only falls. `from`, `to`: only those between these two.
 */
export function turnsOf(
  c: ClampedCurve<1 | 2>,
  axis = 0,
  [from, to]: readonly [number, number] = [-Infinity, Infinity],
): number[] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 3 });
  const d = new Float64Array(4 * c.dim);
  const ks = breaksOf(c.basis);
  const out: number[] = [];
  for (let i = 0; i + 1 < ks.length; i++) {
    if (ks[i + 1]! <= from || ks[i]! >= to) continue;
    const h = ks[i + 1]! - ks[i]!;
    curveEvalInto(c, ks[i]!, 3, d, 0, sc);
    const [p, q, r] = [d[c.dim + axis]!, d[2 * c.dim + axis]!, d[3 * c.dim + axis]! / 2];
    // p + q t + r t^2 = 0 for t in (0, h), the larger root first so that neither loses digits
    const D = q * q - 4 * p * r;
    if (!(D >= 0)) continue;
    const m = -0.5 * (q + (q < 0 ? -1 : 1) * Math.sqrt(D));
    const at = [m / r, p / m].filter((t) => t > 0 && t < h).sort((u, v) => u - v);
    out.push(...at.map((t) => ks[i]! + t));
  }
  return out.filter((t) => t > from && t < to);
}

/** The least and the greatest value of `c`, and where. */
export function rangeOf(c: ClampedCurve<1>): {
  readonly least: readonly [at: number, value: number];
  readonly most: readonly [at: number, value: number];
} {
  const read = readerOf(c);
  const d = new Float64Array(3);
  let least: readonly [number, number] = [NaN, Infinity];
  let most: readonly [number, number] = [NaN, -Infinity];
  for (const t of [...breaksOf(c.basis), ...turnsOf(c)]) {
    read(t, d);
    if (d[0]! < least[1]) least = [t, d[0]!];
    if (d[0]! > most[1]) most = [t, d[0]!];
  }
  return { least, most };
}
