// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Study only (docs/design/convert-features.md, rung R6-lite, "Results: broad features"): the broad bottom features (a
 * concave, a vee, two together) as terms B + sum_k diag(a_k) H_k of the bottom's OWN grid, the same method as R1
 * (convert-features.ts: H_k through geom's `fitFill` with homogeneous tie rows, a_k through `depthColumns`), and the
 * measurement of what that costs and how close it is to each feature's closed form.
 *
 * Differences from R1, all stated:
 *   - W is refined as a plain multiple of the base grid's own spans (`refineW`), not over a swept band: the feature is as
 *     wide as the board, so there is no band to sweep.
 *   - A vee is nonzero at the foot (its closed form is 1 at the outline), so its term has NO zero rows: the ring's
 *     tuck lift (Psi of the note, section 2) is not built, so the foot rows are the fit's free rows. A concave keeps the
 *     first three W rows at each foot at zero, as the channels did.
 *   - The verdict is read on the TERM alone (the converted net less B, put back on the authored panel), so that the base
 *     fill's own miss against the panel is not charged to the feature; the total is reported beside it.
 *
 * Nothing here fits or smooths beyond what R1 did: a miss is reported with its numbers.
 */
import { surfaceDerivatives, surfacePoint, refineKnotsSurface } from '@openshaper/geom';
import type { NurbsCurve, NurbsSurface } from '@openshaper/geom';
import { compileRelief } from '../../trim/relief';
import type { BottomFeature } from '../../types';
import { CHANNEL_CRITERION as K, FEATURE_GATE } from './clean-budget';
import { judgeColumn, slopeCurv, stepLinesOf } from './channels-criterion';
import type { ColumnVerdict } from './channels-criterion';
import { fitFill } from './clean-fillfirst2';
import type { Heights } from './clean-heights';
import { depthColumns, featureLaw, onKnots, sumNet } from './convert-features';
import type { FeatureLaw } from './convert-features';
import type { BoardRun } from './clean-run';

/** Insert `factor - 1` equal knots in every distinct W span of [0, 1/2], mirrored (the stringer's triple knot is kept). */
export function refineW(plan: NurbsSurface, factor: number): NurbsSurface {
  if (factor <= 1) return plan;
  const kv = [...new Set(Array.from(plan.v.knots))].filter((t) => t <= 0.5).sort((a, b) => a - b);
  const ins: number[] = [];
  for (let i = 0; i + 1 < kv.length; i++)
    for (let m = 1; m < factor; m++) ins.push(kv[i]! + ((kv[i + 1]! - kv[i]!) * m) / factor);
  const all = [...ins, ...ins.map((t) => 1 - t)].sort((a, b) => a - b);
  return refineKnotsSurface(plan, 'v', all);
}

export interface BroadTerm {
  readonly law: FeatureLaw;
  readonly H: NurbsSurface;
  readonly a: Float64Array;
  readonly lawFit: number;
}

export interface BroadFit {
  readonly S: NurbsSurface;
  readonly B: NurbsSurface;
  readonly terms: readonly BroadTerm[];
  readonly log: string[];
  readonly passes: number;
  readonly ms: number;
}

export interface BroadOptions {
  /** Plain W refinement: multiple of the base grid's spans (1 = the base grid). */
  readonly wFactor: number;
  /** `fitFill`'s own refinement loop (U and W by its residual rule); one feature only. */
  readonly refine: boolean;
  readonly cap: number;
  readonly q: number;
  readonly pad: number;
  /** Zero W rows at each foot for a concave (the vee has none). */
  readonly zeroRows: number;
}

/**
 * The term of each feature: `fitFill` to the feature's own data at its authored peak depth times a C2 taper past the
 * support (as R1's `fitTerm`), on the base plan refined in W by `wFactor`; then B + sum diag(a_k) H_k on the common knots.
 */
export function fitBroad(
  base: Heights,
  O: NurbsCurve<2>,
  features: readonly BottomFeature[],
  halfWidth: (x: number) => number,
  o: BroadOptions,
): BroadFit {
  if (o.refine && features.length > 1) throw new Error('the refinement loop reads one feature');
  const t0 = performance.now();
  const log: string[] = [];
  const plan0 = refineW(base.surface, o.wFactor);
  log.push(
    `plan ${base.surface.u.count} x ${base.surface.v.count} -> ${plan0.u.count} x ${plan0.v.count} (W x${o.wFactor})`,
  );
  let passes = 0;
  const fitted = features.map((f) => {
    const law = featureLaw(f, halfWidth);
    const nz = f.kind === 'concave' ? o.zeroRows : 0;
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
      (l) => log.push(`${f.kind}: ${l}`),
    );
    passes = Math.max(passes, fit.passes.length);
    return { law, H: fit.net };
  });
  const knotsH = fitted[0]!.H;
  const Bn = onKnots(base.surface, knotsH.u.knots, knotsH.v.knots);
  let S = Bn;
  const terms: BroadTerm[] = [];
  for (const { law, H } of fitted) {
    const cols = depthColumns(H.u, O, law);
    S = sumNet(S, H, cols.a);
    terms.push({ law, H, a: cols.a, lawFit: cols.fitMax });
  }
  return { S, B: Bn, terms, log, passes, ms: performance.now() - t0 };
}

