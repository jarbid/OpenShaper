// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Study only (docs/design/bottom-features-authoring.md, section 2 and rungs F0, F1): a bottom feature as a depth law
 * along the board times a named profile across, built as an EXACT tensor term on the bottom's net.
 *
 *   term(u, w) = a(u) p(w)           a: cubic B-spline in the fill's own u, its knots a subset of the fill's U knots
 *                                    p: cubic B-spline in w (even about the stringer), its knots its own
 *
 * The term is stored as the two 1-D splines. Its net on the fill is made by exact knot insertion into each 1-D spline
 * (geom's `refineKnots`) and then the outer product of the refined controls: nothing is fitted after the two splines
 * exist. The bottom's w maps y linearly across in the body (clean-ends.md 3.2: y = (1 - 2 w) y_foot(u), x independent
 * of w), so s = |1 - 2 w| is the share of the foot half width and p(w) = p(s) on a profile symmetric about w = 1/2.
 *
 * A "lobe" is a run of simple knots k_0 .. k_{n+3}; the n B-splines whose whole support lies inside it are its FREE
 * controls, every other control of the clamped vector is exactly zero. The function is then C2 and flat (value, slope,
 * curvature zero) at k_0 and k_{n+3}, and n free controls take n + 3 spans. An "open" layout has no lobe: every control
 * is free (the vee, which is nonzero at the foot).
 *
 * `fitLocal` is the one-time conversion's fit (geom's `approximateCurve`, never a solver of its own): the zero spans are
 * held by four point constraints each, which pin the four B-splines of a span exactly; the pinned controls are then set to
 * exact zeros. Nothing here smooths or clamps.
 */
import {
  approximateCurve,
  clampedBasis,
  curvePoint,
  makeCurve,
  makeSurface,
  refineKnots,
} from '@openshaper/geom';
import type { CurveConstraint, NurbsCurve, NurbsSurface } from '@openshaper/geom';
import { LAW_BEND } from './clean-curves';
import { knotsAdded, onKnots } from './convert-features';

/** A clamped cubic knot vector and which of its controls are free. */
export interface LocalLayout {
  readonly knots: Float64Array;
  /** `free[i]`: control i is a free control (otherwise it is exactly zero). */
  readonly free: readonly boolean[];
  /** The spans on which the function is identically zero, as [from, to] knot pairs (distinct knots). */
  readonly zeroSpans: readonly (readonly [number, number])[];
}

/** A 1-D spline of a layout: its controls (exact zeros where not free). */
export interface LocalSpline {
  readonly layout: LocalLayout;
  readonly controls: Float64Array;
}

/** Fractions of a zero span at which the function is held at zero (4 pin the 4 B-splines of the span). */
const PIN_AT: readonly number[] = [0.2, 0.4, 0.6, 0.8];

/** The clamped cubic vector with `lobes` (each a run of at least 5 ascending knots) strictly inside (d, e). */
export function lobedLayout(
  d: number,
  e: number,
  lobes: readonly (readonly number[])[],
): LocalLayout {
  const k: number[] = [d, d, d, d];
  let last = d;
  for (const l of lobes) {
    if (l.length < 5) throw new Error('a lobe needs at least 5 knots (one free control)');
    for (const t of l) {
      if (!(t > last)) throw new Error(`lobe knots must ascend strictly inside (${d}, ${e}): ${t}`);
      k.push(t);
      last = t;
    }
  }
  if (!(e > last)) throw new Error('the domain end must lie beyond the last lobe');
  k.push(e, e, e, e);
  const knots = Float64Array.from(k);
  const inLobe = (a: number, b: number): boolean =>
    lobes.some((l) => l[0]! <= a && b <= l[l.length - 1]!);
  const count = knots.length - 4;
  const free = Array.from({ length: count }, (_, i) => inLobe(knots[i]!, knots[i + 4]!));
  const zeroSpans: [number, number][] = [];
  for (let m = 0; m + 1 < knots.length; m++) {
    const [a, b] = [knots[m]!, knots[m + 1]!];
    if (b > a && !inLobe(a, b)) zeroSpans.push([a, b]);
  }
  return { knots, free, zeroSpans };
}

/** The clamped cubic vector on [d, e] with the given simple interior knots, every control free. */
export function openLayout(d: number, e: number, interior: readonly number[]): LocalLayout {
  const k = [d, d, d, d, ...interior, e, e, e, e];
  for (let i = 4; i < k.length - 4; i++)
    if (!(k[i]! > k[i - 1]! && k[i]! < e))
      throw new Error('interior knots must ascend inside (d, e)');
  const knots = Float64Array.from(k);
  return { knots, free: Array.from({ length: knots.length - 4 }, () => true), zeroSpans: [] };
}

export const freeCount = (l: LocalLayout): number => l.free.filter(Boolean).length;

export function curveOf(s: LocalSpline): NurbsCurve<1> {
  return makeCurve({ dim: 1, basis: clampedBasis(3, s.layout.knots), points: s.controls });
}

/** A spline from the values of its free controls, in index order. */
export function splineOf(layout: LocalLayout, freeValues: readonly number[]): LocalSpline {
  const controls = new Float64Array(layout.free.length);
  let k = 0;
  layout.free.forEach((f, i) => {
    if (f) controls[i] = freeValues[k++] ?? Number.NaN;
  });
  if (k !== freeValues.length)
    throw new Error(`${freeCount(layout)} free controls, ${freeValues.length} given`);
  return { layout, controls };
}

export const evalLocal = (s: LocalSpline, t: number): number => curvePoint(curveOf(s), t) as number;

