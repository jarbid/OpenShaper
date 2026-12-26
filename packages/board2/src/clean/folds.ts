// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The fold test. A surface folds where its parametrisation turns over: the oriented normal `Su x Sv`
 * changes sense across a line on which it is zero, so on a fine enough grid two neighbouring samples'
 * normals point more than 90 degrees apart. On a panel, which is a height field over the plan, the plan
 * Jacobian must also keep one sign. Samples where `|Su x Sv|` is below `FOLD.pole` (a pole) are skipped
 * and counted.
 *
 * {@link fillFolds} and {@link ringFold} first prove what they can (geom's `regular.ts`) and sample only the
 * rest (docs/design/clean-speed.md).
 */
import { createScratch, surfaceEvalGridInto, unprovenRegular } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, FOLD } from './budget';

/** The fold test's s grid: uniform plus geometric runs toward both tips, ascending. */
export function foldGrid(): Float64Array {
  const s = new Set<number>();
  for (let q = 1; q < 2000; q++) s.add(q / 2000);
  for (let q = 0; q <= 120; q++) {
    const e = 10 ** (-7 + (6 * q) / 120);
    s.add(e);
    s.add(1 - e);
  }
  return Float64Array.from([...s].sort((a, b) => a - b));
}

export interface FoldRange {
  readonly name: string;
  readonly v0: number;
  readonly v1: number;
  /** Expected sign of the plan Jacobian on a panel; 0 for a rail range (not a height field). */
  readonly planSign: -1 | 0 | 1;
}

export interface FoldReading {
  readonly name: string;
  readonly samples: number;
  readonly skipped: number;
  /** Samples whose plan Jacobian has the wrong sign (panels only). */
  readonly planWrong: number;
  /** Neighbouring sample pairs (along s or across v) whose normals are more than 90 degrees apart. */
  readonly flips: number;
  /** Isos (of the grid's s) on which the normal's z part changes sign across the range: the paper's scan. */
  readonly mixedIsos: number;
  /** The fold's reach: the largest s below 0.5 and the smallest s above 0.5 with any finding (NaN: none). */
  readonly noseReach: number;
  readonly tailReach: number;
  /** The stretches of s (runs of neighbouring grid isos) holding a finding. */
  readonly runs: readonly (readonly [number, number])[];
}

/** The fold test on `ranges` of `S` (module comment). */
export function foldScan(
  S: NurbsSurface,
  ranges: readonly FoldRange[],
  us: Float64Array = foldGrid(),
): FoldReading[] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const NV = 121;
  return ranges.map((r) => {
    const vs = Float64Array.from({ length: NV }, (_, j) => r.v0 + ((r.v1 - r.v0) * j) / (NV - 1));
    const out = new Float64Array(us.length * NV * 9);
    surfaceEvalGridInto(S, us, vs, 1, out, sc);
    const nrm = new Float64Array(us.length * NV * 3);
    const ok = new Uint8Array(us.length * NV);
    let skipped = 0;
    let planWrong = 0;
    let flips = 0;
    let mixedIsos = 0;
    let noseReach = NaN;
    let tailReach = NaN;
    const hit = new Uint8Array(us.length);
    const mark = (s: number, i: number): void => {
      hit[i] = 1;
      if (s < 0.5) noseReach = Number.isNaN(noseReach) ? s : Math.max(noseReach, s);
      else tailReach = Number.isNaN(tailReach) ? s : Math.min(tailReach, s);
    };
    for (let i = 0; i < us.length; i++) {
      let pos = 0;
      let neg = 0;
      for (let j = 0; j < NV; j++) {
        const o = (i * NV + j) * 9;
        const ux = out[o + 3]!;
        const uy = out[o + 4]!;
        const uz = out[o + 5]!;
        const vx = out[o + 6]!;
        const vy = out[o + 7]!;
        const vz = out[o + 8]!;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        const k = i * NV + j;
        if (!(l > FOLD.pole)) {
          skipped++;
          continue;
        }
        ok[k] = 1;
        nrm[3 * k] = nx / l;
        nrm[3 * k + 1] = ny / l;
        nrm[3 * k + 2] = nz / l;
        if (nz > 0) pos++;
        else if (nz < 0) neg++;
        if (r.planSign !== 0) {
          // sine of the plan angle between Su and Sv, signed
          const sin = nz / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
          if (sin * r.planSign < -FOLD.planSine) {
            planWrong++;
            mark(us[i]!, i);
          }
        }
      }
      if (r.planSign !== 0 && pos > 0 && neg > 0) mixedIsos++;
      for (let j = 0; j < NV; j++) {
        const k = i * NV + j;
        if (!ok[k]) continue;
        const dot = (m: number): number =>
          nrm[3 * k]! * nrm[3 * m]! +
          nrm[3 * k + 1]! * nrm[3 * m + 1]! +
          nrm[3 * k + 2]! * nrm[3 * m + 2]!;
        if (j > 0 && ok[k - 1] && dot(k - 1) < 0) {
          flips++;
          mark(us[i]!, i);
        }
        if (i > 0 && ok[k - NV] && dot(k - NV) < 0) {
          flips++;
          mark(us[i]!, i);
        }
      }
    }
    const runs: [number, number][] = [];
    for (let i = 0; i < us.length; i++) {
      if (!hit[i]) continue;
      const last = runs[runs.length - 1];
      if (last !== undefined && hit[i - 1]) last[1] = us[i]!;
      else runs.push([us[i]!, us[i]!]);
    }
    return {
      name: r.name,
      runs,
      samples: us.length * NV,
      skipped,
      planWrong,
      flips,
      mixedIsos,
      noseReach,
      tailReach,
    };
  });
}

