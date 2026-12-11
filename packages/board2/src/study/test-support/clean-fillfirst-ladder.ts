// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What rounds/f reads beside rounds/e's `ties: 'g0'` fills (clean-fillfirst.ts): the tail-end ladder's two arms,
 * the slope a plan depth in from an end edge, and the fit error of a slope law at each of agent A's crossings.
 * Reading and test-side construction only: no default path (clean-heights.ts, clean-fills.ts, the ring) is edited.
 *
 * Arm A is the existing option, `HeightsOptions.refine`: knots inserted exactly into the plan, the foot row and the
 * height laws, which `fillOf` fitted on the ring's own U (U0). It adds no height data. Arm B inserts the same
 * knots into the ring band first (exact: the ring is unchanged), so `fillOf` refits every law on the refined U
 * (8 samples per span) and samples the plan's end blends at the finer Greville points.
 */
import { curveDerivatives, refineKnotsSurface, surfacePoint } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import { FILL_REFINE, FILL_REFINE_REACH } from './clean-fills';
import { gradientAt } from './clean-fillfirst';
import type { FootRead, LawFit } from './clean-fillfirst';
import { e2, f } from './clean-gates';
import { heightsOf, refineInsertions } from './clean-heights';
import type { Heights } from './clean-heights';
import type { BoardRun } from './clean-run';

export type Which = 'deck' | 'bottom';

/** Where the foot crosses an authored station's crease (agent A's rounds/a/t1 and t2); `extra` is not in the brief's list. */
export interface Crossing {
  readonly which: Which;
  readonly x: number;
  readonly extra?: true;
}
export const CROSSINGS: Record<string, readonly Crossing[]> = {
  shortboard: [
    { which: 'deck', x: 0.77 },
    { which: 'deck', x: 9.5 },
    { which: 'bottom', x: 33.5 },
    { which: 'bottom', x: 158.7 },
  ],
  funboard: [
    { which: 'bottom', x: 34.3 },
    { which: 'bottom', x: 226.4 },
    { which: 'deck', x: 226.4, extra: true },
    { which: 'deck', x: 0.865, extra: true },
  ],
  longboard: [
    { which: 'bottom', x: 34.2 },
    { which: 'deck', x: 272.15 },
  ],
};

/** Both fills at `ties: 'g0'` with tail refinement factor `factor` (nose as the default), arm A or B (module comment). */
export function ladderFills(run: BoardRun, arm: 'A' | 'B', factor: number): Record<Which, Heights> {
  const O = run.rr.pb.O;
  const reach = FILL_REFINE_REACH;
  const build = (band: BoardRun['band'], w: Which, tail: number): Heights =>
    heightsOf(band, O, {
      ...run.base(w),
      ties: 'g0',
      refine: { factor: { nose: FILL_REFINE.nose, tail }, reach },
    });
  if (arm === 'A')
    return { deck: build(run.band, 'deck', factor), bottom: build(run.band, 'bottom', factor) };
  const F0 = heightsOf(run.band, O, { ...run.base('deck'), ties: 'g0', refine: 'off' });
  const ins = refineInsertions(F0.surface.u, F0.sN, F0.sT, run.half, {
    factor: { nose: 1, tail: factor },
    reach,
  });
  const band = refineKnotsSurface(run.band, 'u', ins);
  return { deck: build(band, 'deck', 1), bottom: build(band, 'bottom', 1) };
}

/**
 * The fill's slope across its foot at s and the panel's, along -n, read `depth` cm (plan) in from the foot point of an end
 * edge: along the u-line at the same w, found by bisection on the plan distance.
 */
export function depthReader(
  run: BoardRun,
  F: Heights,
): (s: number, depth: number) => { fill: number; panel: number } {
  const { sN, sT } = F;
  const G = new Float64Array(3);
  return (s, depth) => {
    const nose = s < sN;
    const w = nose ? (sN - s) / (2 * sN) : (s - sT) / (2 * (1 - sT));
    const u0 = nose ? sN : sT;
    const at = (t: number): number => (nose ? u0 + t : u0 - t);
    const p0 = surfacePoint(F.surface, u0, w);
    let [lo, hi] = [0, 0.5 * (sT - sN)];
    for (let k = 0; k < 50; k++) {
      const m = 0.5 * (lo + hi);
      const p = surfacePoint(F.surface, at(m), w);
      if (Math.hypot(p.x - p0.x, p.y - p0.y) < depth) lo = m;
      else hi = m;
    }
    const q = gradientAt(F.surface, at(0.5 * (lo + hi)), w);
    const t = curveDerivatives(run.rr.pb.O, s, 1)[1]!;
    const l = Math.hypot(t.x, t.y);
    const [nx, ny] = [-t.y / l, t.x / l];
    run.sec.panel(F.which, q.x, q.y, G);
    return { fill: -(q.gx * nx + q.gy * ny), panel: -(G[1]! * nx + G[2]! * ny) };
  };
}

/**
 * The fit error of a law fitted on K to the fill's slope, at each crossing: at the nearest entry and the largest among the
 * side entries whose foot x is within 0.5 cm, against lawFit, tagged with the crossing's distance past the authored
 * stations (positive: the panel is extrapolated there; zero or negative: inside the authored range).
 */
export function crossingScores(
  reads: readonly FootRead[],
  fit: LawFit,
  cross: readonly Crossing[],
  stations: readonly number[],
): string[] {
  const [lo, hi] = [Math.min(...stations), Math.max(...stations)];
  const lawFit = CLEAN_BUDGET.lawFit;
  return cross.map((c) => {
    const tag = `${c.which} x ${c.x}${c.extra === true ? ' (extra)' : ''}`;
    if (fit.error !== undefined) return `${tag}: fit refused`;
    const win = reads.flatMap((r, e) => (Math.abs(r.x - c.x) <= 0.5 ? [e] : []));
    const side = win.filter((e) => reads[e]!.side);
    const idx = side.length > 0 ? side : win;
    if (idx.length === 0) return `${tag}: no entry within 0.5 cm`;
    const near = idx.reduce((a, e) =>
      Math.abs(reads[e]!.x - c.x) < Math.abs(reads[a]!.x - c.x) ? e : a,
    );
    const max = Math.max(...idx.map((e) => fit.err[e]!));
    const past = Math.max(lo - c.x, c.x - hi);
    const station = stations.reduce((a, x) => (Math.abs(x - c.x) < Math.abs(a - c.x) ? x : a));
    const corner = Math.min(...idx.map((e) => reads[e]!.corner));
    return `${tag}: ${past <= 0 ? 'INSIDE' : 'PAST'} the authored range (${f(past, 3)} cm past; nearest station ${f(station, 4)}); on the ${side.length > 0 ? 'side' : 'END'} edge; error at the nearest entry ${e2(fit.err[near]!)} (${f(fit.err[near]! / lawFit, 2)} x lawFit), largest of ${idx.length} entries within 0.5 cm ${e2(max)} (${f(max / lawFit, 2)} x): ${max <= lawFit ? 'met' : 'MISSED'}; nearest fill corner ${f(corner, 2)} cm${corner < CLEAN_BUDGET.cornerZone ? ' (inside cornerZone)' : ''}`;
  });
}