export interface LocalFit {
  readonly spline: LocalSpline;
  /** Largest |fit - data| over the samples. */
  readonly maxError: number;
  /** Largest |pinned control| before it was set to exact zero (the constraints' own residual). */
  readonly pinResidual: number;
}

/** The one-time fit of `ys` at `ts` on a layout: geom's least squares, the zero spans held exactly. */
export function fitLocal(layout: LocalLayout, ts: Float64Array, ys: Float64Array): LocalFit {
  const constraints: CurveConstraint<1>[] = layout.zeroSpans.flatMap(([a, b]) =>
    PIN_AT.map((f): CurveConstraint<1> => ({ kind: 'point', t: a + f * (b - a), value: 0 })),
  );
  const r = approximateCurve(ys, 1, {
    params: ts,
    knots: layout.knots,
    fairness: { bend: LAW_BEND },
    constraints,
  });
  if (!r.ok) throw new Error(`local fit: ${r.issues.map((i) => i.message).join('; ')}`);
  const c = r.value.curve;
  const controls = new Float64Array(layout.free.length);
  let pinResidual = 0;
  for (let i = 0; i < controls.length; i++) {
    const v = c.cw[2 * i]! / c.cw[2 * i + 1]!;
    if (layout.free[i]) controls[i] = v;
    else pinResidual = Math.max(pinResidual, Math.abs(v));
  }
  const spline = { layout, controls };
  const cu = curveOf(spline);
  let maxError = 0;
  for (let i = 0; i < ts.length; i++)
    maxError = Math.max(maxError, Math.abs((curvePoint(cu, ts[i]!) as number) - ys[i]!));
  return { spline, maxError, pinResidual };
}

/** The multiset union of knot vectors (the larger multiplicity of each value). */
export function knotUnion(...vs: ArrayLike<number>[]): Float64Array {
  const m = new Map<number, number>();
  for (const v of vs) {
    const c = new Map<number, number>();
    for (let i = 0; i < v.length; i++) c.set(v[i]!, (c.get(v[i]!) ?? 0) + 1);
    for (const [k, n] of c) m.set(k, Math.max(m.get(k) ?? 0, n));
  }
  const out: number[] = [];
  for (const k of [...m.keys()].sort((a, b) => a - b))
    for (let i = 0; i < m.get(k)!; i++) out.push(k);
  return Float64Array.from(out);
}

/** `s` refined onto `to` (a superset knot vector), exactly: its controls on the new knots. */
export function refinedControls(s: LocalSpline, to: ArrayLike<number>): Float64Array {
  const add = knotsAdded(s.layout.knots, to);
  const c = add.length > 0 ? refineKnots(curveOf(s), add) : curveOf(s);
  return Float64Array.from({ length: c.basis.count }, (_, i) => c.cw[2 * i]! / c.cw[2 * i + 1]!);
}

export interface FeatureTerm {
  readonly law: LocalSpline;
  readonly profile: LocalSpline;
}

export interface TermNet {
  /** The fill's net on the common knots (x, y, z unchanged by the insertion). */
  readonly B: NurbsSurface;
  /** B plus every term, on the common knots. */
  readonly S: NurbsSurface;
  /** One surface per term: B's plan with the term's z alone. */
  readonly terms: readonly NurbsSurface[];
}

/**
 * The fill plus the exact tensor terms. The fill's U knots must contain each law's knots (a subset, with the same
 * multiplicities); W is refined by the union of each profile's knots (the fill's triple stringer knot is kept).
 */
export function exactTermNet(fill: NurbsSurface, terms: readonly FeatureTerm[]): TermNet {
  const W = knotUnion(fill.v.knots, ...terms.map((t) => t.profile.layout.knots));
  const B = onKnots(fill, fill.u.knots, W);
  const nu = B.u.count;
  const nw = B.v.count;
  const n = nu * nw;
  const xy = new Float64Array(3 * n);
  const zB = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    xy[3 * k] = B.cw[4 * k]! / B.cw[4 * k + 3]!;
    xy[3 * k + 1] = B.cw[4 * k + 1]! / B.cw[4 * k + 3]!;
    zB[k] = B.cw[4 * k + 2]! / B.cw[4 * k + 3]!;
  }
  const zSum = Float64Array.from(zB);
  const each: NurbsSurface[] = [];
  for (const t of terms) {
    const a = refinedControls(t.law, fill.u.knots);
    const p = refinedControls(t.profile, W);
    if (a.length !== nu || p.length !== nw) throw new Error('term knots are not on the common net');
    const pts = Float64Array.from(xy);
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nw; j++) {
        const z = a[i]! * p[j]!;
        zSum[i * nw + j] = zSum[i * nw + j]! + z;
        pts[3 * (i * nw + j) + 2] = z;
      }
    each.push(makeSurface({ u: B.u, v: B.v, points: pts }));
  }
  const pts = Float64Array.from(xy);
  for (let k = 0; k < n; k++) pts[3 * k + 2] = zSum[k]!;
  return { B, S: makeSurface({ u: B.u, v: B.v, points: pts }), terms: each };
}

/** The integral of a clamped cubic B-spline basis function i: (T_{i+4} - T_i) / 4. */
export const basisIntegral = (knots: ArrayLike<number>, i: number): number =>
  (knots[i + 4]! - knots[i]!) / 4;

/** The exact integral of a spline over its domain, from its controls. */
export function splineIntegral(s: LocalSpline): number {
  let v = 0;
  for (let i = 0; i < s.controls.length; i++)
    v += s.controls[i]! * basisIntegral(s.layout.knots, i);
  return v;
}
