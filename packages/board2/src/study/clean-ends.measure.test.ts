// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The ring of docs/design/clean-ends.md (section 3.1; stage 1a of section 5): one closed strip of
 * rail round the whole outline, its faces, and the stage's acceptance numbers against the native
 * body and today's view mesh. A study, run on demand:
 *
 *   COMPILE_STUDY=1 CLEAN_SOURCE=native PATCH_PART=<part> COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-ends.measure.test.ts
 *
 * Parts: `ring` (per board in `ENDS_BOARDS`, default the three short boards: the faces and their
 * cuts, folds, containment, the feet's self-crossings, inflections per section, the distance to
 * the native body's rail and to today's mesh, the wall thickness against today's mesh, controls
 * and build time).
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  boundaryContinuity,
  curvePoint,
  projectPointsToSurfaceInto,
  splitSurface,
  surfaceDerivatives,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsCurve, NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { buildChain, chainLayout, reducedCuts, reducedOf } from './test-support/clean-patches';
import { containFace, containTolerance, planLoopOf } from './test-support/clean-contain';
import {
  featureWidthRule,
  RING_LINES,
  ringFaces,
  ringOf,
  runRing,
  stretchesOf,
} from './test-support/clean-ends';
import type { ApexTie, HalfLoop, RingMetric, RingRun } from './test-support/clean-ends';
import { RING_RAIL, runNative } from './test-support/clean-native';
import type { ProbeBase } from './test-support/clean-assemble';
import { foldGrid, foldScan } from './test-support/clean-tips';
import { kernelOf } from './test-support/strip';
import { ringVizRecords } from './test-support/clean-viz';
import { CLEAN_BUDGET, CONVERSION_BUDGET } from './test-support/clean-budget';
import { stats } from './test-support/boards';
import { heightsOf } from './test-support/clean-heights';
import { boardRunOf } from './test-support/clean-run';
import { LAW_NAMES } from './test-support/clean-curves';
import { conic } from './test-support/clean-net';
import type { Kernel } from './test-support/strip';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const PART = process.env.PATCH_PART ?? 'ring';
const OUT = process.env.COMPILE_OUT;
const env = (n: string, d: string): string => process.env[n] ?? d;

function emit(file: string, text: string): void {
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    appendFileSync(join(OUT, file), text + '\n');
  } else console.log(text);
}

const f = (x: number, d = 3): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));
const e1 = (x: number): string => x.toExponential(1);
const DEG = 180 / Math.PI;

/** The net's options: the clean probe's (the paper's lines), as the neighbouring studies read them. */
const OPTS = {
  gs: JSON.parse(env('CLEAN_GS', JSON.stringify(RING_LINES.gs))) as number[],
  railTs: JSON.parse(env('CLEAN_RAIL', JSON.stringify(RING_LINES.railTs))) as number[],
  tuckTs: JSON.parse(env('CLEAN_TUCK', JSON.stringify(RING_LINES.tuckTs))) as number[],
  contours: 'lines' as const,
};

const BOARDS = JSON.parse(
  env('ENDS_BOARDS', '["shortboard", "fish-shortboard", "swallow-shortboard"]'),
) as string[];

// ---------------------------------------------------------------------------------------------
// Readings
// ---------------------------------------------------------------------------------------------

/** Continuity along two faces' shared side, the second face's sense chosen by the normals' RMS. */
function seam(
  a: NurbsSurface,
  ea: SurfaceEdge,
  b: NurbsSurface,
  eb: SurfaceEdge,
): { gap: number; angle: number; curv: number; at: number; kappa: number } {
  const one = (same: boolean): ReturnType<typeof boundaryContinuity> =>
    boundaryContinuity(
      { surface: a, edge: ea, sameSense: true },
      { surface: b, edge: eb, sameSense: same },
    );
  let p = one(true);
  if (p.rms.normalAngle > Math.PI / 2) {
    const q = one(false);
    if (q.rms.normalAngle < p.rms.normalAngle) p = q;
  }
  // the curvature beside the worst jump, so the jump can be read as a share of it
  let k = 0;
  for (let i = 0; i < p.t.length; i++)
    if (
      Math.abs(p.t[i]! - p.argmax.curvatureMismatch) <
      Math.abs(p.t[k]! - p.argmax.curvatureMismatch)
    )
      k = i;
  return {
    gap: p.max.gap,
    angle: p.max.normalAngle * DEG,
    curv: p.max.curvatureMismatch,
    at: p.argmax.curvatureMismatch,
    kappa: p.curvature[k] ?? NaN,
  };
}

