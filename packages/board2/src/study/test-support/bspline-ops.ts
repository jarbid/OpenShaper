// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only B-spline operations the compile study needs and `@openshaper/geom` does not have.
 * Each is built from geom's own operations (Bézier decomposition, knot refinement and removal,
 * curve factories) and the Bernstein product formula, so no basis function or solver is
 * re-implemented. Each is a candidate for geom; `bspline-ops.test.ts` holds each to an oracle.
 *
 * - `chainCurve`: a board chain (a cubic Bézier chain of knots with handles) as one exact
 *   clamped cubic B-spline, optionally with its knot intervals chosen so every smooth knot is
 *   C1, where the chain's own even parameter is only G1 there.
 * - `productCurve`: the product of a scalar B-spline and a B-spline, exactly, as a B-spline of
 *   the summed degree with no more knots than its continuity needs.
 * - `sumCurves`: the sum of B-splines of one dimension, on a common basis.
 * - `hermiteQuintic`: the local C2 quintic of `trim/along.ts` for one scalar, as an exact
 *   degree-5 B-spline with triple interior knots.
 */
import {
  clampedBasis,
  decomposeBezier,
  makeCompatible,
  makeCurve,
  refineKnots,
  removeKnot,
} from '@openshaper/geom';
import type { ClampedBasis, ClampedCurve, Dim } from '@openshaper/geom';
import type { Chain } from '../../types';
import type { Along } from '../../trim/along';

/** Distinct interior knot values of a clamped basis, ascending. */
export function interiorBreaks(b: ClampedBasis): number[] {
  const out: number[] = [];
  const [a, e] = b.domain;
  for (let i = 0; i < b.knots.length; i++) {
    const k = b.knots[i]!;
    if (k > a && k < e && (out.length === 0 || out[out.length - 1] !== k)) out.push(k);
  }
  return out;
}

/** Multiplicity of the knot value `x` in `b`. */
const multiplicity = (b: ClampedBasis, x: number): number => {
  let m = 0;
  for (let i = 0; i < b.knots.length; i++) if (b.knots[i] === x) m++;
  return m;
};

/**
 * Removes every interior knot of `c` as often as the curve allows without moving it (geom's
 * `removeKnot`, which certifies the shape is kept to its point tolerance). A curve assembled
 * from Bézier pieces comes back with the multiplicity its true continuity needs.
 */
export function reduceKnots<D extends Dim>(c: ClampedCurve<D>): ClampedCurve<D> {
  let out = c;
  for (const x of interiorBreaks(c.basis)) {
    const m = multiplicity(out.basis, x);
    if (m > 0) out = removeKnot(out, x, m).curve;
  }
  return out;
}

/** A clamped curve from Bézier pieces of one degree on the breakpoints `breaks` (full-multiplicity knots). */
function fromPieces<D extends Dim>(
  dim: D,
  p: number,
  breaks: readonly number[],
  pieces: readonly number[][],
): ClampedCurve<D> {
  const knots: number[] = [];
  for (let i = 0; i <= p; i++) knots.push(breaks[0]!);
  for (let s = 1; s + 1 < breaks.length; s++) for (let i = 0; i < p; i++) knots.push(breaks[s]!);
  for (let i = 0; i <= p; i++) knots.push(breaks[breaks.length - 1]!);
  const points: number[] = [];
  pieces.forEach((pc, s) => {
    // the first point of every piece after the first is the last of the one before
    const from = s === 0 ? 0 : dim;
    for (let i = from; i < pc.length; i++) points.push(pc[i]!);
  });
  return makeCurve({ dim, basis: clampedBasis(p, knots), points }) as ClampedCurve<D>;
}

/** Euclidean control points of a polynomial Bézier piece, stride `dim`. */
function piecePoints(c: ClampedCurve, dim: number): number[] {
  const h = dim + 1;
  const out: number[] = [];
  for (let i = 0; i < c.basis.count; i++) {
    if (c.cw[i * h + dim] !== 1) throw new Error('study B-spline ops take polynomial curves only');
    for (let d = 0; d < dim; d++) out.push(c.cw[i * h + d]!);
  }
  return out;
}

/** The Bézier pieces of `c` on exactly the breakpoints `breaks` (each of which it gets as a knot). */
function piecesOn(c: ClampedCurve, breaks: readonly number[]): number[][] {
  const have = new Set(interiorBreaks(c.basis));
  const extra = breaks.slice(1, -1).filter((x) => !have.has(x));
  const r = extra.length > 0 ? refineKnots(c, extra) : c;
  return decomposeBezier(r as ClampedCurve).map((pc) => piecePoints(pc, c.dim));
}

const binomial = (n: number, k: number): number => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
};

/**
 * `a(t) · b(t)`, `a` scalar, exactly: both cut into Bézier pieces on the union of their
 * breakpoints, each pair multiplied by the Bernstein product
 * `h_k = Σ_{i+j=k} C(p,i) C(q,j) / C(p+q,k) · a_i · b_j`, the pieces joined with
 * full-multiplicity knots and then every knot the product's continuity does not need removed.
 * Both must be polynomial and share their domain.
 */