/** What the fold test found on one fill. */
export interface FillFolds {
  /**
   * Findings that are a fold: samples whose plan Jacobian has the wrong sign anywhere, and normals more
   * than 90 degrees apart outside the corner zones.
   */
  readonly folds: number;
  /**
   * Normal flips within `cornerZone` of a fill corner, reported and not judged: the plan map is singular at
   * the corner itself (180 degrees), so the normal of `Su x Sv` turns through a large angle over a few
   * micrometres there (docs/design/convert-regate.md).
   */
  readonly cornerFlips: number;
  /** The first folded place's s (NaN: none). */
  readonly at: number;
}

/** A fill's samples along s: uniform, with a geometric run toward each corner. */
function fillGrid(a: number, b: number, n = 2000): Float64Array {
  const g = new Set<number>();
  for (let q = 1; q < n; q++) g.add(a + ((b - a) * q) / n);
  for (let q = 0; q <= 120; q++) {
    const e = (b - a) * 10 ** (-7 + (6 * q) / 120);
    g.add(a + e);
    g.add(b - e);
  }
  return Float64Array.from([...g].sort((x, y) => x - y));
}

/**
 * The runs of `us` the fold test still has to sample: those inside the u of a box where `S` is not proved
 * regular (geom's `unprovenRegular`). Everywhere else the proof covers every point, not the samples only.
 */
function openRuns(
  S: NurbsSurface,
  us: Float64Array,
  o: Parameters<typeof unprovenRegular>[1],
): Float64Array[] {
  const spans = unprovenRegular(S, o)
    .map((b): [number, number] => [b.u0, b.u1])
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [a, b] of spans) {
    const last = merged[merged.length - 1];
    if (last !== undefined && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  return merged.map(([a, b]) => us.filter((u) => u >= a && u <= b)).filter((r) => r.length > 0);
}

/**
 * The fold test over a whole fill, u in [sN, sT] and w in [0, 1]; `halfLength` (cm) turns s into distance.
 * A fill is a height field, so it is proved against the vertical, and only what is left (the four corners,
 * where the plan map is singular, and anything folded) is sampled.
 */
export function fillFolds(
  S: NurbsSurface,
  sN: number,
  sT: number,
  halfLength: number,
  planSign: -1 | 1,
): FillFolds {
  const inCorner = (u: number): boolean =>
    Math.min(u - sN, sT - u) * halfLength < CLEAN_BUDGET.cornerZone;
  const range: FoldRange = { name: 'fill', v0: 0, v1: 1, planSign };
  let folds = 0;
  let cornerFlips = 0;
  let at = NaN;
  for (const us of openRuns(S, fillGrid(sN, sT), { direction: { x: 0, y: 0, z: planSign } })) {
    const [corner] = foldScan(S, [range], us.filter(inCorner));
    const [body] = foldScan(
      S,
      [range],
      us.filter((u) => !inCorner(u)),
    );
    folds += body!.flips + body!.planWrong + corner!.planWrong;
    cornerFlips += corner!.flips;
    if (Number.isNaN(at))
      at = (body!.runs[0] ?? (corner!.planWrong > 0 ? corner!.runs[0] : undefined))?.[0] ?? NaN;
  }
  return { folds, cornerFlips, at };
}

/** The fold test over the rail ring or a piece of it, v in [1, 3]: the first folded place's s, or NaN where there is none. */
export function ringFold(band: NurbsSurface): number {
  for (const us of openRuns(band, fillGrid(...band.u.domain), {})) {
    const [r] = foldScan(band, [{ name: 'ring', v0: 1, v1: 3, planSign: 0 }], us);
    if (r!.flips > 0) return r!.runs[0]![0];
  }
  return NaN;
}
