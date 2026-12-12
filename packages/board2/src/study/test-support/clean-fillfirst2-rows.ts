// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What rung 2a reads beside the fit of clean-fillfirst2.ts (docs/design/clean-ends-spec.md, section 8): row 0 (the mesh
 * rays less the extrapolated panel inside the foot loop), the end edge's point and its inward point on the same iso-w
 * line, and the secant of a fill-less-target error over 0.25 cm in from the edge. Reading only.
 */
import { surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { footReader, footSeries, sAtX } from './clean-fillfirst';
import { uGrid } from './clean-gates';
import type { Heights } from './clean-heights';
import type { BoardRun } from './clean-run';

export type Which = 'deck' | 'bottom';

/** The mesh rays' height of the board's side over a plan point (null where the mesh does not cover it). */
export function raysAt(run: BoardRun, which: Which, x: number, y: number): number | null {
  const r = run.rays().caster?.(x, y);
  return r == null ? null : which === 'deck' ? r.top : r.bottom;
}

/** The authored stations' x range (cm from the tail), the first and the last. */
export const stationRange = (run: BoardRun): [number, number] => {
  const xs = run.board.stations.map((s) => s.x);
  return [Math.min(...xs), Math.max(...xs)];
};

/** One reading of row 0: the largest |rays - panel| in a plan x window inside the foot loop, and where. */
export interface GapRead {
  readonly name: string;
  readonly n: number;
  readonly max: number;
  readonly signed: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Row 0 (spec 8): rays less the extrapolated panel over the fill's plan (`F0.surface`, the plan map: only its x and y are
 * read), per x window. The windows: the tail strip [0, first station), then 1 cm bins inside the authored range, and
 * the nose side likewise. `step` thins the plan lattice; a point the mesh does not cover is counted apart.
 */
export function gapRead(
  run: BoardRun,
  F0: Heights,
  which: Which,
  step = 1500,
  /** Rung 2b-1 (additive): called at every covered plan point with its x, y and rays less panel. */
  visit?: (x: number, y: number, gap: number) => void,
): { reads: GapRead[]; uncovered: number } {
  const [x0, x1] = stationRange(run);
  const bins: [string, number, number][] = [
    ['tail strip', -Infinity, x0],
    ['tail range 1 cm', x0, x0 + 1],
    ['tail range 1-3 cm', x0 + 1, x0 + 3],
    ['nose range 3-1 cm', x1 - 3, x1 - 1],
    ['nose range 1 cm', x1 - 1, x1],
    ['nose strip', x1, Infinity],
  ];
  const acc = bins.map(([name]) => ({ name, n: 0, max: 0, signed: 0, x: NaN, y: NaN }));
  const H = run.heightOf(which);
  const ws = Array.from({ length: 41 }, (_, j) => (0.5 * j) / 40);
  for (let q = 0; q <= 12; q++) ws.push(0.5 * 10 ** (-6 + (5 * q) / 12));
  let uncovered = 0;
  for (const u of uGrid(F0.sN, F0.sT, step))
    for (const w of ws) {
      const p = surfacePoint(F0.surface, u, w);
      const k = bins.findIndex(([, lo, hi]) => p.x >= lo && p.x < hi);
      if (k < 0) continue;
      const r = raysAt(run, which, p.x, p.y);
      if (r === null) {
        uncovered++;
        continue;
      }
      const g = r - H(p.x, p.y);
      visit?.(p.x, p.y, g);
      const a = acc[k]!;
      a.n++;
      if (Math.abs(g) > a.max) Object.assign(a, { max: Math.abs(g), signed: g, x: p.x, y: p.y });
    }
  return { reads: acc, uncovered };
}

/** The end-edge point of the foot at the ring's s on a fill with corners sN, sT: its u, w, and whether it is on the nose edge. */
export function edgeAt(F: Heights, s: number): { u: number; w: number; nose: boolean } {
  const nose = s < F.sN;
  const w = nose ? (F.sN - s) / (2 * F.sN) : (s - F.sT) / (2 * (1 - F.sT));
  return { u: nose ? F.sN : F.sT, w, nose };
}

/** The u on the iso-w line of an end edge at plan distance `depth` in from the edge (bisection, as clean-fillfirst-ladder.ts's depthReader). */
export function inwardU(
  S: NurbsSurface,
  F: Heights,
  e: { u: number; w: number; nose: boolean },
  depth: number,
): number {
  const p0 = surfacePoint(S, e.u, e.w);
  const at = (t: number): number => (e.nose ? e.u + t : e.u - t);
  let [lo, hi] = [0, 0.5 * (F.sT - F.sN)];
  for (let k = 0; k < 50; k++) {
    const m = 0.5 * (lo + hi);
    const p = surfacePoint(S, at(m), e.w);
    if (Math.hypot(p.x - p0.x, p.y - p0.y) < depth) lo = m;
    else hi = m;
  }
  return at(0.5 * (lo + hi));
}

/** The s of the tail foot at x = `xs` (cm) for a fill, via the foot series of clean-fillfirst.ts (null if the foot never reaches it). */
export function footS(run: BoardRun, F: Heights, xs: readonly number[]): (number | null)[] {
  const ser = footSeries(footReader(run, F), run.half, 0.01, Math.max(0, 1 - 8 / run.half));
  return xs.map((x) => sAtX(ser, x));
}

/** The secant slope along -n over `depth` cm of a plan-point function `err` (fill less target): (err at the foot less err `depth` in) / depth. */
export function secantOf(
  S: NurbsSurface,
  F: Heights,
  s: number,
  depth: number,
  err: (x: number, y: number, z: number) => number,
): { edge: number; inner: number; secant: number } {
  const e = edgeAt(F, s);
  const [p0, p1] = [surfacePoint(S, e.u, e.w), surfacePoint(S, inwardU(S, F, e, depth), e.w)];
  const [a, b] = [err(p0.x, p0.y, p0.z), err(p1.x, p1.y, p1.z)];
  return { edge: a, inner: b, secant: (a - b) / depth };
}
