// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Study only (docs/design/convert-decisions-1.md, sections A and D; rung R1c): the channel criterion, judged per column
 * across the feature band. A column is sampled across (y, converted z, original z, ...); the converted bottom and the
 * closed form (the authored panel plus the relief) are read by the SAME 3-point formulas for slope and curvature, so the
 * sampling cancels; `c_ref` is the closed form's curvature along the same path.
 *
 * Nothing here fits or smooths anything: it reads samples. The constants are `CHANNEL_CRITERION`.
 */
import { surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CHANNEL_CRITERION as K } from './clean-budget';

const DEG = 180 / Math.PI;

/** Slope dz/dy and curvature d2z/dy2 of a sampled column by 3-point differences on the (non-uniform) samples; NaN at the ends. */
export function slopeCurv(
  y: ArrayLike<number>,
  z: ArrayLike<number>,
): { slope: Float64Array; curv: Float64Array } {
  const n = y.length;
  const slope = new Float64Array(n).fill(NaN);
  const curv = new Float64Array(n).fill(NaN);
  for (let k = 1; k + 1 < n; k++) {
    const ax = y[k]! - y[k - 1]!;
    const bx = y[k + 1]! - y[k]!;
    slope[k] = (z[k + 1]! - z[k - 1]!) / (ax + bx);
    curv[k] = ((z[k + 1]! - z[k]!) / bx - (z[k]! - z[k - 1]!) / ax) / (0.5 * (ax + bx));
  }
  return { slope, curv };
}

/** One line across a column where the closed form's curvature jumps. */
export interface StepLine {
  /** y of the line on this column (the crossing of the edge distance, interpolated between samples). */
  readonly y: number;
  /** The local W span there, in cm of y (the knot interval of S's W basis that holds the line). */
  readonly span: number;
}

/**
 * The step lines of a column: `d` is the distance of each sample from the outline (cm), and `edges` the distances at which
 * the closed form's curvature jumps (a channel's two edges: its offset from the outline less and plus half its width).
 */
export function stepLinesOf(
  S: NurbsSurface,
  u: number,
  edges: readonly number[],
  d: ArrayLike<number>,
  w: ArrayLike<number>,
  y: ArrayLike<number>,
  nominal = true,
): StepLine[] {
  const out: StepLine[] = [];
  const kv = S.v.knots;
  for (const e of edges) {
    for (let j = 0; j + 1 < d.length; j++) {
      const a = d[j]! - e;
      const b = d[j + 1]! - e;
      if (a * b > 0 || a === b) continue;
      const t = a / (a - b);
      const wc = w[j]! + t * (w[j + 1]! - w[j]!);
      let i = 0;
      while (i + 2 < kv.length && kv[i + 1]! <= wc) i++;
      const ySpan = (a: number, b: number): number =>
        Math.abs(surfacePoint(S, u, kv[b]!).y - surfacePoint(S, u, kv[a]!).y);
      let span = ySpan(i, i + 1);
      // `nominal`: the largest of the line's interval and its two neighbours, so that a sliver interval (a base knot
      // lying next to an inserted one) does not shrink the zone
      if (nominal) {
        if (i > 0) span = Math.max(span, ySpan(i - 1, i));
        if (i + 2 < kv.length) span = Math.max(span, ySpan(i + 1, i + 2));
      }
      out.push({ y: y[j]! + t * (y[j + 1]! - y[j]!), span });
      break;
    }
  }
  return out;
}

export interface ColumnInput {
  readonly y: Float64Array;
  /** Converted bottom, closed form (panel plus relief), the feature-free fill B, and the authored panel, at the samples. */
  readonly z: Float64Array;
  readonly o: Float64Array;
  readonly zB: Float64Array;
  readonly p: Float64Array;
  /** Distance of each sample from the outline. */
  readonly d: Float64Array;
  /** The band the criterion reads: d from `dLo` to `dHi`. */
  readonly dLo: number;
  readonly dHi: number;
  readonly steps: readonly StepLine[];
}

export interface ColumnVerdict {
  /** Outside every zone: largest |c - c_ref| (1/cm) and its distance from the outline. */
  readonly awayC: number;
  readonly awayCAt: number;
  /** Outside every zone: largest angle between the slopes (degrees) and its distance from the outline. */
  readonly awayAngle: number;
  readonly awayAngleAt: number;
  /** Inside a zone: largest slope angle (degrees), and the height wiggle (cm, the deviation less its straight trend across the zone). */
  readonly zoneAngle: number;
  readonly zoneHeight: number;
  /** Inside a zone: largest |c - c_ref| at least half a span from the line (the lobe), and the largest of all of them. */
  readonly zoneLobe: number;
  readonly zoneCurvAll: number;
  /** Farthest distance from the nearest step line (cm) at which |c - c_ref| exceeds the away limit. */
  readonly reach: number;
  /** The widest zone half-width of the column (cm). */
  readonly zoneHalf: number;
  /** B alone against the authored panel, outside the zones: largest |c_B - c_panel|. */
  readonly baseC: number;
  /** Distance from the outline of the worst |c_B - c_panel|. */
  readonly baseCAt: number;
  /** Closed-form curvature jumps (more than 3 /cm between neighbours) that lie more than 2 samples from an analytic step line. */
  readonly strayJumps: number;
  /** Largest sample spacing inside the band (cm of y). */
  readonly maxGap: number;
  readonly nAway: number;
  readonly nZone: number;
  /** The same away-zone maxima for the term alone: (converted - B) against the closed form's relief (1/cm, degrees), and the zone slope. */
  readonly awayCTerm: number;
  readonly awayAngleTerm: number;
  readonly zoneAngleTerm: number;
}

