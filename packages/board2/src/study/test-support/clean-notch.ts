// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the stage 2 probe "the notch is the fill's own edge" (docs/design/clean-ends.md,
 * section 3.2, notched tails), plan map only: no heights, no solver.
 *
 * On a notched tail the deck (or bottom) fill's tail corners move to the wing tips: the point of
 * each wing-tip fillet (the ring's last `corner` stretch) where the outline's tangent bisects the
 * fillet's turn, found by bisection on the outline `O` as `fillCorners` finds the 45-degree points.
 * The fill's tail edge u = sW is then the ring's foot from the plus wing tip round the notch wall,
 * the crotch (on the stringer, w = 1/2) and back (the mirror), in the ring's K parameter mapped
 * affinely to w. The plan map is today's Coons form at control level (clean-fills.ts `planCtl`):
 * `(1 - w) B+ + w B- + alpha [C_tail(w) - lin] + beta [C_nose(w) - lin]`, alpha and beta today's
 * quintic C2 step on the Greville abscissae of the u basis; only the tail blend's reach `tailReach`
 * varies (the nose keeps `FILL_BLEND`). The map is one polynomial tensor B-spline: C2 in u inside
 * the ring's own knots, C2 in w except at the stringer's triple knot (C0 in parameter, smooth in
 * plan by the mirror) and wherever the ring's foot has its own joints.
 */
import {
  clampedBasis,
  createScratch,
  curveDerivatives,
  DEFAULT_TOLERANCES,
  makeCurve,
  makeSurface,
  refineKnots,
  splitSurface,
  surfaceEvalGridInto,
} from '@openshaper/geom';
import type { ClampedBasis, NurbsCurve, NurbsSurface } from '@openshaper/geom';
import { joinMirror, stretchesOf } from './clean-ends';
import type { HalfLoop } from './clean-ends';
import { FILL_BLEND, fillCorners } from './clean-fills';

/** Today's C2 step (clean-fills.ts): 1 at t <= 0, 0 at t >= 1, the quintic smoothstep reversed. */
const step = (t: number): number =>
  t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * t * (10 - 15 * t + 6 * t * t);

const angleOf = (O: NurbsCurve<2>, s: number): number => {
  const d = curveDerivatives(O, s, 1)[1]!;
  return Math.atan2(d.y, d.x);
};
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The wing-tip corner: s of the bisector point of the plus half's last convex (corner) stretch, and that stretch. */
export function wingCorner(
  O: NurbsCurve<2>,
  half: HalfLoop,
  rule: 'bisector' | 'filletStart' = 'bisector',
): { s: number; s0: number; s1: number; wall: [number, number] } {
  const st = stretchesOf(half);
  let k = -1;
  for (let i = 0; i < st.length; i++) if (st[i]!.kind === 'corner') k = i;
  if (k < 0 || st[k + 1]?.kind !== 'wall') throw new Error('wingCorner: no wing tip before a wall');
  const { s0, s1 } = st[k]!;
  const a0 = angleOf(O, s0);
  const mid = a0 + 0.5 * wrap(angleOf(O, s1) - a0);
  // 'filletStart': the wing-tip fillet's rail end (the whole fillet is then on the tail edge)
  const f = (s: number): number => wrap(angleOf(O, s) - mid);
  let [a, b] = [s0, s1];
  const fa = f(a);
  for (let q = 0; q < 60; q++) {
    const m = 0.5 * (a + b);
    if (f(m) > 0 === fa > 0) a = m;
    else b = m;
  }
  const w = st[k + 1]!;
  return { s: rule === 'filletStart' ? s0 : 0.5 * (a + b), s0, s1, wall: [w.s0, w.s1] };
}

/**
 * The corner read on the fill's own foot: s in [s0, s1] (the wing-tip fillet) where the foot
 * (band row v = vFoot) heads at `heading` radians in plan (bisection, as fillCorners). Each foot
 * then has its own corners.
 */
export function footCorner(
  band: NurbsSurface,
  vFoot: number,
  s0: number,
  s1: number,
  heading: number,
): number {
  const out = new Float64Array(9);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const f = (s: number): number => {
    surfaceEvalGridInto(band, Float64Array.of(s), Float64Array.of(vFoot), 1, out, sc);
    return wrap(Math.atan2(out[4]!, out[3]!) - heading);
  };
  if (f(s0) > 0 === f(s1) > 0)
    throw new Error('footCorner: the foot does not turn through the heading');
  let [a, b] = [s0, s1];
  const fa = f(a);
  for (let q = 0; q < 60; q++) {
    const m = 0.5 * (a + b);
    if (f(m) > 0 === fa > 0) a = m;
    else b = m;
  }
  return 0.5 * (a + b);
}

const mirroredKnots = (half: readonly number[]): number[] => [
  0,
  0,
  0,
  0,
  ...half,
  0.5,
  0.5,
  0.5,
  ...[...half].reverse().map((w) => 1 - w),
  1,
  1,
  1,
  1,
];

/** A curve (3 per control) on knots `from`, refined to `to` (clean-fills.ts `refinedTo`). */
function refinedTo(points: Float64Array, from: number[], to: ClampedBasis): Float64Array {
  const c = makeCurve({ dim: 3, basis: clampedBasis(3, from), points });
  const have = new Map<number, number>();
  for (const k of from) have.set(k, (have.get(k) ?? 0) + 1);
  const add: number[] = [];
  for (const k of to.knots) {
    const n = have.get(k) ?? 0;
    if (n > 0) have.set(k, n - 1);
    else add.push(k);
  }
  if ([...have.values()].some((n) => n > 0)) throw new Error('refinedTo: a knot is missing');
  const r = add.length > 0 ? refineKnots(c, add) : c;
  const out = new Float64Array(3 * to.count);
  for (let i = 0; i < to.count; i++)
    for (let a = 0; a < 3; a++) out[3 * i + a] = r.cw[4 * i + a]! / r.cw[4 * i + 3]!;
  return out;
}

/** A surface's control row at v start or end (3 per u control). */
function footRow(S: NurbsSurface, end: 'start' | 'end'): Float64Array {
  const nu = S.u.count;
  const nv = S.v.count;
  const j = end === 'start' ? 0 : nv - 1;
  const out = new Float64Array(3 * nu);
  for (let i = 0; i < nu; i++) {
    const o = (i * nv + j) * 4;
    for (let a = 0; a < 3; a++) out[3 * i + a] = S.cw[o + a]! / S.cw[o + 3]!;
  }
  return out;
}

export interface NotchMap {
  /** The plan map, z = 0: u in [sN, sW] (K), w in [0, 1]. */
  readonly plan: NurbsSurface;
  readonly sN: number;
  readonly sW: number;
  /** The tail blend's reach (cm of outline). */
  readonly tailReach: number;
}

/**
 * The plan map of the notch-edged fill of `band` (the ring's plus half, v in [1, 3]) on its deck
 * (v = 1) or bottom (v = 3) foot; `sW` the wing-tip corner, `H` the half outline's length (cm).
 */
export function notchPlan(
  band: NurbsSurface,
  O: NurbsCurve<2>,
  which: 'deck' | 'bottom',
  sW: number,
  H: number,
  tailReach: number,
): NotchMap {
  const sN = fillCorners(O)[0];
  const end = which === 'deck' ? 'start' : 'end';
  const [noseP, rest] = splitSurface(band, 'u', sN);
  const [mid, tailP] = splitSurface(rest, 'u', sW);
  const inner = (S: NurbsSurface): number[] => {
    const k = Array.from(S.u.knots);
    return k.slice(4, k.length - 4);
  };
  const tailRaw = inner(tailP).map((k) => (k - sW) / (2 * (1 - sW)));
  const noseRaw = inner(noseP)
    .map((k) => (sN - k) / (2 * sN))
    .reverse();
  const tol = DEFAULT_TOLERANCES.knotRel;
  const ring: number[] = [];
  for (const w of [...tailRaw, ...noseRaw].sort((x, y) => x - y))
    if (ring.length === 0 || w - ring[ring.length - 1]! >= tol) ring.push(w);
  const snap = (w: number): number =>
    ring.reduce((m, k) => (Math.abs(k - w) < Math.abs(m - w) ? k : m));
  const W = clampedBasis(3, mirroredKnots(ring));
  const nw = W.count;
  const rev = (a: Float64Array): Float64Array => {
    const n = a.length / 3;
    const out = new Float64Array(a.length);
    for (let i = 0; i < n; i++) out.set(a.subarray(3 * (n - 1 - i), 3 * (n - i)), 3 * i);
    return out;
  };
  const Ct = refinedTo(footRow(joinMirror(tailP, 'end'), end), mirroredKnots(tailRaw.map(snap)), W);
  const Cn = refinedTo(
    rev(footRow(joinMirror(noseP, 'start'), end)),
    mirroredKnots(noseRaw.map(snap)),
    W,
  );
  const U = mid.u as ClampedBasis;
  const nu = U.count;
  const B = footRow(mid, end);
  const gU = (i: number): number => (U.knots[i + 1]! + U.knots[i + 2]! + U.knots[i + 3]!) / 3;
  const alpha = Float64Array.from({ length: nu }, (_, i) => step(((sW - gU(i)) * H) / tailReach));
  const beta = Float64Array.from({ length: nu }, (_, i) => step(((gU(i) - sN) * H) / FILL_BLEND));
  const P = new Float64Array(nu * nw * 3);
  for (let j = 0; j < nw; j++) {
    const w = (W.knots[j + 1]! + W.knots[j + 2]! + W.knots[j + 3]!) / 3;
    const d = (C: Float64Array, a: number): number =>
      C[3 * j + a]! - (1 - w) * C[a]! - w * C[3 * (nw - 1) + a]!;
    for (let i = 0; i < nu; i++) {
      P[(i * nw + j) * 3] = B[3 * i]! + alpha[i]! * d(Ct, 0) + beta[i]! * d(Cn, 0);
      P[(i * nw + j) * 3 + 1] =
        (1 - 2 * w) * B[3 * i + 1]! + alpha[i]! * d(Ct, 1) + beta[i]! * d(Cn, 1);
    }
  }
  return { plan: makeSurface({ u: U, v: W, points: P }), sN, sW, tailReach };
}