export function productCurve<D extends Dim>(
  a: ClampedCurve<1>,
  b: ClampedCurve<D>,
): ClampedCurve<D> {
  const [a0, a1] = a.basis.domain;
  const [b0, b1] = b.basis.domain;
  if (a0 !== b0 || a1 !== b1) throw new Error('productCurve: the domains differ');
  const breaks = [
    ...new Set([a0, a1, ...interiorBreaks(a.basis), ...interiorBreaks(b.basis)]),
  ].sort((x, y) => x - y);
  const pa = piecesOn(a, breaks);
  const pb = piecesOn(b, breaks);
  const p = a.basis.degree;
  const q = b.basis.degree;
  const dim = b.dim;
  const pieces = pa.map((A, s) => {
    const B = pb[s]!;
    const out = new Array<number>((p + q + 1) * dim).fill(0);
    for (let i = 0; i <= p; i++) {
      for (let j = 0; j <= q; j++) {
        const f = (binomial(p, i) * binomial(q, j)) / binomial(p + q, i + j);
        for (let d = 0; d < dim; d++) out[(i + j) * dim + d]! += f * A[i]! * B[j * dim + d]!;
      }
    }
    return out;
  });
  return reduceKnots(fromPieces(dim as D, p + q, breaks, pieces));
}

/** The sum of polynomial curves of one dimension, on the common basis `makeCompatible` gives them. */
export function sumCurves<D extends Dim>(cs: readonly ClampedCurve<D>[]): ClampedCurve<D> {
  const { curves } = makeCompatible(cs);
  const first = curves[0]!;
  const dim = first.dim;
  const h = dim + 1;
  const points = new Float64Array(first.basis.count * dim);
  for (const c of curves) {
    for (let i = 0; i < first.basis.count; i++) {
      for (let d = 0; d < dim; d++) points[i * dim + d]! += c.cw[i * h + d]! / c.cw[i * h + dim]!;
    }
  }
  return makeCurve({ dim, basis: first.basis, points }) as ClampedCurve<D>;
}

/**
 * A board chain as one clamped cubic B-spline in (x, y) of its knots, on [0, 1]. With `c1`
 * false each Bézier segment takes an equal parameter interval, as the chain's own parameter
 * does. With `c1` true the intervals are chosen so that the curve's parameter speed is
 * continuous at every smooth knot (a segment's interval over the next one's is the ratio of the
 * handle lengths either side of the knot), and the knots there are removed to multiplicity 2:
 * the same curve, C1 where it is G1. A corner knot keeps the ratio of the two segments' chords.
 */
export function chainCurve(chain: Chain, c1: boolean): ClampedCurve<2> {
  const k = chain.knots;
  const n = k.length - 1;
  if (n < 1) throw new Error('chainCurve: a chain needs two knots');
  const len = (a: readonly number[], b: readonly number[]): number =>
    Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
  const span = [1];
  for (let s = 1; s < n; s++) {
    const knot = k[s]!;
    const inLen = len(knot.p, knot.in);
    const outLen = len(knot.out, knot.p);
    const ratio =
      c1 && knot.smooth && inLen > 0 && outLen > 0
        ? outLen / inLen
        : len(k[s + 1]!.p, knot.p) / Math.max(len(knot.p, k[s - 1]!.p), Number.MIN_VALUE);
    span.push(c1 ? span[s - 1]! * ratio : 1);
  }
  const total = span.reduce((a, b) => a + b, 0);
  const breaks = [0];
  for (const s of span) breaks.push(breaks[breaks.length - 1]! + s / total);
  breaks[n] = 1;
  const pieces: number[][] = [];
  for (let s = 0; s < n; s++) {
    const a = k[s]!;
    const b = k[s + 1]!;
    pieces.push([a.p[0], a.p[1], a.out[0], a.out[1], b.in[0], b.in[1], b.p[0], b.p[1]]);
  }
  const curve = fromPieces(2 as const, 3, breaks, pieces);
  return c1 ? reduceKnots(curve) : curve;
}

/**
 * Scalar `k` of an `Along` (trim/along.ts) as an exact quintic B-spline in `v = (x − x0) / (xn − x0)`
 * over the stations: per interval the Bézier form of the Hermite quintic with the values,
 * slopes and second derivatives `along` holds at its ends, joined with knots of multiplicity 3
 * (C2), as `alongAt` evaluates it between the end stations.
 */
export function hermiteQuintic(along: Along, k: number): ClampedCurve<1> {
  const xs = along.xs;
  const w = along.width;
  const n = xs.length;
  const x0 = xs[0]!;
  const L = xs[n - 1]! - x0;
  const breaks = Array.from(xs, (x) => (x - x0) / L);
  breaks[n - 1] = 1;
  const pieces: number[][] = [];
  for (let i = 0; i + 1 < n; i++) {
    const h = xs[i + 1]! - xs[i]!;
    const y0 = along.q[i * w + k]!;
    const y1 = along.q[(i + 1) * w + k]!;
    const s0 = along.d[i * w + k]! * h;
    const s1 = along.d[(i + 1) * w + k]! * h;
    const D0 = along.dd[i * w + k]! * h * h;
    const D1 = along.dd[(i + 1) * w + k]! * h * h;
    pieces.push([
      y0,
      y0 + s0 / 5,
      y0 + (2 * s0) / 5 + D0 / 20,
      y1 - (2 * s1) / 5 + D1 / 20,
      y1 - s1 / 5,
      y1,
    ]);
  }
  const curve = fromPieces(1 as const, 5, breaks, pieces);
  // the pieces meet C2 by construction: three of the five knots at each station are not needed
  let out = curve;
  for (const x of breaks.slice(1, -1)) out = removeKnot(out, x, 2).curve;
  return out;
}
