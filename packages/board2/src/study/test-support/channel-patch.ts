// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Study only (docs/design/convert-channel-patch.md, sections 3 to 5; rung P0): a channel as its own face. Pure helpers,
 * nothing here fits or smooths anything and nothing reads the engine.
 *
 * - `columnE`: one column's plan inset E(w) as the 59-control (or any odd count) B-spline rule of section 4: C2 with
 *   simple knots, E(0) = 0 at the foot, E linear in w on the lip band (control rows Greville-linear, so one constant
 *   slope across every strip and flat of a group), E(1/2) = the foot's y at the stringer, odd about the stringer.
 * - `cutAtLips`: the exact cut of a bicubic bottom along its lip iso-lines (geom's `splitSurface`).
 * - `stripNet`: a strip face degree-elevated across from 3 to 4 (geom) and the channel's term added on control row 2 only:
 *   z += -(8/3) D a_i, the Bernstein form of -D (1 - t^2)^2 = -(8/3) D B_2^4(s).
 * - closed forms and measurements the P0 test reads.
 */
import {
  clampedBasis,
  elevateDegreeSurface,
  makeSurface,
  splitSurface,
  surfaceControlPoint,
  surfaceDerivatives,
  withSurfaceControlPoints,
  gaussLegendre,
} from '@openshaper/geom';
import type { Basis, NurbsSurface } from '@openshaper/geom';

/** The Greville abscissa of control `i`. */
export const grevilleOf = (b: Basis, i: number): number =>
  (b.knots[i + 1]! + b.knots[i + 2]! + b.knots[i + 3]!) / 3;

/** The knots of the full w basis on [0, 1] from the plus half's interior knots `h` (all < 1/2): 1/2 triple, mirrored. */
export function fullKnots(h: readonly number[]): number[] {
  const up = [...h].sort((a, b) => a - b);
  return [0, 0, 0, 0, ...up, 0.5, 0.5, 0.5, ...[...up].reverse().map((t) => 1 - t), 1, 1, 1, 1];
}

/** w of the lips: lip k lies at distance d[k] from the outline, E linear in w with slope `slope` from lip 1 at `w1`. */
export const lipWs = (d: readonly number[], w1: number, slope: number): number[] =>
  d.map((dk) => w1 + (dk - d[0]!) / slope);

export interface Band {
  /** First and last control of the Greville-linear band (the controls of the spans between the first and last lip). */
  readonly from: number;
  readonly to: number;
  /** The knot indices of the first and last lip. */
  readonly a: number;
  readonly b: number;
}

/** The band of a basis whose lip knots are `lips` (consecutive, simple, no other knot between them). */
export function bandOf(W: Basis, lips: readonly number[]): Band {
  const a = W.knots.indexOf(lips[0]!);
  if (a < 0) throw new Error('bandOf: the first lip is not a knot');
  for (let k = 0; k < lips.length; k++)
    if (W.knots[a + k] !== lips[k]) throw new Error('bandOf: a knot lies between the lips');
  return { from: a - 3, to: a + lips.length - 2, a, b: a + lips.length - 1 };
}

/**
 * One column's E controls (section 4). `e1` is E at lip 1 (the law d_1 - gap), `yc` the foot's y (E at the stringer).
 *   - band controls: e1 + slope (G_j - w1): Greville-linear, so E is exactly linear on the lip band;
 *   - j = 0: 0; outboard j: the straight line from (0, 0) through the first band control;
 *   - inboard j up to the centre: the straight line from the last band control to (1/2, yc);
 *   - j past the centre: 2 yc - the mirrored control (E odd about the stringer).
 * Monotone in j iff the first band control and yc - the last band control are positive.
 */
export function columnE(
  W: Basis,
  band: Band,
  w1: number,
  slope: number,
  e1: number,
  yc: number,
): Float64Array {
  const n = W.count;
  const mid = (n - 1) / 2;
  const g = (j: number): number => grevilleOf(W, j);
  const c = new Float64Array(n);
  for (let j = band.from; j <= band.to; j++) c[j] = e1 + slope * (g(j) - w1);
  for (let j = 1; j < band.from; j++) c[j] = (c[band.from]! * g(j)) / g(band.from);
  const gt = g(band.to);
  for (let j = band.to + 1; j <= mid; j++)
    c[j] = c[band.to]! + ((yc - c[band.to]!) * (g(j) - gt)) / (g(mid) - gt);
  for (let j = mid + 1; j < n; j++) c[j] = 2 * yc - c[n - 1 - j]!;
  return c;
}

/** The faces of the cut, in w order: the outboard face, then strip / flat alternately, then the centre. */
export interface Face {
  readonly kind: 'outboard' | 'strip' | 'flat' | 'centre';
  readonly w0: number;
  readonly w1: number;
  /** The channel's index (strips only). */
  readonly channel?: number;
  readonly surface: NurbsSurface;
}

/** Cuts `B` exactly along the lip iso-lines `lips` (two per channel, ascending). */
export function cutAtLips(B: NurbsSurface, lips: readonly number[]): Face[] {
  const w0 = B.v.knots[0]!;
  const wEnd = B.v.knots[B.v.knots.length - 1]!;
  const out: Face[] = [];
  let rest = B;
  let from = w0;
  lips.forEach((w, k) => {
    const [a, b] = splitSurface(rest, 'v', w);
    out.push(
      k === 0
        ? { kind: 'outboard', w0: from, w1: w, surface: a }
        : k % 2 === 1
          ? { kind: 'strip', w0: from, w1: w, channel: (k - 1) / 2, surface: a }
          : { kind: 'flat', w0: from, w1: w, surface: a },
    );
    rest = b;
    from = w;
  });
  out.push({ kind: 'centre', w0: from, w1: wEnd, surface: rest });
  return out;
}

/** A strip face elevated across from degree 3 to 4 (exact), without the term. */
export const elevatedStrip = (strip: NurbsSurface): NurbsSurface =>
  elevateDegreeSurface(strip, 'v', 1);

/**
 * The strip's net with the channel's term: the elevated base plus -(8/3) D a_i on control row 2 of every column i.
 * `a` has one entry per column of the strip's u basis (the depth law's controls, peak 1).
 */
export function stripNet(strip: NurbsSurface, D: number, a: ArrayLike<number>): NurbsSurface {
  const E = elevatedStrip(strip);
  if (E.v.count !== 5) throw new Error(`stripNet: expected 5 controls across, got ${E.v.count}`);
  const nu = E.u.count;
  const pts = new Float64Array(3 * nu);
  const idx = new Float64Array(nu);
  for (let i = 0; i < nu; i++) {
    const p = surfaceControlPoint(E, i, 2);
    pts.set([p.x, p.y, p.z - (8 / 3) * D * a[i]!], 3 * i);
    idx[i] = i * 5 + 2;
  }
  return withSurfaceControlPoints(E, pts, idx);
}

/** The channel's profile at t in [-1, 1]: f(t) / D for the authored f = -D (1 - t^2)^2. */
export const profile = (t: number): number => -((1 - t * t) * (1 - t * t));
/** Its first derivative in t. */
export const profileT = (t: number): number => 4 * t * (1 - t * t);

/** The distinct knots of a basis, ascending. */
export const spansOf = (b: Basis): number[] =>
  [...new Set(Array.from(b.knots))].sort((x, y) => x - y);

/**
 * The integral over a face of `f(u, v) |det plan Jacobian|` du dv by Gauss-Legendre per knot span of both directions
 * (exact for the polynomial integrands P0 uses at `n` points per span when degree <= 2 n - 1).
 */
export function integrateFace(
  plan: NurbsSurface,
  f: (u: number, v: number) => number,
  n: number,
): number {
  const gl = gaussLegendre(n);
  const us = spansOf(plan.u);
  const vs = spansOf(plan.v);
  let sum = 0;
  for (let i = 0; i + 1 < us.length; i++)
    for (let j = 0; j + 1 < vs.length; j++) {
      const [ua, ub, va, vb] = [us[i]!, us[i + 1]!, vs[j]!, vs[j + 1]!];
      for (let p = 0; p < n; p++)
        for (let q = 0; q < n; q++) {
          const u = 0.5 * (ua + ub) + 0.5 * (ub - ua) * gl.nodes[p]!;
          const v = 0.5 * (va + vb) + 0.5 * (vb - va) * gl.nodes[q]!;
          const d = surfaceDerivatives(plan, u, v, 1);
          const det = Math.abs(d.Su.x * d.Sv.y - d.Su.y * d.Sv.x);
          sum += 0.25 * (ub - ua) * (vb - va) * gl.weights[p]! * gl.weights[q]! * det * f(u, v);
        }
    }
  return sum;
}

/** The integral of a B-spline law with controls `a` on `U`: sum a_i (t_{i+p+1} - t_i) / (p + 1) (closed form). */
export function lawIntegral(U: Basis, a: ArrayLike<number>): number {
  const p = U.degree;
  let s = 0;
  for (let i = 0; i < U.count; i++) s += (a[i]! * (U.knots[i + p + 1]! - U.knots[i]!)) / (p + 1);
  return s;
}

/** A clamped cubic basis on [0, L] with interior knots at the given positions. */
export const cubicBasis = (L: number, interior: readonly number[]): Basis =>
  clampedBasis(3, [0, 0, 0, 0, ...interior, L, L, L, L]);

/** A surface from a u-major list of (x, y, z) controls on two bases. */
export const netOf = (u: Basis, v: Basis, points: Float64Array): NurbsSurface =>
  makeSurface({ u, v, points });
