// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: knot refinement of a half net by its own fit data (docs/design/compile-study.md,
 * stage 6). Only the fit's data drive it; the held-out points are measured afterwards and never
 * seen here.
 *
 * Each pass fits the net (`fitNet`), then:
 *
 * 1. measures every data point's normal distance to the net (closest point, seeded at the
 *    point's own parameters);
 * 2. fits every data iso alone in the net's v basis (`approximateCurve`, two passes of
 *    parameter correction), which is the floor the across basis allows at that sample;
 * 3. puts each point that misses `share * target` down to its v span when that floor is at
 *    least half its miss, else to its s span, and bisects the spans so marked. An s span is
 *    bisected only if each half keeps at least `minIsos` data isos: the data do not determine
 *    a finer net along s, and the kernel exists only at its loop samples there.
 *
 * It stops when nothing misses, when the net would pass `maxControls`, or when no marked span
 * can be bisected (stalled; the report says which).
 */
import { approximateCurve, curvePoint, projectPointsToSurfaceInto } from '@openshaper/geom';
import type { ClampedBasis, NurbsCurve } from '@openshaper/geom';
import { RANGES } from './fit-layout';
import type { HalfLayout, SiteData } from './fit-layout';
import { evenBreaks, fitNet, sBasis, vBasis } from './fit-net';
import type { Net, NetOptions, Variant } from './fit-net';

export interface RefineOptions {
  readonly variant: Variant;
  readonly features: readonly number[];
  readonly bend: number;
  /** cm. */
  readonly target: number;
  readonly share: number;
  readonly maxControls: number;
  readonly maxPasses: number;
  readonly startS: number;
  readonly startV: readonly number[];
  readonly minIsos: number;
  readonly creases?: NetOptions['creases'];
}

export interface Pass {
  readonly controls: number;
  /** Largest normal distance of a data point to the net (cm). */
  readonly residual: number;
  /** Where it is (x, y, z) and the largest residual outside the outer 5 cm at either end. */
  readonly at: readonly number[];
  readonly bodyResidual: number;
  /** Where that is: x, y, z, s, v. */
  readonly bodyAt: readonly number[];
  readonly fitMs: number;
  readonly sSpans: number;
  readonly vSpans: readonly number[];
}

export interface Refined {
  readonly net: Net;
  readonly opts: NetOptions;
  readonly passes: readonly Pass[];
  readonly why: 'met' | 'budget' | 'stalled' | 'passes';
  /** At the last pass: s spans marked, s spans refused (too few isos), v spans marked, iso fits that failed. */
  readonly marks: readonly number[];
  /** s bisections each across range asked for (its point was the span's worst miss). */
  readonly demand: readonly number[];
}

/** Index of the span of `b`'s distinct breaks `br` holding `t`. */
function spanOf(br: readonly number[], t: number): number {
  let lo = 0;
  let hi = br.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (br[m]! <= t) lo = m;
    else hi = m;
  }
  return lo;
}

const distinct = (b: ClampedBasis): number[] => {
  const out: number[] = [];
  for (const k of b.knots) if (out.length === 0 || k > out[out.length - 1]!) out.push(k);
  return out;
};

/**
 * Refines a net on the data `d` (from `siteData`) from even start spans until it meets `target` (see the module comment).
 */
