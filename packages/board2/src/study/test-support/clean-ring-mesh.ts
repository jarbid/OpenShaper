// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the ring against today's view mesh, both ways (moved unchanged out of clean-ends.measure.test.ts so
 * that the conversion report, study/test-support/convert-report.ts, reads the same code): a grid on the ring's band, its
 * distance to the mesh, and the mesh's vertices projected onto the band.
 */
import { curvePoint, projectPointsToSurfaceInto, surfacePoint } from '@openshaper/geom';
import type { NurbsCurve, NurbsSurface } from '@openshaper/geom';
import type { HalfLoop } from './clean-ends';
import type { ProbeBase } from './clean-assemble';
import type { Kernel } from './strip';

/** A law's value at s. */
export const lawValue = (c: NurbsCurve<1>, s: number): number => curvePoint(c, s) as number;

/** `A` on a grid over u in `[u0, u1]`, v in [1, 3]: its points, and their (u, v) as seeds. */
export function gridOf(
  A: NurbsSurface,
  u0: number,
  u1: number,
  nU = 401,
): [Float64Array, Float64Array] {
  const nV = 21;
  const P = new Float64Array(3 * nU * nV);
  const seeds = new Float64Array(2 * nU * nV);
  for (let i = 0; i < nU; i++)
    for (let j = 0; j < nV; j++) {
      const u = u0 + ((u1 - u0) * i) / (nU - 1);
      const v = 1 + (2 * j) / (nV - 1);
      const p = surfacePoint(A, u, v);
      const k = i * nV + j;
      P.set([p.x, p.y, p.z], 3 * k);
      seeds.set([u, v], 2 * k);
    }
  return [P, seeds];
}

/** The largest distance from the ring's grid over `[u0, u1]` to today's view mesh. */
export function toMesh(
  band: NurbsSurface,
  K: Kernel,
  u0: number,
  u1: number,
  nU = 401,
): { max: number; at: number; us: number[]; ds: number[] } {
  const [P, seeds] = gridOf(band, u0, u1, nU);
  let max = 0;
  let at = 0;
  const [us, ds]: [number[], number[]] = [[], []];
  for (let k = 0; k < seeds.length / 2; k++) {
    const dm = K.index.distance(P[3 * k]!, P[3 * k + 1]!, P[3 * k + 2]!, 1);
    us.push(seeds[2 * k]!);
    ds.push(dm);
    if (dm > max) [max, at] = [dm, seeds[2 * k]!];
  }
  return { max, at, us, ds };
}

/**
 * The largest distance from today's view mesh to the ring, over the mesh's vertices that lie on
 * the ring's stretch `[u0, u1]` and inside its reach: plus side, within 0.9 of the ring's band
 * of the outline in plan when above the apex (its tuck when below), projected with a seed from
 * the nearest outline vertex, and kept when they land inside the ring's v range.
 */
export function meshOnto(
  band: NurbsSurface,
  K: Kernel,
  half: HalfLoop,
  pb: ProbeBase,
  [u0, u1]: [number, number],
): { max: number; at: number; n: number; us: number[]; ds: number[] } {
  const d = half.dense;
  const cell = 1;
  const grid = new Map<string, number[]>();
  for (let j = 0; j < d.x.length; j++) {
    const key = `${Math.floor(d.x[j]! / cell)},${Math.floor(d.y[j]! / cell)}`;
    let l = grid.get(key);
    if (l === undefined) grid.set(key, (l = []));
    l.push(j);
  }
  const pos = K.mesh.positions;
  const pts: number[] = [];
  const seeds: number[] = [];
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i]!, pos[i + 1]!, pos[i + 2]!];
    if (y < 0) continue;
    let best = Infinity;
    let jb = -1;
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let a = cx - 1; a <= cx + 1; a++)
      for (let b = cy - 1; b <= cy + 1; b++)
        for (const j of grid.get(`${a},${b}`) ?? []) {
          const dd = Math.hypot(x - d.x[j]!, y - d.y[j]!);
          if (dd < best) [best, jb] = [dd, j];
        }
    if (jb < 0) continue;
    const s = d.s[jb]!;
    if (s < u0 || s > u1) continue;
    const za = surfacePoint(band, s, 2).z;
    const w = lawValue(pb.laws[z >= za ? 'band' : 'tuck'], s);
    if (best >= 0.9 * w) continue;
    pts.push(x, y, z);
    seeds.push(s, z >= za ? 2 - best / w : 2 + best / w);
  }
  const n = seeds.length / 2;
  const uv = new Float64Array(2 * n);
  const dist = new Float64Array(n);
  projectPointsToSurfaceInto(band, Float64Array.from(pts), uv, dist, {
    seeds: Float64Array.from(seeds),
  });
  let max = 0;
  let at = 0;
  let kept = 0;
  const [us, ds]: [number[], number[]] = [[], []];
  for (let k = 0; k < n; k++) {
    const v = uv[2 * k + 1]!;
    if (v <= 1 + 1e-6 || v >= 3 - 1e-6) continue;
    kept++;
    us.push(uv[2 * k]!);
    ds.push(dist[k]!);
    if (dist[k]! > max) [max, at] = [dist[k]!, uv[2 * k]!];
  }
  return { max, at, n: kept, us, ds };
}
