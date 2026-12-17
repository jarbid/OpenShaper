// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Study only (docs/design/convert-features.md, section 2 and rung R1): a bottom feature as one term of the bottom net,
 * on the asymmetric board's plus half read as a mirror board.
 *
 *   bottom net = B + diag(a) H
 *
 * B is the feature-free fill (heightsOf, today's). H is the feature's net on the fill's knots U x W, fitted ONCE by
 * `fitFill` (clean-fillfirst2.ts: geom's `prepareFairSolver`, nothing else) to the feature's own shape at its authored
 * peak depth, with the first three W rows at each foot held at zero (the homogeneous tie rows: the fill's G0/G1/G2 ties
 * to the ring are linear and column-wise, so a term that is zero there leaves them as they were). a is the depth law,
 * fitted once by geom's `approximateCurve` on U's own knots. Column i of the term is a_i times column i of H: a definition,
 * not a product of functions; it differs from depth(x) h(u) by a variation-diminishing error that the feature gate reads.
 * Heights only: the plan map's x and y are B's.
 *
 * The relief is read through features.ts (`keyedEvaluator`, `featureDisplacement`), as the note says, never through
 * trim/. Nothing here changes what the engine reads: the code is reached from the study's test only.
 *
 * Not tuned: every knob (the W spacing ladder, `q`, the refinement cap) is an argument of the test, and a miss is reported.
 */
import {
  approximateCurve,
  curvePoint,
  makeSurface,
  refineKnotsSurface,
  surfaceDerivatives,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsCurve, NurbsSurface } from '@openshaper/geom';
import { featureDisplacement, keyedEvaluator } from '../../features';
import type { BottomFeature } from '../../types';
import type { RailsBoard } from '../../trim/board';
import { fitFill } from '../test-support/clean-fillfirst2';
import type { Heights } from '../test-support/clean-heights';

/** The plus half of a two-sided board as a mirror board: the plus outline, rails, station curves and corners, and the features. */
export function mirrorPlusOf(b: RailsBoard, name: string): RailsBoard {
  return {
    ...b,
    meta: { ...b.meta, name },
    symmetry: 'mirror',
    outline: { plus: b.outline.plus },
    corners: { nose: b.corners.nose, tail: b.corners.tail, plus: b.corners.plus },
    rails: { plus: b.rails.plus },
    stations: b.stations.map((s) => ({ id: s.id, x: s.x, plus: s.plus })),
  };
}

/** A feature's depth law over x (cm) and its shape across at unit depth, both through features.ts. */
export interface FeatureLaw {
  readonly feature: BottomFeature;
  readonly from: number;
  readonly to: number;
  readonly peak: number;
  readonly depth: (x: number) => number;
  /** The shape across at unit depth at plan point (x, y): `featureDisplacement(f, 1, |y| / w, w)`. */
  readonly shape: (x: number, y: number) => number;
}

export function featureLaw(
  f: BottomFeature,
  halfWidth: (x: number) => number,
  tip = 1e-6,
): FeatureLaw {
  const ev = keyedEvaluator(f.depth);
  const o = new Float64Array(3);
  const keys = f.depth.keys;
  const depth = (x: number): number => {
    ev(x, o, 0);
    return o[0]!;
  };
  let peak = 0;
  for (let i = 0; i <= 20000; i++) {
    const x = keys[0]!.s + ((keys[keys.length - 1]!.s - keys[0]!.s) * i) / 20000;
    peak = Math.max(peak, Math.abs(depth(x)));
  }
  return {
    feature: f,
    from: keys[0]!.s,
    to: keys[keys.length - 1]!.s,
    peak,
    depth,
    shape: (x, y) => {
      const w = halfWidth(x);
      if (!(w > tip)) return 0;
      return featureDisplacement(f, 1, Math.abs(y) / w, w);
    },
  };
}

/** The multiset difference of two clamped knot vectors: what `to` has that `from` lacks (`from` is a sub-multiset of `to`). */
export function knotsAdded(from: ArrayLike<number>, to: ArrayLike<number>): number[] {
  const count = new Map<number, number>();
  for (let i = 0; i < from.length; i++) count.set(from[i]!, (count.get(from[i]!) ?? 0) + 1);
  const add: number[] = [];
  for (let i = 0; i < to.length; i++) {
    const c = count.get(to[i]!) ?? 0;
    if (c > 0) count.set(to[i]!, c - 1);
    else add.push(to[i]!);
  }
  for (const [k, c] of count)
    if (c > 0) throw new Error(`knotsAdded: ${k} (x${c}) is in the base and not in the term`);
  return add;
}

/** `S` with knots inserted so that its bases are `u` and `v` (exact). */
export function onKnots(S: NurbsSurface, u: ArrayLike<number>, v: ArrayLike<number>): NurbsSurface {
  let r = S;
  const au = knotsAdded(S.u.knots, u);
  const av = knotsAdded(S.v.knots, v);
  if (au.length > 0) r = refineKnotsSurface(r, 'u', au);
  if (av.length > 0) r = refineKnotsSurface(r, 'v', av);
  return r;
}

/** The z of every control of a (non-rational) surface. */
const zOf = (S: NurbsSurface): Float64Array =>
  Float64Array.from(
    { length: S.u.count * S.v.count },
    (_, k) => S.cw[4 * k + 2]! / S.cw[4 * k + 3]!,
  );

/** The sum B + diag(a) H on common knots; x and y are B's. `a` has one entry per column of the common net. */
export function sumNet(B: NurbsSurface, H: NurbsSurface, a: Float64Array): NurbsSurface {
  const n = B.u.count * B.v.count;
  const nw = B.v.count;
  const zb = zOf(B);
  const zh = zOf(H);
  const pts = new Float64Array(3 * n);
  for (let k = 0; k < n; k++)
    pts.set(
      [
        B.cw[4 * k]! / B.cw[4 * k + 3]!,
        B.cw[4 * k + 1]! / B.cw[4 * k + 3]!,
        zb[k]! + a[Math.floor(k / nw)]! * zh[k]!,
      ],
      3 * k,
    );
  return makeSurface({ u: B.u, v: B.v, points: pts });
}

/**
 * The depth law as a column vector on the fill's u basis: a cubic law on `U`'s own knots fitted (geom) to
 * depth(x(s)) / peak at `n` samples of s, x(s) the half outline's x. Returns the controls.
 */
export function depthColumns(
  U: NurbsSurface['u'],
  O: NurbsCurve<2>,
  law: FeatureLaw,
  n = 6000,
): { a: Float64Array; fitMax: number; outside: number } {
  const [s0, s1] = [U.knots[0]!, U.knots[U.knots.length - 1]!];
  const ss = Float64Array.from({ length: n }, (_, i) => s0 + ((s1 - s0) * i) / (n - 1));
  const vals = Float64Array.from(
    ss,
    (s) => law.depth((curvePoint(O, s) as { x: number }).x) / law.peak,
  );
  const r = approximateCurve(vals, 1, {
    params: ss,
    knots: U.knots,
    fairness: { bend: 1e-12 },
    constraints: [],
  });
  if (!r.ok) throw new Error(`depth law: ${r.issues.map((i) => i.message).join('; ')}`);
  const c = r.value.curve;
  let fitMax = 0;
  for (let i = 0; i < n; i += 3)
    fitMax = Math.max(fitMax, Math.abs((curvePoint(c, ss[i]!) as number) - vals[i]!));
  const a = Float64Array.from({ length: c.basis.count }, (_, i) => c.cw[2 * i]! / c.cw[2 * i + 1]!);
  // the law's controls whose columns lie wholly outside the depth's support
  let outside = 0;
  for (let i = 0; i < a.length; i++) {
    const g = (c.basis.knots[i + 1]! + c.basis.knots[i + 2]! + c.basis.knots[i + 3]!) / 3;
    const x = (curvePoint(O, g) as { x: number }).x;
    if (x < law.from - 8 || x > law.to + 8) outside = Math.max(outside, Math.abs(a[i]!));
  }
  return { a, fitMax, outside };
}

export interface FitTermOptions {
  /** The target spacing across (cm of y) of the W knots inserted before the fit, over the band the feature sweeps. */
  readonly spacing: number;
  /** The loop's refinement (`fitFill`): off for the starting net only. */
  readonly refine: boolean;
  /** Controls per direction the loop may grow to, as a multiple of the starting counts. */
  readonly cap: number;
  readonly q: number;
  /** The band (cm from the outline, near edge and far edge) the feature occupies, plus this margin, is the swept band. */
  readonly margin: number;
  /** The taper of the data beyond the support (cm). */
  readonly pad: number;
  /** W rows at each foot held at zero. */
  readonly zeroRows: number;
}

/**
 * The W knots (in [0, 1/2]) to insert so that the plan's y moves at most `spacing` cm between them over [0, wMax], where
 * wMax is the largest w at which a column of the support is still within `band` cm of the outline.
 */
export function sweptKnots(
  plan: NurbsSurface,
  law: FeatureLaw,
  halfWidth: (x: number) => number,
  band: number,
  spacing: number,
): { ins: number[]; wMax: number; dydw: number } {
  const [u0, u1] = [plan.u.knots[0]!, plan.u.knots[plan.u.knots.length - 1]!];
  let wMax = 0;
  let dydw = 0;
  for (let i = 0; i <= 400; i++) {
    const u = u0 + ((u1 - u0) * i) / 400;
    const x = surfacePoint(plan, u, 0).x;
    if (x < law.from - 1 || x > law.to + 1) continue;
    const yOut = halfWidth(x);
    for (let j = 0; j <= 1000; j++) {
      const w = (0.5 * j) / 1000;
      const d = surfaceDerivatives(plan, u, w, 1);
      dydw = Math.max(dydw, Math.abs(d.Sv.y));
      if (yOut - d.S.y <= band) wMax = Math.max(wMax, w);
    }
  }
  const dw = spacing / dydw;
  const ins: number[] = [];
  for (let t = dw; t < Math.min(0.5, wMax); t += dw) ins.push(t);
  return { ins, wMax, dydw };
}

export interface FittedTerm {
  /** The unit-depth-at-peak term: the net of H (heights at the authored peak depth), on the final knots. */
  readonly H: NurbsSurface;
  /** The depth law's controls on the same U (peak 1). */
  readonly a: Float64Array;
  /** B refined onto the same knots plus the term. */
  readonly S: NurbsSurface;
  readonly B: NurbsSurface;
  readonly log: string[];
  readonly lawFit: number;
  readonly lawOutside: number;
  readonly passes: number;
  readonly insertedW: number;
  readonly ms: { fit: number; sum: number };
  readonly wMax: number;
}

export function fitTerm(
  base: Heights,
  O: NurbsCurve<2>,
  law: FeatureLaw,
  halfWidth: (x: number) => number,
  o: FitTermOptions,
): FittedTerm {
  const t0 = performance.now();
  const log: string[] = [];
  const swept = sweptKnots(
    base.surface,
    law,
    halfWidth,
    channelsReach(law.feature) + o.margin,
    o.spacing,
  );
  const insAll = [...swept.ins, ...swept.ins.map((t) => 1 - t)].sort((x, y) => x - y);
  const plan0 = insAll.length > 0 ? refineKnotsSurface(base.surface, 'v', insAll) : base.surface;
  log.push(
    `swept band to w ${swept.wMax.toFixed(4)}, |dy/dw| at most ${swept.dydw.toFixed(2)} cm, spacing ${o.spacing} cm: ${swept.ins.length} W knots per side inserted; the plan ${base.surface.u.count} x ${base.surface.v.count} -> ${plan0.u.count} x ${plan0.v.count}`,
  );
  const nz = o.zeroRows;
  const rows = (plan: NurbsSurface) => {
    const nw = plan.v.count;
    const out = [];
    for (let i = 0; i < plan.u.count; i++)
      for (let j = 0; j < nz; j++)
        out.push({
          kind: 'raw' as const,
          terms: [{ cp: i * nw + j, axis: 2 as const, coeff: 1 }],
          rhs: 0,
        });
    return out;
  };
  // Outside the depth's support nothing in the term matters (a is 0 there) but the solver needs every unknown fixed: the
  // data are the shape times a C2 taper that is 1 on the support and 0 beyond `pad` cm, so they stay smooth and fit exactly.
  const taper = (x: number): number => {
    const d = x < law.from ? law.from - x : x > law.to ? x - law.to : 0;
    const t = Math.min(1, d / o.pad);
    return 1 - t * t * t * (10 - 15 * t + 6 * t * t);
  };
  const fit = fitFill(
    { ...base, surface: plan0 },
    {
      data: (x, y) => law.peak * taper(x) * law.shape(x, y),
      q: o.q,
      window: 1e9,
      cap: o.cap,
      refine: o.refine,
      rows,
    },
    (l) => log.push(l),
  );
  const t1 = performance.now();
  const H = fit.net;
  const Bn = onKnots(base.surface, H.u.knots, H.v.knots);
  const cols = depthColumns(H.u, O, law);
  const S = sumNet(Bn, H, cols.a);
  return {
    H,
    a: cols.a,
    S,
    B: Bn,
    log,
    lawFit: cols.fitMax,
    lawOutside: cols.outside,
    passes: fit.passes.length,
    insertedW: swept.ins.length,
    ms: { fit: t1 - t0, sum: performance.now() - t1 },
    wMax: swept.wMax,
  };
}

/** The far edge of a channels feature from the outline (cm): the last channel's outer edge; 0 for the other kinds. */
export function channelsReach(f: BottomFeature): number {
  return f.kind === 'channels'
    ? f.railInset + f.width / 2 + (f.count - 1) * f.pitch + f.width / 2
    : 0;
}
