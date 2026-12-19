// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Study only (docs/design/convert-channel-patch.md, section 4; rung P1): the plan-map inset field E(u, w) with lip laws.
 * Plan only, no heights; nothing here reads the engine's default path (clean-fills.ts is untouched).
 *
 * The map is today's plan (the fill's Coons-corrected net, `heightsOf(...).surface` with z dropped), W refined by the lip
 * knots (and their mirrors) by geom's exact knot insertion: `R`. In a body column i (the end blends' alpha and beta are 0
 * there) today's y control is y_f,i - 2 G_j y_f,i, i.e. E = 2 w y_f. The new net replaces, column by column,
 *
 *   y_ij = sigma_i (y_f,i - L_ij) + (1 - sigma_i) R_y,ij
 *
 * with L_ij the controls of `columnE` (section 4's rule, one column) built from the lip law e_1(u) = d_1(x) - gap(u) fitted
 * onto U by geom's `approximateCurve` (the only fit), and sigma_i a C2 step of the foot's x at the control's Greville
 * abscissa: 1 over the support plus margin, 0 in every column the end blends touch. x is R's. Because the combination is
 * linear in controls, the result is an exact tensor B-spline, C2 in u and w; where sigma_i = 0 the control is R's, bit for bit
 * (0 L + 1 R), which is today's plan on the refined W.
 */
import {
  approximateCurve,
  curvePoint,
  makeSurface,
  refineKnotsSurface,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { bandOf, columnE, grevilleOf, lipWs } from './channel-patch';
import type { Band } from './channel-patch';

/** The C2 quintic ramp from 0 (t <= 0) to 1 (t >= 1). */
export const ramp = (t: number): number =>
  t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (10 - 15 * t + 6 * t * t);

export interface PlanOptions {
  /** Lip distances from the outline (cm), ascending; constant widths and pitch (differences fixed). */
  readonly d: readonly number[];
  /** The lip law's target d_1(x): the distance of lip 1 from the outline at x (cm). Lip k adds d_k - d_1 (parallel). */
  readonly lip1: (x: number) => number;
  /** w of lip 1 and the slope dE/dw on the band (cm per unit w). */
  readonly w1: number;
  readonly slope: number;
  /** The outline's half width at x. */
  readonly halfWidth: (x: number) => number;
  /** sigma is 0 for x <= fall[0], 1 on [plateau[0], plateau[1]], 0 for x >= fall[1] (C2 ramps between). */
  readonly fall: readonly [number, number];
  readonly plateau: readonly [number, number];
  /** Samples of the law fit. */
  readonly samples?: number;
}

export interface PlanBuild {
  /** Today's plan (z = 0) with the lips' knots inserted: the reference. */
  readonly R: NurbsSurface;
  /** The new plan (z = 0). */
  readonly plan: NurbsSurface;
  readonly lips: readonly number[];
  readonly band: Band;
  readonly sigma: Float64Array;
  /** The lip-1 law's controls on U and its fit's largest miss against its target on the samples (cm). */
  readonly e1: Float64Array;
  readonly fitMax: number;
  /** The foot's x and y at each control's Greville abscissa. */
  readonly footX: Float64Array;
  readonly footY: Float64Array;
  /** Per column: whether its controls were E-rule columns (sigma > 0), and the smallest first-band-control value (must be > 0). */
  readonly firstBand: Float64Array;
  readonly lastGap: Float64Array;
}

/** The plan with lip rows (section 4). `plan0` is today's plan (any z); its W is today's. */
export function planWithLips(plan0: NurbsSurface, o: PlanOptions): PlanBuild {
  const lips = lipWs(o.d, o.w1, o.slope);
  const ins = [...lips, ...lips.map((w) => 1 - w)].sort((a, b) => a - b);
  const flat = makeSurface({
    u: plan0.u,
    v: plan0.v,
    points: Float64Array.from({ length: plan0.u.count * plan0.v.count * 3 }, (_, k) =>
      k % 3 === 2
        ? 0
        : plan0.cw[4 * Math.floor(k / 3) + (k % 3)]! / plan0.cw[4 * Math.floor(k / 3) + 3]!,
    ),
  });
  const R = refineKnotsSurface(flat, 'v', ins);
  const U = R.u;
  const W = R.v;
  const [nu, nw] = [U.count, W.count];
  const band = bandOf(W, lips);
  const mid = (nw - 1) / 2;
  const at = (i: number, j: number, a: 0 | 1): number =>
    R.cw[4 * (i * nw + j) + a]! / R.cw[4 * (i * nw + j) + 3]!;
  const footX = Float64Array.from({ length: nu }, (_, i) => surfacePoint(R, grevilleOf(U, i), 0).x);
  const footY = Float64Array.from({ length: nu }, (_, i) => at(i, 0, 1));
  // sigma at each control
  const sigma = Float64Array.from(
    footX,
    (x) =>
      ramp((x - o.fall[0]) / (o.plateau[0] - o.fall[0])) *
      ramp((o.fall[1] - x) / (o.fall[1] - o.plateau[1])),
  );
  // the lip-1 law e_1(u) = d_1(x_f(u)) - gap(u), gap = halfWidth(x_f) - y_f, fitted onto U (geom)
  const [s0, s1] = [U.knots[0]!, U.knots[U.knots.length - 1]!];
  const n = o.samples ?? 6000;
  const ss = Float64Array.from({ length: n }, (_, i) => s0 + ((s1 - s0) * i) / (n - 1));
  const footPoint = (s: number): { x: number; y: number } => {
    const p = surfacePoint(R, s, 0);
    return { x: p.x, y: p.y };
  };
  const target = (s: number): number => {
    const p = footPoint(s);
    return o.lip1(p.x) - (o.halfWidth(p.x) - p.y);
  };
  const vals = Float64Array.from(ss, target);
  const fit = approximateCurve(vals, 1, {
    params: ss,
    knots: U.knots,
    fairness: { bend: 1e-12 },
    constraints: [],
  });
  if (!fit.ok) throw new Error(`lip law: ${fit.issues.map((i) => i.message).join('; ')}`);
  const lawCurve = fit.value.curve;
  let fitMax = 0;
  for (let i = 0; i < n; i += 3)
    fitMax = Math.max(fitMax, Math.abs((curvePoint(lawCurve, ss[i]!) as number) - vals[i]!));
  const e1 = Float64Array.from(
    { length: nu },
    (_, i) => lawCurve.cw[2 * i]! / lawCurve.cw[2 * i + 1]!,
  );

  const pts = new Float64Array(3 * nu * nw);
  const firstBand = new Float64Array(nu).fill(NaN);
  const lastGap = new Float64Array(nu).fill(NaN);
  for (let i = 0; i < nu; i++) {
    const s = sigma[i]!;
    const E = s > 0 ? columnE(W, band, o.w1, o.slope, e1[i]!, footY[i]!) : null;
    if (E !== null) {
      firstBand[i] = E[band.from]!;
      lastGap[i] = footY[i]! - E[band.to]!;
    }
    for (let j = 0; j < nw; j++) {
      const k = 3 * (i * nw + j);
      pts[k] = at(i, j, 0);
      const ry = at(i, j, 1);
      pts[k + 1] = E === null ? ry : s * (footY[i]! - E[j]!) + (1 - s) * ry;
      pts[k + 2] = 0;
    }
  }
  void mid;
  return {
    R,
    plan: makeSurface({ u: U, v: W, points: pts }),
    lips,
    band,
    sigma,
    e1,
    fitMax,
    footX,
    footY,
    firstBand,
    lastGap,
  };
}