export function judgeColumn(c: ColumnInput): ColumnVerdict {
  const n = c.y.length;
  const sc = slopeCurv(c.y, c.z);
  const so = slopeCurv(c.y, c.o);
  const sb = slopeCurv(c.y, c.zB);
  const sp = slopeCurv(c.y, c.p);
  const e = Float64Array.from(c.z, (v, k) => v - c.o[k]!);
  const st = slopeCurv(
    c.y,
    Float64Array.from(c.z, (v, k) => v - c.zB[k]!),
  );
  const sr = slopeCurv(
    c.y,
    Float64Array.from(c.o, (v, k) => v - c.p[k]!),
  );
  let awayCTerm = 0;
  let awayAngleTerm = 0;
  let zoneAngleTerm = 0;
  // nearest step line of each sample, and whether the sample is inside that line's zone
  const near = new Float64Array(n).fill(Infinity);
  const zone = new Uint8Array(n);
  const inBand = new Uint8Array(n);
  let maxGap = 0;
  for (let k = 0; k < n; k++) {
    if (c.d[k]! < c.dLo || c.d[k]! > c.dHi) continue;
    inBand[k] = 1;
    if (k > 0 && inBand[k - 1] === 1) maxGap = Math.max(maxGap, Math.abs(c.y[k]! - c.y[k - 1]!));
    for (const s of c.steps) {
      const dist = Math.abs(c.y[k]! - s.y);
      near[k] = Math.min(near[k]!, dist);
      if (dist <= K.zoneSpans * s.span) zone[k] = 1;
    }
  }
  let awayC = 0;
  let awayCAt = NaN;
  let awayAngle = 0;
  let awayAngleAt = NaN;
  let zoneAngle = 0;
  let zoneLobe = 0;
  let zoneCurvAll = 0;
  let reach = 0;
  let baseC = 0;
  let baseCAt = NaN;
  let nAway = 0;
  let nZone = 0;
  let strayJumps = 0;
  const halfSpan = (k: number): number => {
    let s = Infinity;
    for (const st of c.steps)
      if (Math.abs(c.y[k]! - st.y) <= K.zoneSpans * st.span) s = Math.min(s, 0.5 * st.span);
    return s;
  };
  for (let k = 1; k + 1 < n; k++) {
    if (inBand[k] !== 1) continue;
    const dc = Math.abs(sc.curv[k]! - so.curv[k]!);
    const da = Math.abs(Math.atan(sc.slope[k]!) - Math.atan(so.slope[k]!)) * DEG;
    const dct = Math.abs(st.curv[k]! - sr.curv[k]!);
    const dat = Math.abs(Math.atan(st.slope[k]!) - Math.atan(sr.slope[k]!)) * DEG;
    if (zone[k] === 1) zoneAngleTerm = Math.max(zoneAngleTerm, dat);
    else {
      awayCTerm = Math.max(awayCTerm, dct);
      awayAngleTerm = Math.max(awayAngleTerm, dat);
    }
    if (dc > K.awayCurvature) reach = Math.max(reach, near[k]!);
    if (zone[k] === 1) {
      nZone++;
      zoneAngle = Math.max(zoneAngle, da);
      zoneCurvAll = Math.max(zoneCurvAll, dc);
      if (near[k]! >= halfSpan(k)) zoneLobe = Math.max(zoneLobe, dc);
    } else {
      nAway++;
      if (dc > awayC) [awayC, awayCAt] = [dc, c.d[k]!];
      if (da > awayAngle) [awayAngle, awayAngleAt] = [da, c.d[k]!];
      const bc = Math.abs(sb.curv[k]! - sp.curv[k]!);
      if (bc > baseC) [baseC, baseCAt] = [bc, c.d[k]!];
    }
    if (k + 2 < n && inBand[k + 1] === 1 && Math.abs(so.curv[k + 1]! - so.curv[k]!) > 3) {
      const at = 0.5 * (c.y[k]! + c.y[k + 1]!);
      const gap = Math.abs(c.y[k + 1]! - c.y[k]!);
      if (!c.steps.some((s) => Math.abs(s.y - at) <= 2 * gap)) strayJumps++;
    }
  }
  // the height wiggle: within each run of zone samples, the deviation less its straight trend between the samples that bound the run
  let zoneHeight = 0;
  for (let k = 0; k < n; k++) {
    if (zone[k] !== 1 || (k > 0 && zone[k - 1] === 1)) continue;
    let b = k;
    while (b + 1 < n && zone[b + 1] === 1) b++;
    const lo = k > 0 && inBand[k - 1] === 1 ? k - 1 : k;
    const hi = b + 1 < n && inBand[b + 1] === 1 ? b + 1 : b;
    for (let j = k; j <= b; j++) {
      const t = hi === lo ? 0 : (c.y[j]! - c.y[lo]!) / (c.y[hi]! - c.y[lo]!);
      zoneHeight = Math.max(zoneHeight, Math.abs(e[j]! - (e[lo]! + t * (e[hi]! - e[lo]!))));
    }
  }
  let zoneHalf = 0;
  for (const s of c.steps) zoneHalf = Math.max(zoneHalf, K.zoneSpans * s.span);
  return {
    awayC,
    awayCAt,
    awayAngle,
    awayAngleAt,
    zoneAngle,
    zoneHeight,
    zoneLobe,
    zoneCurvAll,
    reach,
    zoneHalf,
    baseC,
    baseCAt,
    strayJumps,
    maxGap,
    nAway,
    nZone,
    awayCTerm,
    awayAngleTerm,
    zoneAngleTerm,
  };
}