export function refineNet(layout: HalfLayout, d: SiteData, opts: RefineOptions): Refined {
  const { points, uv, starts } = d;
  let sBreaks = evenBreaks(opts.startS);
  let vFracs = opts.startV.map((n) => evenBreaks(n));
  const passes: Pass[] = [];
  const n = uv.length / 2;
  const isoS: number[] = [];
  // the s of every sample that holds strip data: a finer net along s than these is not determined
  d.full.forEach((f, b) => {
    if (f) isoS.push(uv[2 * starts[b]!]!);
  });
  const mult = opts.variant === 'G1' ? 2 : 1;
  let marks: number[] = [0, 0, 0, 0];
  const demand = [0, 0, 0, 0];
  for (let pass = 0; ; pass++) {
    const no: NetOptions = {
      variant: opts.variant,
      sBreaks,
      features: opts.features,
      vFracs,
      bend: opts.bend,
      ...(opts.creases === undefined ? {} : { creases: opts.creases }),
    };
    const net = fitNet(layout, points, uv, no);
    const S = net.surface;
    const dist = new Float64Array(n);
    const outUV = new Float64Array(2 * n);
    projectPointsToSurfaceInto(S, points, outUV, dist, { seeds: uv });
    let worst = 0;
    let wq = 0;
    let body = 0;
    let bq = 0;
    const kx = layout.kernel.built;
    for (let q = 0; q < n; q++) {
      const d = dist[q]!;
      if (d > worst) {
        worst = d;
        wq = q;
      }
      const x = points[3 * q]!;
      if (x > kx.xiMin + 5 && x < kx.xiMax - 5 && d > body) {
        body = d;
        bq = q;
      }
    }
    const sBr = distinct(S.u as ClampedBasis);
    const vBr = distinct(S.v as ClampedBasis);
    passes.push({
      controls: net.controls,
      residual: worst,
      at: [points[3 * wq]!, points[3 * wq + 1]!, points[3 * wq + 2]!],
      bodyResidual: body,
      bodyAt: [
        points[3 * bq]!,
        points[3 * bq + 1]!,
        points[3 * bq + 2]!,
        uv[2 * bq]!,
        uv[2 * bq + 1]!,
      ],
      fitMs: net.ms,
      sSpans: sBr.length - 1,
      vSpans: vFracs.map((f) => f.length + 1),
    });
    const limit = opts.share * opts.target;
    if (worst <= limit) return { net, opts: no, passes, why: 'met', marks, demand };
    if (pass + 1 >= opts.maxPasses) return { net, opts: no, passes, why: 'passes', marks, demand };
    // across floor per (iso, v span)
    const vBasisNow = vBasis(layout, vFracs, mult);
    const floor = new Float64Array(n);
    let failedIsos = 0;
    for (let b = 0; b + 1 < starts.length; b++) {
      const q0 = starts[b]!;
      const isoLen = starts[b + 1]! - q0;
      const pts = points.subarray(3 * q0, 3 * (q0 + isoLen));
      const ts = new Float64Array(isoLen);
      for (let j = 0; j < isoLen; j++) ts[j] = uv[2 * (q0 + j) + 1]!;
      // a block with the panels only leaves the strips' spans empty: a faint bending term
      // determines them (it does not reach the panel spans' floor measurably)
      const r = approximateCurve(pts, 3, {
        knots: vBasisNow.knots,
        params: ts,
        parameterCorrection: 2,
        ...(d.full[b] === true ? {} : { fairness: { bend: 1e-9 } }),
      });
      if (!r.ok) {
        failedIsos++;
        continue;
      }
      // the curve's error at each point, at its corrected parameter
      const cf = r.value;
      const err = new Float64Array(isoLen);
      const c = cf.curve;
      for (let j = 0; j < isoLen; j++) {
        const t = cf.params[j]!;
        const p = curveAt(c, t);
        err[j] = Math.hypot(p[0]! - pts[3 * j]!, p[1]! - pts[3 * j + 1]!, p[2]! - pts[3 * j + 2]!);
      }
      // the floor of a point is the largest error in its v span on its iso
      const spanMax = new Map<number, number>();
      for (let j = 0; j < isoLen; j++) {
        const sp = spanOf(vBr, ts[j]!);
        spanMax.set(sp, Math.max(spanMax.get(sp) ?? 0, err[j]!));
      }
      for (let j = 0; j < isoLen; j++) floor[q0 + j] = spanMax.get(spanOf(vBr, ts[j]!))!;
    }
    marks = [0, 0, 0, failedIsos];
    const markS = new Set<number>();
    const markV = new Set<number>();
    // which range holds the worst miss of each marked s span
    const spanWorst = new Map<number, [number, number]>();
    for (let q = 0; q < n; q++) {
      if (dist[q]! <= limit) continue;
      if (floor[q]! >= 0.5 * dist[q]!) markV.add(spanOf(vBr, uv[2 * q + 1]!));
      else {
        const sp = spanOf(sBr, uv[2 * q]!);
        markS.add(sp);
        const v = uv[2 * q + 1]!;
        let r = 0;
        while (r + 1 < RANGES && v >= layout.breaks[r + 1]!) r++;
        if (dist[q]! > (spanWorst.get(sp)?.[0] ?? 0)) spanWorst.set(sp, [dist[q]!, r]);
      }
    }
    // bisect: s spans that keep `minIsos` isos in each half
    const nextS = [...sBreaks];
    let did = false;
    for (const sp of markS) {
      const a = sBr[sp]!;
      const b = sBr[sp + 1]!;
      const m = 0.5 * (a + b);
      const left = isoS.filter((s) => s >= a && s < m).length;
      const right = isoS.filter((s) => s >= m && s <= b).length;
      if (left >= opts.minIsos && right >= opts.minIsos) {
        nextS.push(m);
        did = true;
        marks[0]!++;
        demand[spanWorst.get(sp)![1]]!++;
      } else marks[1]!++;
    }
    const nextV = vFracs.map((f) => [...f]);
    for (const sp of markV) {
      const a = vBr[sp]!;
      const b = vBr[sp + 1]!;
      const m = 0.5 * (a + b);
      let r = 0;
      while (r + 1 < RANGES && m >= layout.breaks[r + 1]!) r++;
      nextV[r]!.push((m - layout.breaks[r]!) / layout.widths[r]!);
      did = true;
      marks[2]!++;
    }
    if (!did) return { net, opts: no, passes, why: 'stalled', marks, demand };
    nextS.sort((x, y) => x - y);
    nextV.forEach((f) => f.sort((x, y) => x - y));
    const u = sBasis(nextS, opts.features, mult);
    const v = vBasis(layout, nextV, mult);
    if (u.count * v.count > opts.maxControls)
      return { net, opts: no, passes, why: 'budget', marks, demand };
    sBreaks = nextS;
    vFracs = nextV;
  }
}

/** A curve's point at t. */
function curveAt(c: NurbsCurve<3>, t: number): [number, number, number] {
  const p = curvePoint(c, t);
  return [p.x, p.y, p.z];
}