/** The distances from the outline (cm) at which the closed form's curvature across jumps, at a column of half width `w`. */
export function edgesOf(f: BottomFeature, w: number): number[] {
  if (f.kind === 'vee') return [(1 - f.stringerRadius) * w];
  if (f.kind === 'concave') {
    const c = f.layout === 'single' ? 0 : f.centre;
    const out = [(1 - (c + f.width)) * w];
    if (c - f.width > 0) out.push((1 - (c - f.width)) * w);
    return out;
  }
  return [];
}

/** The lateral extent (cm, both sides) of the feature's nonzero region at the half width `w`. */
export function extentOf(f: BottomFeature, w: number): number {
  if (f.kind === 'vee') return 2 * w;
  if (f.kind === 'concave') {
    const c = f.layout === 'single' ? 0 : f.centre;
    return 2 * w * (c + f.width - Math.max(0, c - f.width));
  }
  return 0;
}

export interface FeatureRead {
  readonly kind: string;
  readonly peak: number;
  readonly gateLimit: number;
  readonly gateTerm: number;
  readonly gateTermAt: string;
  readonly gateTotal: number;
  readonly baseAlone: number;
  readonly found: number;
  readonly lawFit: number;
  readonly extent: number;
  readonly xPeak: number;
  readonly wControlsAcross: number;
}

export interface BroadRead {
  readonly controls: { u: number; w: number };
  readonly features: FeatureRead[];
  readonly term: Rolled;
  readonly total: Rolled;
  readonly cRefPeak: number;
  readonly flips: { pairs: number; conv: number; orig: number; wrong: number; colsMore: number };
  readonly zeroReach: number;
  readonly spans: { min: number; max: number };
  readonly msJudge: number;
}

/** The criterion's four items rolled up over the columns: worst and the column count over the limit. */
export interface Rolled {
  readonly awayC: number;
  readonly awayCX: number;
  readonly awayCOver: number;
  readonly awayAngle: number;
  readonly awayAngleOver: number;
  readonly zoneAngle: number;
  readonly zoneAngleOver: number;
  readonly zoneHeightMm: number;
  readonly zoneHeightOver: number;
  readonly lobe: number;
  /** B alone against the authored panel outside the zones: worst |c_B - c_panel| (/cm) and its x. */
  readonly baseC: number;
  readonly baseCX: number;
  readonly zoneHalfMax: number;
  readonly strayJumps: number;
  readonly maxGap: number;
}

function roll(vs: readonly { x: number; v: ColumnVerdict }[]): Rolled {
  let awayCX = NaN;
  let awayC = 0;
  let baseC = 0;
  let baseCX = NaN;
  for (const r of vs) {
    if (r.v.awayC > awayC) {
      awayC = r.v.awayC;
      awayCX = r.x;
    }
    if (r.v.baseC > baseC) {
      baseC = r.v.baseC;
      baseCX = r.x;
    }
  }
  const mx = (f: (v: ColumnVerdict) => number): number => Math.max(...vs.map((r) => f(r.v)));
  const over = (f: (v: ColumnVerdict) => number, lim: number): number =>
    vs.filter((r) => f(r.v) > lim).length;
  return {
    awayC,
    awayCX,
    awayCOver: over((v) => v.awayC, K.awayCurvature),
    awayAngle: mx((v) => v.awayAngle),
    awayAngleOver: over((v) => v.awayAngle, K.awaySlopeDegrees),
    zoneAngle: mx((v) => v.zoneAngle),
    zoneAngleOver: over((v) => v.zoneAngle, K.zoneSlopeDegrees),
    zoneHeightMm: 10 * mx((v) => v.zoneHeight),
    zoneHeightOver: over((v) => v.zoneHeight, K.zoneHeightCm),
    lobe: mx((v) => v.zoneLobe),
    baseC,
    baseCX,
    zoneHalfMax: mx((v) => v.zoneHalf),
    strayJumps: vs.reduce((a, r) => a + r.v.strayJumps, 0),
    maxGap: mx((v) => v.maxGap),
  };
}