/** A closed plan polyline's self-crossings: pairs of non-neighbouring segments that cross. */
function selfCrossings(x: Float64Array, y: Float64Array): number {
  const n = x.length;
  const cell = 0.5;
  const grid = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    const i0 = Math.floor(Math.min(x[i]!, x[k]!) / cell);
    const i1 = Math.floor(Math.max(x[i]!, x[k]!) / cell);
    const j0 = Math.floor(Math.min(y[i]!, y[k]!) / cell);
    const j1 = Math.floor(Math.max(y[i]!, y[k]!) / cell);
    for (let a = i0; a <= i1; a++)
      for (let b = j0; b <= j1; b++) {
        const key = `${a},${b}`;
        let l = grid.get(key);
        if (l === undefined) grid.set(key, (l = []));
        l.push(i);
      }
  }
  const seen = new Set<string>();
  let count = 0;
  const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number =>
    Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
  for (const l of grid.values())
    for (let p = 0; p < l.length; p++)
      for (let q = p + 1; q < l.length; q++) {
        const i = l[p]!;
        const j = l[q]!;
        const gap = Math.abs(i - j);
        if (gap <= 1 || gap >= n - 1) continue;
        const key = i < j ? `${i},${j}` : `${j},${i}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const [ax, ay, bx, by] = [x[i]!, y[i]!, x[(i + 1) % n]!, y[(i + 1) % n]!];
        const [cx, cy, dx, dy] = [x[j]!, y[j]!, x[(j + 1) % n]!, y[(j + 1) % n]!];
        if (
          orient(ax, ay, bx, by, cx, cy) * orient(ax, ay, bx, by, dx, dy) < 0 &&
          orient(cx, cy, dx, dy, ax, ay) * orient(cx, cy, dx, dy, bx, by) < 0
        )
          count++;
      }
  return count;
}

/** A foot of `band` (its row at `v`) round the whole loop in plan: the plus side, then its mirror back. */
function footLoop(band: NurbsSurface, v: number, n: number): [Float64Array, Float64Array] {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    const p = surfacePoint(band, i / n, v);
    xs.push(p.x);
    ys.push(p.y);
  }
  for (let i = n - 1; i >= 1; i--) {
    xs.push(xs[i]!);
    ys.push(-ys[i]!);
  }
  return [Float64Array.from(xs), Float64Array.from(ys)];
}

/**
 * Interior curvature sign changes of the section of `S` at `u` over v in `(v0, v1)`, in the
 * plane of the outline's normal and z (the outline is the apex row, v = 2): samples where
 * `|kappa|` is below `dead` (1/cm) carry no sign. The apex's triple knot is read from either
 * side. Also the section's least and greatest signed curvature (1/cm) on each side of the apex.
 */
function inflections(
  S: NurbsSurface,
  u: number,
  v0: number,
  v1: number,
  dead: number,
): { changes: number; rail: [number, number]; tuck: [number, number] } {
  const d = surfaceDerivatives(S, u, 2, 1);
  const t = Math.hypot(d.Su.x, d.Su.y);
  const nx = -d.Su.y / t;
  const ny = d.Su.x / t;
  let last = 0;
  let changes = 0;
  const rail: [number, number] = [Infinity, -Infinity];
  const tuck: [number, number] = [Infinity, -Infinity];
  const N = 400;
  for (let k = 1; k < N; k++) {
    const v = v0 + ((v1 - v0) * k) / N;
    const side = v === 2 ? { v: 'left' as const } : undefined;
    const D = surfaceDerivatives(S, u, v, 2, side);
    const a1 = D.Sv.x * nx + D.Sv.y * ny;
    const b1 = D.Sv.z;
    const a2 = D.Svv.x * nx + D.Svv.y * ny;
    const b2 = D.Svv.z;
    const kappa = (a1 * b2 - b1 * a2) / Math.pow(a1 * a1 + b1 * b1, 1.5);
    const r = v <= 2 ? rail : tuck;
    r[0] = Math.min(r[0], kappa);
    r[1] = Math.max(r[1], kappa);
    if (Math.abs(kappa) < dead) continue;
    const sg = Math.sign(kappa);
    if (last !== 0 && sg !== last) changes++;
    last = sg;
  }
  return { changes, rail, tuck };
}

/** Vertical rays on a triangle mesh: the top and bottom z over a plan point. */
function rayCaster(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
): (x: number, y: number) => { top: number; bottom: number } | null {
  const cell = 0.5;
  const grid = new Map<string, number[]>();
  const nt = indices.length / 3;
  for (let k = 0; k < nt; k++) {
    const vs = [0, 1, 2].map((m) => 3 * indices[3 * k + m]!);
    const xs = vs.map((a) => positions[a]!);
    const ys = vs.map((a) => positions[a + 1]!);
    for (let a = Math.floor(Math.min(...xs) / cell); a <= Math.floor(Math.max(...xs) / cell); a++)
      for (
        let b = Math.floor(Math.min(...ys) / cell);
        b <= Math.floor(Math.max(...ys) / cell);
        b++
      ) {
        const key = `${a},${b}`;
        let l = grid.get(key);
        if (l === undefined) grid.set(key, (l = []));
        l.push(k);
      }
  }
  return (px, py) => {
    const l = grid.get(`${Math.floor(px / cell)},${Math.floor(py / cell)}`);
    if (l === undefined) return null;
    let top = -Infinity;
    let bottom = Infinity;
    for (const k of l) {
      const [a, b, c] = [0, 1, 2].map((m) => 3 * indices[3 * k + m]!) as [number, number, number];
      const x0 = positions[a]!;
      const y0 = positions[a + 1]!;
      const x1 = positions[b]! - x0;
      const y1 = positions[b + 1]! - y0;
      const x2 = positions[c]! - x0;
      const y2 = positions[c + 1]! - y0;
      const det = x1 * y2 - x2 * y1;
      if (Math.abs(det) < 1e-18) continue;
      const qx = px - x0;
      const qy = py - y0;
      const s = (qx * y2 - x2 * qy) / det;
      const t = (x1 * qy - qx * y1) / det;
      if (s < -1e-12 || t < -1e-12 || s + t > 1 + 1e-12) continue;
      const z =
        positions[a + 2]! +
        s * (positions[b + 2]! - positions[a + 2]!) +
        t * (positions[c + 2]! - positions[a + 2]!);
      top = Math.max(top, z);
      bottom = Math.min(bottom, z);
    }
    return top > bottom ? { top, bottom } : null;
  };
}

/**
 * The height of `S` over the plan point `(px, py)` on its range v in `[v0, v1]`: Newton on the
 * plan map from `(u, v)`. `null` where the point is beyond the range (the solve leaves it): the
 * ring does not reach there, and nothing is extrapolated.
 */
function heightOn(
  S: NurbsSurface,
  px: number,
  py: number,
  u: number,
  v: number,
  v0: number,
  v1: number,
): number | null {
  for (let it = 0; it < 60; it++) {
    const d = surfaceDerivatives(S, u, v, 1);
    const ex = d.S.x - px;
    const ey = d.S.y - py;
    if (Math.hypot(ex, ey) < 1e-11) return v >= v0 - 1e-9 && v <= v1 + 1e-9 ? d.S.z : null;
    const det = d.Su.x * d.Sv.y - d.Sv.x * d.Su.y;
    if (det === 0) return null;
    let du = (ex * d.Sv.y - d.Sv.x * ey) / det;
    let dv = (d.Su.x * ey - ex * d.Su.y) / det;
    // damped: a step at most a tenth of the range across, a hundredth along
    const k = Math.max(1, Math.abs(dv) / (0.1 * (v1 - v0)), Math.abs(du) / 0.01);
    du /= k;
    dv /= k;
    u = Math.min(1, Math.max(0, u - du));
    v = Math.min(v1 + 0.2 * (v1 - v0), Math.max(v0 - 0.2 * (v1 - v0), v - dv));
  }
  return null;
}

/** A law's value at s. */
const lawValue = (c: NurbsCurve<1>, s: number): number => curvePoint(c, s) as number;

/** The outline's plan point at s. */
const planAt = (pb: ProbeBase, s: number): { x: number; y: number } =>
  curvePoint(pb.O, s) as { x: number; y: number };

/**
 * The kept body: the six faces' rail + (docs/design/clean-reduced.md), from the native route as it
 * stands (NATIVE_RAIL widths, the paper's panel lines, per-column ties, scaled energy, the apex at
 * ratio 1), over its own body s range.
 */
function keptBody(board: string): {
  pb: ProbeBase;
  cuts: [number, number];
  rail: NurbsSurface;
} {
  const pb = runNative({ ...OPTS, board, k: 'rail', minData: 2 });
  const lay = chainLayout(OPTS.gs, OPTS.railTs, OPTS.tuckTs);
  const cuts = reducedCuts(pb, lay);
  const R = reducedOf(pb.builder, lay, 'column', 'scaled', cuts);
  return { pb, cuts, rail: R.faces.find((F) => F.name === 'rail +')!.surface };
}

/** `A` on a grid over u in `[u0, u1]`, v in [1, 3]: its points, and their (u, v) as seeds. */
function gridOf(A: NurbsSurface, u0: number, u1: number, nU = 401): [Float64Array, Float64Array] {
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

/** The largest distance from `A`'s grid over `[u0, u1]` to `B`, and back (both parametrised by s and v in [1, 3]). */
function twoWay(
  A: NurbsSurface,
  B: NurbsSurface,
  u0: number,
  u1: number,
): { ab: number; abAt: number; ba: number; baAt: number; failed: number } {
  const one = (X: NurbsSurface, Y: NurbsSurface): [number, number, number] => {
    const [P, seeds] = gridOf(X, u0, u1);
    const n = seeds.length / 2;
    const uv = new Float64Array(2 * n);
    const dist = new Float64Array(n);
    const failed = projectPointsToSurfaceInto(Y, P, uv, dist, { seeds });
    let m = 0;
    let at = 0;
    for (let k = 0; k < n; k++) if (dist[k]! > m) [m, at] = [dist[k]!, seeds[2 * k]!];
    return [m, at, failed];
  };
  const [ab, abAt, f1] = one(A, B);
  const [ba, baAt, f2] = one(B, A);
  return { ab, abAt, ba, baAt, failed: f1 + f2 };
}

/** The largest distance from the ring's grid over `[u0, u1]` to today's view mesh. */
function toMesh(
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
function meshOnto(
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

// ---------------------------------------------------------------------------------------------
// The part
// ---------------------------------------------------------------------------------------------

study('the ring (docs/design/clean-ends.md, stage 1a)', () => {
  it.runIf(PART === 'ring')(
    'the ring on the short boards: faces, folds, feet, inflections, against the body and today',
    () => {
      const metric = env('RING_METRIC', 'scaled') as RingMetric;
      const skirt = Number(env('RING_SKIRT', '1'));
      const dead = Number(env('RING_DEAD', '1e-3'));
      for (const board of BOARDS) {
        const out: string[] = [`## ${board}`, ''];
        let r: RingRun;
        try {
          r = runRing({
            ...OPTS,
            board,
            metric,
            skirt,
            footTie: env('RING_FOOT', 'g2') as ApexTie,
            footTangent: env('RING_FOOT_TANGENT', '0') === '1',
          });
          if (env('RING_APEX', 'column') === 'median') {
            // the study's control: one apex ratio for every column, the median of the columns' own
            const a = Array.from({ length: r.pb.K.count }, (_, i) => r.ring.lams[3 * i + 1]!);
            a.sort((x, y) => x - y);
            const med = a[Math.floor(a.length / 2)]!;
            r = { ...r, ring: ringOf(r.pb.builder, r.ring.lay, metric, med) };
          }
        } catch (e) {
          emit('ends-ring.md', `## ${board}\n\nDid not build: ${(e as Error).message}\n`);
          continue;
        }
        const { pb, ring, half } = r;
        const band = ring.band;
        const stretches = stretchesOf(half);
        const faces = ringFaces(band, stretches);
        out.push(
          `Ring: ${metric} energy, skirt ${skirt} cm; K ${pb.K.count} columns, net ${pb.K.count} x ${ring.lay.V.count} = ${pb.K.count * ring.lay.V.count} controls a half, ring band ${band.u.count} x ${band.v.count} = ${band.u.count * band.v.count} a half; build ${f(r.ms.native, 0)} ms (fits and the paper's net) + ${f(r.ms.ring, 0)} ms (ring columns); constraint residual ${e1(ring.residual)} cm`,
          '',
          '| Face | s from | s to | across the stringer | controls (u x v) |',
          '| --- | ---: | ---: | --- | ---: |',
          ...faces.map(
            (F) =>
              `| ${F.name} | ${F.s0.toPrecision(8)} | ${F.s1.toPrecision(8)} | ${F.across ? 'yes' : 'no'} | ${F.surface.u.count} x ${F.surface.v.count} |`,
          ),
          '',
        );

        // seam ratios
        const lam = [0, 1, 2].map((k) => {
          let lo = Infinity;
          let hi = 0;
          for (let i = 0; i < pb.K.count; i++) {
            lo = Math.min(lo, ring.lams[3 * i + k]!);
            hi = Math.max(hi, ring.lams[3 * i + k]!);
          }
          return `${f(lo)} to ${f(hi)}`;
        });
        out.push(
          `Column speed ratios: skirt-rail ${lam[0]}, apex ${lam[1]}, tuck-skirt ${lam[2]}`,
          '',
        );

        // folds
        const folds = foldScan(
          band,
          [
            { name: 'deck rail (v 1 to 2)', v0: 1, v1: 2, planSign: 0 },
            { name: 'tuck (v 2 to 3)', v0: 2, v1: 3, planSign: 0 },
          ],
          foldGrid(),
        );
        const flips = folds.reduce((a, x) => a + x.flips, 0);
        out.push(
          `Folds: ${folds.map((x) => `${x.name} ${x.flips} flips (${x.skipped} skipped)${x.runs.length ? ` at s ${x.runs.map(([a, b]) => `${f(a, 4)}-${f(b, 4)}`).join(', ')}` : ''}`).join('; ')}`,
          '',
        );

        // containment
        const L = planLoopOf(pb.k.board);
        const tol = containTolerance(L);
        let outside = 0;
        const cont: string[] = [];
        for (const F of faces) {
          const c = containFace(F.name, F.surface, L, 400, 41, tol);
          outside += c.outside;
          cont.push(`${F.name} ${c.outside}/${c.samples} (worst ${f(10 * c.worst, 4)} mm)`);
        }
        out.push(`Outside the outline (tolerance ${f(10 * tol, 4)} mm): ${cont.join('; ')}`, '');

        // the feet
        const [dx, dy] = footLoop(band, 1, 8000);
        const [tx, ty] = footLoop(band, 3, 8000);
        const crossD = selfCrossings(dx, dy);
        const crossT = selfCrossings(tx, ty);
        out.push(`Self-crossings of the feet: deck foot ${crossD}, tuck foot ${crossT}`, '');

        // continuity: the cuts, the apex, the stringer
        const cuts: string[] = [];
        for (let k = 0; k + 1 < stretches.length; k++) {
          const s = stretches[k]!.s1;
          const [A, B] = splitSurface(band, 'u', s);
          const c = seam(A, 'u1', B, 'u0');
          cuts.push(
            `s ${s.toPrecision(8)}: gap ${e1(c.gap)} cm, angle ${e1(c.angle)} deg, curvature jump ${e1(c.curv)} /cm`,
          );
        }
        const [rl, tk] = splitSurface(band, 'v', 2);
        const ap = seam(rl, 'v1', tk, 'v0');
        const tips: string[] = [];
        for (const F of faces.filter((x) => x.across)) {
          const [a, b] = F.surface.u.domain;
          // the stringer: the joined face's middle
          const c = 0.5 * (a + b);
          const [A, B] = splitSurface(F.surface, 'u', c);
          const m = seam(A, 'u1', B, 'u0');
          tips.push(
            `${F.name}: gap ${e1(m.gap)} cm, angle ${e1(m.angle)} deg, curvature jump ${e1(m.curv)} /cm`,
          );
        }
        const lastRail = faces.filter((x) => x.s1 === 1 && !x.across);
        if (lastRail.length === 2) {
          const m = seam(lastRail[0]!.surface, 'u1', lastRail[1]!.surface, 'u1');
          tips.push(
            `tail centre (${lastRail[0]!.name} / ${lastRail[1]!.name}): gap ${e1(m.gap)} cm, angle ${e1(m.angle)} deg, curvature jump ${e1(m.curv)} /cm`,
          );
        }
        out.push(
          `Cuts (one surface split): ${cuts.join('; ') || 'none'}`,
          '',
          `Apex (v = 2, the tie inside the face, read between columns too; apex ratio ${env('RING_APEX', 'column')}): angle ${e1(ap.angle)} deg, curvature jump ${e1(ap.curv)} /cm at s ${f(ap.at, 4)}, where the curvature is ${f(ap.kappa, 2)} /cm`,
          '',
          `Stringer (mirror joins): ${tips.join('; ')}`,
          '',
        );

        // the native body with the same widths, for the inflection control and the distance
        const body = runNative({
          ...OPTS,
          board,
          k: 'rail',
          minData: 2,
          widthRule: featureWidthRule(half),
        });
        const chain = buildChain(
          body.builder,
          chainLayout(OPTS.gs, OPTS.railTs, OPTS.tuckTs),
          'column',
          [0, 1],
          'scaled',
        );
        const bodyBand = splitSurface(splitSurface(chain.net, 'v', 1)[1], 'v', 3)[0];
        {
          const [a, b] = splitSurface(bodyBand, 'v', 2);
          const m = seam(a, 'v1', b, 'v0');
          out.push(
            `Control, the native body chain's apex (per-column ties, scaled energy, same widths): angle ${e1(m.angle)} deg, curvature jump ${e1(m.curv)} /cm at s ${f(m.at, 4)}, where the curvature is ${f(m.kappa, 2)} /cm`,
            '',
          );
        }

        // inflections per section
        const ox = (S: NurbsSurface, u: number): number => surfacePoint(S, u, 2).x;
        const hist = (S: NurbsSurface, pick: (u: number) => boolean): string => {
          const counts = new Map<number, number>();
          let n = 0;
          for (let i = 0; i <= 4000; i++) {
            const u = i / 4000;
            if (!pick(u)) continue;
            n++;
            const c = inflections(S, u, 1, 3, dead).changes;
            counts.set(c, (counts.get(c) ?? 0) + 1);
          }
          return `${n} sections: ${[...counts.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([c, m]) => `${c} changes x ${m}`)
            .join(', ')}`;
        };
        const tailBlend = (S: NurbsSurface) => (u: number) => u > 0.5 && ox(S, u) <= 0.95;
        // where the sections ripple: a reversal stronger than 0.1 /cm (a radius of 10 cm)
        const ripple = (S: NurbsSurface, lams?: Float64Array): string => {
          const runs: [number, number][] = [];
          let worst = {
            u: NaN,
            tuck: [0, 0] as [number, number],
            rail: [0, 0] as [number, number],
          };
          let n = 0;
          for (let i = 0; i <= 4000; i++) {
            const u = i / 4000;
            const c = inflections(S, u, 1, 3, 0.1);
            if (c.changes < 2) continue;
            n++;
            const last = runs[runs.length - 1];
            if (last !== undefined && Math.abs(last[1] - (u - 1 / 4000)) < 1e-9) last[1] = u;
            else runs.push([u, u]);
            if (Number.isNaN(worst.u) || c.tuck[0] < worst.tuck[0]) worst = { u, ...c };
          }
          if (n === 0) return 'none';
          const apexAt = (u: number): string => {
            if (lams === undefined) return '';
            const Kk = pb.K;
            let best = 0;
            for (let i = 0; i < Kk.count; i++) {
              const g = (Kk.knots[i + 1]! + Kk.knots[i + 2]! + Kk.knots[i + 3]!) / 3;
              const gb = (Kk.knots[best + 1]! + Kk.knots[best + 2]! + Kk.knots[best + 3]!) / 3;
              if (Math.abs(g - u) < Math.abs(gb - u)) best = i;
            }
            return `, apex ratio ${f(lams[3 * best + 1]!, 2)}`;
          };
          return `${n} sections in ${runs
            .map(
              ([a, b]) =>
                `s ${f(a, 4)}-${f(b, 4)} (x ${f(ox(S, a), 2)} to ${f(ox(S, b), 2)} cm${apexAt(a)})`,
            )
            .join(
              ', ',
            )}; the most concave tuck: s ${f(worst.u, 4)}, tuck curvature ${f(worst.tuck[0], 2)} to ${f(worst.tuck[1], 2)} /cm, deck rail ${f(worst.rail[0], 2)} to ${f(worst.rail[1], 2)} /cm`;
        };
        out.push(
          `Ripples (sections with 2 or more sign changes at a dead band of 0.1 /cm): ring ${ripple(band, ring.lams)}; native body ${ripple(bodyBand)}`,
          '',
        );
        out.push(
          `Inflections per section (curvature sign changes over v in (1, 3), dead band ${dead} /cm):`,
          '',
          `- ring, whole loop: ${hist(band, () => true)}`,
          `- ring, x <= 0.95 cm at the tail: ${hist(band, tailBlend(band))}`,
          `- native body (same widths, the paper's panel lines), whole loop: ${hist(bodyBand, () => true)}`,
          `- native body, x <= 0.95 cm at the tail: ${hist(bodyBand, tailBlend(bodyBand))}`,
          '',
        );

        // the distances: to the control (the ring's own widths), to the kept body, to today's mesh
        const K = kernelOf(pb.k.board);
        const kept = keptBody(board);
        const st = kept.cuts[1];
        const hi = Math.min(0.85, st);
        const control = twoWay(band, bodyBand, 0.02, 0.85);
        const toKept = twoWay(band, kept.rail, 0.02, hi);
        // past the stretch where the two width rules part at the nose (reported below)
        const toKept3 = twoWay(band, kept.rail, 0.03, hi);
        const meshBody = toMesh(band, K, 0.02, 0.85);
        const meshBody3 = toMesh(band, K, 0.03, 0.85);
        const meshNose = toMesh(band, K, 0, 0.02);
        const fromMesh = meshOnto(band, K, half, pb, [0.02, 0.85]);
        const fromMesh3 = meshOnto(band, K, half, pb, [0.03, 0.85]);
        const fromMeshNose = meshOnto(band, K, half, pb, [0, 0.02]);
        const flag = (x: number): string => `${f(10 * x, 4)}${x > 0.005 ? ' **(> 0.05)**' : ''}`;
        out.push(
          'Distances (mm), both ways:',
          '',
          '| Against | s range | ring to it | it to ring |',
          '| --- | --- | ---: | ---: |',
          `| control: native chain with the ring's own widths (isolates the skirt) | 0.02 to 0.85 | ${flag(control.ab)} at s ${f(control.abAt, 4)} | ${flag(control.ba)} at s ${f(control.baAt, 4)} |`,
          `| kept body: the six faces' rail + (NATIVE_RAIL widths, apex ratio 1; body s ${f(kept.cuts[0], 4)} to ${f(st, 4)}) | 0.02 to ${f(hi, 4)} | ${flag(toKept.ab)} at s ${f(toKept.abAt, 4)} | ${flag(toKept.ba)} at s ${f(toKept.baAt, 4)} |`,
          `| kept body, past where the widths part at the nose | 0.03 to ${f(hi, 4)} | ${flag(toKept3.ab)} at s ${f(toKept3.abAt, 4)} | ${flag(toKept3.ba)} at s ${f(toKept3.baAt, 4)} |`,
          `| today's view mesh | 0.02 to 0.85 | ${flag(meshBody.max)} at s ${f(meshBody.at, 4)} | ${flag(fromMesh.max)} at s ${f(fromMesh.at, 4)} (${fromMesh.n} mesh vertices) |`,
          `| today's view mesh, past the nose edge of that window | 0.03 to 0.85 | ${flag(meshBody3.max)} at s ${f(meshBody3.at, 4)} | ${flag(fromMesh3.max)} at s ${f(fromMesh3.at, 4)} (${fromMesh3.n} mesh vertices) |`,
          `| today's view mesh | 0 to 0.02 (the nose) | ${flag(meshNose.max)} at s ${f(meshNose.at, 4)} | ${flag(fromMeshNose.max)} at s ${f(fromMeshNose.at, 4)} (${fromMeshNose.n} mesh vertices) |`,
          '',
          `(${control.failed + toKept.failed} projections did not converge.)`,
          '',
        );
        if (env('ENDS_CONVERT', '0') === '1') {
          // Additive (off by default): the ring against today's mesh over the WHOLE outline (s 0 to 1), by region, both
          // ways, max and p95 in cm against CONVERSION_BUDGET. Regions by the ring's s: nose s < 0.02; corners = within
          // cornerZone (cm of outline) of a default fill's corner sN / sT; tail s > 0.85; rails the rest.
          const run = boardRunOf(board);
          const F0 = heightsOf(run.band, run.rr.pb.O, {
            ...run.base('deck'),
            ties: 'g0',
            refine: 'off',
          });
          const nU = Number(env('ENDS_NU', '4001'));
          const A = toMesh(band, K, 0, 1, nU);
          const B = meshOnto(band, K, half, pb, [0, 1]);
          const hl = run.half;
          const region = (u: number): string =>
            Math.abs(u - F0.sN) * hl < CLEAN_BUDGET.cornerZone ||
            Math.abs(u - F0.sT) * hl < CLEAN_BUDGET.cornerZone
              ? 'corners'
              : u < 0.02
                ? 'nose'
                : u > 0.85
                  ? 'tail'
                  : 'rails';
          out.push(
            `Conversion budget (CONVERSION_BUDGET max ${CONVERSION_BUDGET.maxDeviation}, typical p95 ${CONVERSION_BUDGET.typicalDeviation} cm): fill corners at s ${f(F0.sN, 4)} (nose, x ${f(planAt(pb, F0.sN).x, 2)}) and ${f(F0.sT, 4)} (tail, x ${f(planAt(pb, F0.sT).x, 2)}); ${nU} s samples x 21 v for ring to mesh; mesh vertices kept for mesh to ring ${B.n}`,
            '',
            '| Region | direction | n | max (cm) | at s | p95 (cm) | p99 (cm) | max <= 0.3 | p95 <= 0.1 |',
            '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |',
          );
          for (const reg of ['nose', 'rails', 'corners', 'tail', 'all'])
            for (const [dir, R] of [
              ['ring to mesh', A],
              ['mesh to ring', B],
            ] as const) {
              const idx = R.us
                .map((_u, k) => k)
                .filter((k) => reg === 'all' || region(R.us[k]!) === reg);
              const st = stats(idx.map((k) => R.ds[k]!));
              const at = idx.reduce((m, k) => (R.ds[k]! > (R.ds[m] ?? -1) ? k : m), idx[0] ?? 0);
              out.push(
                `| ${reg} | ${dir} | ${st.n} (${st.far} off) | ${f(st.max, 4)} | ${f(R.us[at] ?? NaN, 4)} | ${f(st.p95, 4)} | ${f(st.p99, 4)} | ${st.max <= CONVERSION_BUDGET.maxDeviation ? 'yes' : 'NO'} | ${st.p95 <= CONVERSION_BUDGET.typicalDeviation ? 'yes' : 'NO'} |`,
              );
            }
          out.push('');
        }
        // the widths: the ring's rule against the native yield, where they part by more than 0.05 mm
        {
          const parts: string[] = [];
          for (const name of ['band', 'tuck'] as const) {
            let worst = 0;
            let at = 0;
            const runs: [number, number][] = [];
            for (let i = 0; i <= 4000; i++) {
              const u = i / 4000;
              const e = lawValue(pb.laws[name], u) - lawValue(kept.pb.laws[name], u);
              if (Math.abs(e) > Math.abs(worst)) [worst, at] = [e, u];
              if (Math.abs(e) <= 0.005) continue;
              const last = runs[runs.length - 1];
              if (last !== undefined && Math.abs(last[1] - (u - 1 / 4000)) < 1e-9) last[1] = u;
              else runs.push([u, u]);
            }
            parts.push(
              `${name}: ring less native at most ${f(10 * worst, 3)} mm at s ${f(at, 4)} (x ${f(planAt(pb, at).x, 2)} cm); more than 0.05 mm apart on ${runs.map(([x, y]) => `s ${f(x, 4)}-${f(y, 4)} (x ${f(planAt(pb, x).x, 2)} to ${f(planAt(pb, y).x, 2)})`).join(', ') || 'nowhere'}`,
            );
          }
          out.push(
            `Widths, RING_RAIL against NATIVE_RAIL (the fitted laws): ${parts.join('; ')}`,
            '',
          );
        }

        // the wall thickness, ring against today's mesh, by vertical rays
        const ray = rayCaster(K.mesh.positions, K.mesh.indices);
        const d = half.dense;
        const nd = d.x.length;
        const normalAt = (j: number): [number, number] => {
          if (j === 0) return [-1, 0];
          if (j === nd - 1) return [1, 0];
          const tx2 = d.x[j + 1]! - d.x[j - 1]!;
          const ty2 = d.y[j + 1]! - d.y[j - 1]!;
          const l = Math.hypot(tx2, ty2);
          return [-ty2 / l, tx2 / l];
        };
        /** At outline vertex `j`, `depth` cm in: the ring's and today's thickness, and the ring's widths there. */
        const ringAt = (j: number, depth: number) => {
          const [nx, ny] = normalAt(j);
          const px = d.x[j]! + depth * nx;
          const py = d.y[j]! + depth * ny;
          const s = d.s[j]!;
          const foot = (v: number): number => {
            const q = surfacePoint(band, s, v);
            return Math.hypot(q.x - d.x[j]!, q.y - d.y[j]!);
          };
          const bw = foot(1);
          const tw = foot(3);
          const zd = heightOn(ring.net, px, py, s, 2 - Math.min(0.99, depth / bw), 1, 2);
          const zb = heightOn(ring.net, px, py, s, 2 + Math.min(0.99, depth / tw), 2, 3);
          const t = ray(px, py);
          return {
            ring: zd !== null && zb !== null ? zd - zb : null,
            today: t === null ? null : t.top - t.bottom,
            deck: zd !== null,
            tuck: zb !== null,
            bw,
            tw,
          };
        };
        const row = (label: string, j: number, depth: number): string => {
          const t = ringAt(j, depth);
          const status =
            t.ring !== null
              ? 'both sides'
              : !t.deck && !t.tuck
                ? '**not reached** (beyond both feet)'
                : !t.deck
                  ? '**not reached** (beyond the deck foot)'
                  : '**not reached** (beyond the tuck foot)';
          return `| ${label} | ${f(10 * depth, 2)} | ${t.ring === null ? '-' : f(10 * t.ring, 2)} | ${t.today === null ? '-' : f(10 * t.today, 2)} | ${t.ring !== null && t.today !== null ? f(10 * (t.ring - t.today), 2) : '-'} | ${f(10 * t.bw, 2)} | ${f(10 * t.tw, 2)} | ${status} |`;
        };
        const header = [
          '| Point | in (mm) | ring (mm) | today (mm) | ring less today (mm) | ring band = deck foot offset (mm) | ring tuck = tuck foot offset, its reach (mm) | |',
          '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
        ];
        // the tail end: the plus half's least x (the stringer on a round tail, the wing tip on a notched one)
        let jTail = 0;
        for (let j = 0; j < nd; j++) if (d.x[j]! < d.x[jTail]!) jTail = j;
        const fromTail = (x: number): number => {
          if (x === 0) return jTail;
          for (let j = jTail; j > 0; j--) if (d.x[j]! >= d.x[jTail]! + x) return j;
          return -1;
        };
        const fromNose = (x: number): number => {
          for (let j = 0; j < nd; j++) if (d.x[j]! <= d.x[0]! - x) return j;
          return -1;
        };
        out.push(
          "Wall thickness 1 mm in from the outline, ring against today's view mesh by vertical rays, at x from each end (the outline point on the plus side; the tail end is the half's least x):",
          '',
          ...header,
        );
        for (const [end, at] of [
          ['tail', fromTail],
          ['nose', fromNose],
        ] as const)
          for (const x of [0, 0.1, 0.5, 1, 2, 3]) {
            const j = at(x);
            if (j >= 0) out.push(row(`${end} + ${x} cm (x ${f(d.x[j]!, 2)})`, j, 0.1));
          }
        out.push('');
        // the wing tips: the middle of each convex corner stretch past the nose
        for (const stc of stretches.filter((x) => x.kind === 'corner')) {
          const sm = 0.5 * (stc.s0 + stc.s1);
          let j = 0;
          for (let k = 0; k < nd; k++) if (Math.abs(d.s[k]! - sm) < Math.abs(d.s[j]! - sm)) j = k;
          out.push(
            `Wing tip (the corner stretch's middle, x ${f(d.x[j]!, 3)}, y ${f(d.y[j]!, 3)} cm): today's smoothed local feature size ${f(10 * half.limit[j]!, 2)} mm, its share ${f(10 * RING_RAIL.share * half.limit[j]!, 2)} mm; authored band / tuck there ${f(10 * lawValue(kept.pb.laws.band, d.s[j]!), 2)} / ${f(10 * lawValue(kept.pb.laws.tuck, d.s[j]!), 2)} mm under the native yield`,
            '',
            ...header,
            ...[0.025, 0.05, 0.1, 0.2].map((dd) => row('wing tip', j, dd)),
            '',
          );
        }
        // along the whole ring, every vertex 0.5 cm of arc apart
        {
          let n = 0;
          let both = 0;
          let worst = 0;
          let worstAt = 0;
          let sum = 0;
          let deckOnly = 0;
          let none = 0;
          let arc = 0;
          let lastArc = -Infinity;
          for (let j = 0; j < nd; j++) {
            if (j > 0) arc += Math.hypot(d.x[j]! - d.x[j - 1]!, d.y[j]! - d.y[j - 1]!);
            if (arc - lastArc < 0.5 && j !== nd - 1) continue;
            lastArc = arc;
            n++;
            const t = ringAt(j, 0.1);
            if (t.ring !== null && t.today !== null) {
              both++;
              const e = t.ring - t.today;
              sum += e;
              if (Math.abs(e) > Math.abs(worst)) [worst, worstAt] = [e, d.x[j]!];
            } else if (t.deck) deckOnly++;
            else none++;
          }
          out.push(
            `Along the whole ring at 1 mm in (${n} points): ring reaches both sides at ${both}, the deck side only at ${deckOnly}, neither at ${none}; ring less today mean ${f(10 * (sum / Math.max(1, both)), 3)} mm, worst ${f(10 * worst, 3)} mm at x ${f(worstAt, 2)} cm`,
            '',
          );
        }

        out.push(
          `**Acceptance (${board})**: flips ${flips}; samples outside ${outside}; feet self-crossings ${crossD + crossT}; ring to the kept body (s 0.02 to ${f(hi, 4)}) ${f(10 * toKept.ab, 4)} / ${f(10 * toKept.ba, 4)} mm; to today's mesh (s 0.02 to 0.85) ${f(10 * meshBody.max, 4)} / ${f(10 * fromMesh.max, 4)} mm`,
          '',
        );
        emit('ends-ring.md', out.join('\n'));
        expect(faces.length).toBeGreaterThan(0);
      }
    },
    3_600_000,
  );

  it.runIf(PART === 'ringdiag')(
    "the Shortboard's tail ripple: the exact sections, the apex tie, the wiggle's size, the apex's jump between columns",
    () => {
      const board = env('CLEAN_BOARD', 'shortboard');
      const out: string[] = [`## ${board}: where the ring's tail ripple comes from`, ''];
      const runs = (['g2', 'g1'] as const).map((apexTie) => runRing({ ...OPTS, board, apexTie }));
      const [r2, r1] = runs as [RingRun, RingRun];
      const pb = r2.pb;
      const d = r2.half.dense;
      const nd = d.x.length;
      const xs = JSON.parse(env('DIAG_XS', '[0.5, 3, 10, 16, 22]')) as number[];
      const sAtX = (x: number): number => {
        for (let j = nd - 1; j > 0; j--) if (d.x[j]! >= x) return d.s[j]!;
        return 0;
      };

      /** The exact authored section at s: the two conics square to the outline, as (inward offset, z). */
      const exact = (u: number) => {
        const L = (n: (typeof LAW_NAMES)[number]): number => lawValue(pb.laws[n], u);
        const O = planAt(pb, u);
        const h = 1e-6;
        const Oa = planAt(pb, Math.max(0, u - h));
        const Ob = planAt(pb, Math.min(1, u + h));
        const l = Math.hypot(Ob.x - Oa.x, Ob.y - Oa.y);
        const n = [-(Ob.y - Oa.y) / l, (Ob.x - Oa.x) / l] as const;
        const [band, tuck] = [L('band'), L('tuck')];
        const tauD = L('zqd') + band * L('sigD');
        const tauB = L('zqb') + tuck * L('sigB');
        const za = tauB + L('apex') * (tauD - tauB);
        // v in [1, 3]: the deck conic from its foot (t 0) to the apex, then the tuck conic back to its foot
        const at = (v: number): [number, number] => {
          const deck = v <= 2;
          const t = deck ? v - 1 : 3 - v;
          const [k0, k1, k2] = conic(t, L(deck ? 'rhoD' : 'rhoT'));
          return deck
            ? [k0 * band, k0 * L('zqd') + k1 * tauD + k2 * za]
            : [k0 * tuck, k0 * L('zqb') + k1 * tauB + k2 * za];
        };
        const kappa = (v: number, side: -1 | 1): number => {
          const e = 1e-4;
          const [a, b, c] = [v - side * 2 * e, v - side * e, v].sort((p, q) => p - q) as [
            number,
            number,
            number,
          ];
          // one-sided second differences, so the apex is read from each conic alone
          const [p0, p1, p2] = [at(a), at(b), at(c)];
          const d1 = [(p2[0] - p0[0]) / (2 * e), (p2[1] - p0[1]) / (2 * e)];
          const d2 = [(p2[0] - 2 * p1[0] + p0[0]) / (e * e), (p2[1] - 2 * p1[1] + p0[1]) / (e * e)];
          return (d1[0]! * d2[1]! - d1[1]! * d2[0]!) / Math.pow(d1[0]! ** 2 + d1[1]! ** 2, 1.5);
        };
        const P3 = (v: number): [number, number, number] => {
          const [dd, z] = at(v);
          return [O.x + dd * n[0], O.y + dd * n[1], z];
        };
        return { at, kappa, P3 };
      };

      out.push(
        '### 1. The exact authored section (the two conics), at columns x from the tail',
        '',
        '| x (cm) | s | deck foot | deck rail at the apex | tuck at the apex | tuck foot | apex jump (1/cm) | sign changes, dead band 1e-3 / 0.1 |',
        '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
      );
      for (const x of xs) {
        const u = sAtX(x);
        const E = exact(u);
        const kd = E.kappa(1 + 3e-4, -1);
        const ka = E.kappa(2, 1);
        const kt = E.kappa(2, -1);
        const kf = E.kappa(3 - 3e-4, 1);
        const count = (dead: number): number => {
          let last = 0;
          let c = 0;
          for (let k = 1; k < 2000; k++) {
            const v = 1 + k / 1000;
            if (Math.abs(v - 2) < 1e-3) continue;
            const kk = E.kappa(v, v < 2 ? 1 : -1);
            if (Math.abs(kk) < dead) continue;
            if (last !== 0 && Math.sign(kk) !== last) c++;
            last = Math.sign(kk);
          }
          return c;
        };
        out.push(
          `| ${x} | ${f(u, 4)} | ${f(kd, 2)} | ${f(ka, 2)} | ${f(kt, 2)} | ${f(kf, 2)} | ${f(kt - ka, 2)} | ${count(1e-3)} / ${count(0.1)} |`,
        );
      }
      out.push('', 'Curvature in 1/cm, signed as the ring sections are (positive: convex).', '');

      // 2. the apex tied at G1 only
      out.push(
        '### 2. The apex tied G2 (the design) and G1 (curvature rows dropped; a study variant)',
        '',
      );
      for (const [name, r] of [
        ['G2', r2],
        ['G1', r1],
      ] as const) {
        const counts = new Map<number, number>();
        let n = 0;
        let many = 0;
        for (let i = 0; i <= 4000; i++) {
          const u = i / 4000;
          if (u < 0.884) continue;
          const c = inflections(r.ring.band, u, 1, 3, 0.1).changes;
          n++;
          if (c >= 2) many++;
          counts.set(c, (counts.get(c) ?? 0) + 1);
        }
        const at = inflections(r.ring.band, 0.9768, 1, 3, 0.1);
        const folds = foldScan(
          r.ring.band,
          [{ name: 'ring', v0: 1, v1: 3, planSign: 0 }],
          foldGrid(),
        )[0]!;
        out.push(
          `- apex ${name}: s 0.884 to 1, ${n} sections at a dead band of 0.1 /cm: ${[
            ...counts.entries(),
          ]
            .sort((a, b) => a[0] - b[0])
            .map(([c, m]) => `${c} changes x ${m}`)
            .join(
              ', ',
            )}; ${many} with 2 or more; at s 0.9768 tuck curvature ${f(at.tuck[0], 2)} to ${f(at.tuck[1], 2)} /cm, deck rail ${f(at.rail[0], 2)} to ${f(at.rail[1], 2)} /cm; ${folds.flips} flips over v 1 to 3`,
        );
      }
      out.push('');

      // 3. the wiggle's size: the ring's section against the exact conics
      out.push(
        "### 3. The ring section against the exact conic pair (µm): the largest gap read densely in v, and at the paper's lines only",
        '',
        '| x (cm) | apex G2: dense | at the lines | apex G1: dense | at the lines |',
        '| ---: | ---: | ---: | ---: | ---: |',
      );
      for (const x of xs) {
        const u = sAtX(x);
        const E = exact(u);
        const ex: [number, number, number][] = [];
        for (let k = 0; k <= 4000; k++) ex.push(E.P3(1 + k / 2000));
        const gapAt = (S: NurbsSurface, v: number): number => {
          const p = surfacePoint(S, u, v);
          let m = Infinity;
          for (let k = 0; k + 1 < ex.length; k++) {
            const [a, b] = [ex[k]!, ex[k + 1]!];
            const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            const ap = [p.x - a[0], p.y - a[1], p.z - a[2]];
            const L2 = ab[0]! ** 2 + ab[1]! ** 2 + ab[2]! ** 2;
            const t =
              L2 > 0
                ? Math.min(
                    1,
                    Math.max(0, (ap[0]! * ab[0]! + ap[1]! * ab[1]! + ap[2]! * ab[2]!) / L2),
                  )
                : 0;
            m = Math.min(
              m,
              Math.hypot(ap[0]! - t * ab[0]!, ap[1]! - t * ab[1]!, ap[2]! - t * ab[2]!),
            );
          }
          return m;
        };
        const cells = [r2, r1].flatMap((r) => {
          let dense = 0;
          for (let k = 0; k <= 800; k++) dense = Math.max(dense, gapAt(r.ring.band, 1 + k / 400));
          let lines = 0;
          for (const v of r.ring.lay.lineV)
            if (v >= 1 && v <= 3) lines = Math.max(lines, gapAt(r.ring.band, v));
          return [f(1e4 * dense, 2), f(1e4 * lines, 2)];
        });
        out.push(`| ${x} | ${cells.join(' | ')} |`);
      }
      out.push('');

      // 4. the apex's curvature jump between columns against the change of the columns' ratio
      const band = r2.ring.band;
      const [rl, tk] = splitSurface(band, 'v', 2);
      const prof = boundaryContinuity(
        { surface: rl, edge: 'v1', sameSense: true },
        { surface: tk, edge: 'v0', sameSense: true },
      );
      const Kb = pb.K;
      const lams = r2.ring.lams;
      out.push(
        "### 4. The apex's curvature jump between the columns (G2 tie, per column) against the change of the columns' apex ratio",
        '',
        '| s | knot span | largest jump in the span (1/cm) | curvature there (1/cm) | largest lam(i+1) / lam(i) - 1 of its columns |',
        '| ---: | --- | ---: | ---: | ---: |',
      );
      for (const st of [0.005, 0.1, 0.3, 0.5, 0.7, 0.9, 0.95]) {
        let span = 3;
        while (span + 1 < Kb.count && Kb.knots[span + 1]! <= st) span++;
        const [a, b] = [Kb.knots[span]!, Kb.knots[span + 1]!];
        let jump = 0;
        let kap = 0;
        for (let k = 0; k < prof.t.length; k++) {
          const t = prof.t[k]!;
          if (t < a || t > b) continue;
          if (prof.curvatureMismatch[k]! > jump)
            [jump, kap] = [prof.curvatureMismatch[k]!, prof.curvature[k]!];
        }
        let dl = 0;
        for (let i = span - 3; i < span; i++) {
          const q = lams[3 * (i + 1) + 1]! / lams[3 * i + 1]! - 1;
          if (Math.abs(q) > Math.abs(dl)) dl = q;
        }
        out.push(`| ${st} | ${f(a, 4)}-${f(b, 4)} | ${e1(jump)} | ${f(kap, 2)} | ${f(dl, 4)} |`);
      }
      out.push(
        '',
        `clean-budget.ts holds no curvature tolerance (its continuity entry: "curvature jumps are reported, not judged"; g1Degrees ${CLEAN_BUDGET.g1Degrees}).`,
        '',
      );
      emit('ends-ringdiag.md', out.join('\n'));
      expect(out.length).toBeGreaterThan(10);
    },
    3_600_000,
  );

  it.runIf(PART === 'viz')(
    "the ring's faces as compact grids for a 3D viewer (the format of clean-patches' 'viz' part)",
    () => {
      const { records, cuts } = ringVizRecords(BOARDS, OPTS);
      const meta = { k: 'meta', layout: 'ring', boards: BOARDS, cutsByBoard: cuts };
      const text = '[\n' + [meta, ...records].map((x) => JSON.stringify(x)).join(',\n') + '\n]';
      if (OUT !== undefined) {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(join(OUT, 'viz-data.json'), text + '\n');
      } else console.log(text);
      expect(records.length).toBeGreaterThan(0);
    },
    3_600_000,
  );
});