const nrm = (d: ReturnType<typeof surfaceDerivatives>): [number, number, number] => {
  const nx = d.Su.y * d.Sv.z - d.Su.z * d.Sv.y;
  const ny = d.Su.z * d.Sv.x - d.Su.x * d.Sv.z;
  const nz = d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
  const l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
};

/** The first and last u whose x lies in [x0, x1]. */
export function uSpan(S: NurbsSurface, x0: number, x1: number): [number, number] {
  let [lo, hi] = [Infinity, -Infinity];
  const [a, b] = [S.u.knots[0]!, S.u.knots[S.u.knots.length - 1]!];
  for (let i = 0; i <= 4000; i++) {
    const u = a + ((b - a) * i) / 4000;
    const x = surfacePoint(S, u, 0).x;
    if (x >= x0 && x <= x1) {
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  }
  return [lo, hi];
}

/**
 * The read of one fitted net against the closed form (the authored panel plus the engine's own relief of `features`):
 * the gate per feature over its support, the channel criterion's items per column over the union of the supports (on the
 * term alone and on the total), flips against the closed form, the zero rows' reach, the found peak depth.
 */
export function measureBroad(
  run: BoardRun,
  fit: BroadFit,
  features: readonly BottomFeature[],
  nu = 500,
  nw = 1601,
): BroadRead {
  const S = fit.S;
  const wOf = run.sec.width;
  const relief = compileRelief(features, [wOf, wOf])!;
  const o3 = new Float64Array(3);
  const relZ = (x: number, y: number): number => (relief(x, y, o3), o3[0]!);
  const panel = (x: number, y: number): number => run.sec.height('bottom', x, y);
  const gp = new Float64Array(3);
  const laws = fit.terms.map((t) => t.law);
  const from = Math.min(...laws.map((l) => l.from));
  const to = Math.max(...laws.map((l) => l.to));
  // the gate per feature over its own support (500 columns, 801 samples across the plus half)
  const feats: FeatureRead[] = laws.map((law, k) => {
    const f = features[k]!;
    const [u0, u1] = uSpan(S, law.from, law.to);
    let gT = 0;
    let gTot = 0;
    let gB = 0;
    let found = 0;
    let at = '';
    for (let i = 0; i < 500; i++) {
      const u = u0 + ((u1 - u0) * i) / 499;
      for (let j = 0; j < 801; j++) {
        const w = (0.5 * j) / 800;
        const q = surfacePoint(S, u, w);
        const b = surfacePoint(fit.B, u, w);
        const p = panel(q.x, q.y);
        const o = p + relZ(q.x, q.y);
        const eTerm = Math.abs(q.z - b.z + p - o);
        if (eTerm > gT) [gT, at] = [eTerm, `x ${q.x.toFixed(2)} y ${q.y.toFixed(3)}`];
        gTot = Math.max(gTot, Math.abs(q.z - o));
        gB = Math.max(gB, Math.abs(b.z - p));
        found = Math.max(found, Math.abs(q.z - b.z));
      }
    }
    // the feature's width at its peak: the x of the depth peak, the lateral extent, the W controls across it
    let xPeak = law.from;
    let best = -1;
    for (let i = 0; i <= 2000; i++) {
      const x = law.from + ((law.to - law.from) * i) / 2000;
      if (Math.abs(law.depth(x)) > best) [best, xPeak] = [Math.abs(law.depth(x)), x];
    }
    const wp = wOf(xPeak);
    const extent = extentOf(f, wp);
    const [ua, ub] = uSpan(S, xPeak - 0.5, xPeak + 0.5);
    const uc = 0.5 * (ua + ub);
    const lo = f.kind === 'concave' ? (f.layout === 'single' ? 0 : f.centre - f.width) : 0;
    const hi = f.kind === 'concave' ? (f.layout === 'single' ? 0 : f.centre) + f.width : 1;
    let across = 0;
    const kv = S.v.knots;
    for (let j = 0; j < S.v.count; j++) {
      const g = (kv[j + 1]! + kv[j + 2]! + kv[j + 3]!) / 3;
      if (g > 0.5) continue;
      const u2 = Math.abs(surfacePoint(S, uc, g).y) / wp;
      if (u2 >= Math.max(0, lo) && u2 <= hi) across++;
    }
    return {
      kind: f.kind === 'concave' ? `concave ${f.layout}` : f.kind,
      peak: law.peak,
      gateLimit: Math.min(FEATURE_GATE.share * law.peak, FEATURE_GATE.cm),
      gateTerm: gT,
      gateTermAt: at,
      gateTotal: gTot,
      baseAlone: gB,
      found,
      lawFit: fit.terms[k]!.lawFit,
      extent,
      xPeak,
      wControlsAcross: 2 * across,
    };
  });
  // the criterion, per column over the union of the supports
  const [u0, u1] = uSpan(S, from, to);
  const vTerm: { x: number; v: ColumnVerdict }[] = [];
  const vTot: { x: number; v: ColumnVerdict }[] = [];
  const flips = { pairs: 0, conv: 0, orig: 0, wrong: 0, colsMore: 0 };
  let cRefPeak = 0;
  let zeroReach = -Infinity;
  let spanMin = Infinity;
  let spanMax = 0;
  const t0 = performance.now();
  const concaveNear = Math.min(
    ...features.filter((f) => f.kind === 'concave').flatMap((f) => edgesOf(f, 1)),
    Infinity,
  );
  for (let i = 0; i < nu; i++) {
    const u = u0 + ((u1 - u0) * i) / (nu - 1);
    const ys = new Float64Array(nw);
    const zs = new Float64Array(nw);
    const zt = new Float64Array(nw);
    const os = new Float64Array(nw);
    const zb = new Float64Array(nw);
    const ps = new Float64Array(nw);
    const ds = new Float64Array(nw);
    const ws = new Float64Array(nw);
    let xc = NaN;
    let prevC: [number, number, number] | null = null;
    let prevO: [number, number, number] | null = null;
    let cConv = 0;
    let cOrig = 0;
    for (let j = 0; j < nw; j++) {
      const w = (0.5 * j) / (nw - 1);
      const dv = surfaceDerivatives(S, u, w, 1);
      const q = dv.S;
      ws[j] = w;
      ys[j] = q.y;
      zs[j] = q.z;
      ps[j] = panel(q.x, q.y);
      os[j] = ps[j]! + relZ(q.x, q.y);
      zb[j] = surfacePoint(fit.B, u, w).z;
      zt[j] = zs[j]! - zb[j]! + ps[j]!;
      xc = q.x;
      ds[j] = wOf(q.x) - q.y;
      const nC = nrm(dv);
      run.sec.panel('bottom', q.x, q.y, gp);
      relief(q.x, q.y, o3);
      const gx = gp[1]! + o3[1]!;
      const gy = gp[2]! + o3[2]!;
      const lo2 = Math.hypot(gx, gy, 1);
      const nO: [number, number, number] = [-gx / lo2, -gy / lo2, 1 / lo2];
      if (nC[2] < 0) flips.wrong++;
      if (prevC !== null && prevO !== null) {
        flips.pairs++;
        if (prevC[0] * nC[0] + prevC[1] * nC[1] + prevC[2] * nC[2] < 0) cConv++;
        if (prevO[0] * nO[0] + prevO[1] * nO[1] + prevO[2] * nO[2] < 0) cOrig++;
      }
      prevC = nC;
      prevO = nO;
    }
    flips.conv += cConv;
    flips.orig += cOrig;
    if (cConv > cOrig) flips.colsMore++;
    const wc = wOf(xc);
    const edges = features.flatMap((f) => edgesOf(f, wc));
    const steps = stepLinesOf(S, u, edges, ds, ws, ys, true);
    for (const s of steps) {
      spanMin = Math.min(spanMin, s.span);
      spanMax = Math.max(spanMax, s.span);
    }
    const common = { y: ys, o: os, zB: zb, p: ps, d: ds, dLo: 0, dHi: wc, steps };
    vTot.push({ x: xc, v: judgeColumn({ ...common, z: zs }) });
    vTerm.push({ x: xc, v: judgeColumn({ ...common, z: zt }) });
    const so = slopeCurv(ys, os);
    const sp = slopeCurv(ys, ps);
    for (let k = 1; k + 1 < nw; k++)
      cRefPeak = Math.max(cRefPeak, Math.abs(so.curv[k]! - sp.curv[k]!));
    if (Number.isFinite(concaveNear)) {
      const g2 = (S.v.knots[3]! + S.v.knots[4]! + S.v.knots[5]!) / 3;
      const reach = ys[0]! - surfacePoint(S, u, g2).y;
      zeroReach = Math.max(zeroReach, reach - concaveNear * wc);
    }
  }
  return {
    controls: { u: S.u.count, w: S.v.count },
    features: feats,
    term: roll(vTerm),
    total: roll(vTot),
    cRefPeak,
    flips,
    zeroReach,
    spans: { min: spanMin, max: spanMax },
    msJudge: performance.now() - t0,
  };
}
