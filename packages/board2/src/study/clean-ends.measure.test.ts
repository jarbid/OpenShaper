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
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  boundaryContinuity,
  projectPointsToSurfaceInto,
  splitSurface,
  surfaceDerivatives,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { buildChain, chainLayout } from './test-support/clean-patches';
import { containFace, containTolerance, planLoopOf } from './test-support/clean-contain';
import {
  featureWidthRule,
  ringFaces,
  ringOf,
  runRing,
  stretchesOf,
} from './test-support/clean-ends';
import type { RingMetric, RingRun } from './test-support/clean-ends';
import { runNative } from './test-support/clean-native';
import { foldGrid, foldScan } from './test-support/clean-tips';
import { kernelOf } from './test-support/strip';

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
  gs: JSON.parse(env('CLEAN_GS', '[0.2,0.4,0.6,0.7,0.8,0.9,0.95]')) as number[],
  railTs: JSON.parse(env('CLEAN_RAIL', '[0.25, 0.5, 0.75]')) as number[],
  tuckTs: JSON.parse(env('CLEAN_TUCK', '[0.25, 0.5, 0.75]')) as number[],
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
          r = runRing({ ...OPTS, board, metric, skirt });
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

        // the distance to the body's rail and to today's mesh, s < 0.85
        const K = kernelOf(pb.k.board);
        const nU = 851;
        const nV = 21;
        const P = new Float64Array(3 * nU * nV);
        const seeds = new Float64Array(2 * nU * nV);
        for (let i = 0; i < nU; i++)
          for (let j = 0; j < nV; j++) {
            const u = (0.85 * i) / (nU - 1);
            const v = 1 + (2 * j) / (nV - 1);
            const p = surfacePoint(band, u, v);
            const k = i * nV + j;
            P.set([p.x, p.y, p.z], 3 * k);
            seeds.set([u, v], 2 * k);
          }
        const uv = new Float64Array(2 * nU * nV);
        const dist = new Float64Array(nU * nV);
        const failed = projectPointsToSurfaceInto(bodyBand, P, uv, dist, { seeds });
        let toBody = 0;
        let toBodyAt = 0;
        let toMesh = 0;
        let toMeshAt = 0;
        // past the nose's first 2 percent: where the six faces' body begins (clean-patches' NOSE_CUT)
        let toBody2 = 0;
        let toBody2At = 0;
        let toMesh2 = 0;
        for (let k = 0; k < nU * nV; k++) {
          if (dist[k]! > toBody) [toBody, toBodyAt] = [dist[k]!, seeds[2 * k]!];
          if (seeds[2 * k]! >= 0.02 && dist[k]! > toBody2)
            [toBody2, toBody2At] = [dist[k]!, seeds[2 * k]!];
          const dm = K.index.distance(P[3 * k]!, P[3 * k + 1]!, P[3 * k + 2]!, 1);
          if (dm > toMesh) [toMesh, toMeshAt] = [dm, seeds[2 * k]!];
          if (seeds[2 * k]! >= 0.02) toMesh2 = Math.max(toMesh2, dm);
        }
        // and back: the body's rail onto the ring
        for (let k = 0; k < nU * nV; k++) {
          const p = surfacePoint(bodyBand, seeds[2 * k]!, seeds[2 * k + 1]!);
          P.set([p.x, p.y, p.z], 3 * k);
        }
        const failed2 = projectPointsToSurfaceInto(band, P, uv, dist, { seeds });
        let back = 0;
        for (let k = 0; k < nU * nV; k++) back = Math.max(back, dist[k]!);
        out.push(
          `Distance for s <= 0.85: ring to the native body's rail (the native chain with the ring's widths, the paper's panel lines, per-column ties, scaled energy) ${f(10 * toBody, 4)} mm at s ${f(toBodyAt, 4)} (for s in [0.02, 0.85]: ${f(10 * toBody2, 4)} mm at s ${f(toBody2At, 4)}), body to ring ${f(10 * back, 4)} mm (${failed + failed2} projections not converged); ring to today's view mesh ${f(10 * toMesh, 4)} mm at s ${f(toMeshAt, 4)} (for s in [0.02, 0.85]: ${f(10 * toMesh2, 4)} mm)`,
          '',
        );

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
        const ringAt = (
          j: number,
          depth: number,
        ): { ring: number | null; today: number | null; deck: boolean; tuck: boolean } => {
          const [nx, ny] = normalAt(j);
          const px = d.x[j]! + depth * nx;
          const py = d.y[j]! + depth * ny;
          const s = d.s[j]!;
          const bw = Math.hypot(
            surfacePoint(band, s, 1).x - d.x[j]!,
            surfacePoint(band, s, 1).y - d.y[j]!,
          );
          const tw = Math.hypot(
            surfacePoint(band, s, 3).x - d.x[j]!,
            surfacePoint(band, s, 3).y - d.y[j]!,
          );
          const zd = heightOn(ring.net, px, py, s, 2 - Math.min(0.99, depth / bw), 1, 2);
          const zb = heightOn(ring.net, px, py, s, 2 + Math.min(0.99, depth / tw), 2, 3);
          const t = ray(px, Math.abs(py));
          return {
            ring: zd !== null && zb !== null ? zd - zb : null,
            today: t === null ? null : t.top - t.bottom,
            deck: zd !== null,
            tuck: zb !== null,
          };
        };
        const vertexAtX = (x: number, fromTail: boolean): number => {
          if (fromTail) {
            for (let j = nd - 1; j > 0; j--) if (d.x[j]! >= x) return j;
          } else {
            const xn = d.x[0]!;
            for (let j = 0; j < nd; j++) if (d.x[j]! <= xn - x) return j;
          }
          return -1;
        };
        const cellOf = (j: number, depth: number): string => {
          const t = ringAt(j, depth);
          const reach =
            !t.deck && !t.tuck
              ? 'beyond both feet'
              : !t.deck
                ? 'beyond the deck foot'
                : 'beyond the tuck foot';
          return `${t.ring === null ? reach : f(10 * t.ring, 2)} / ${t.today === null ? '-' : f(10 * t.today, 2)}`;
        };
        const depth = 0.1;
        out.push(
          `Wall thickness 1 mm in from the outline (mm), ring / today's view mesh, at x from each end (the outline point on the plus side; the stringer itself at 0):`,
          '',
          '| End | 0 | 0.1 cm | 0.5 cm | 1 cm | 2 cm | 3 cm |',
          '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
        );
        for (const fromTail of [true, false]) {
          const cells = [0, 0.1, 0.5, 1, 2, 3].map((x) => {
            const j = x === 0 ? (fromTail ? nd - 1 : 0) : vertexAtX(x, fromTail);
            return j < 0 ? '-' : cellOf(j, depth);
          });
          out.push(`| ${fromTail ? 'tail' : 'nose'} | ${cells.join(' | ')} |`);
        }
        out.push('');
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
            const t = ringAt(j, depth);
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
          `**Acceptance (${board})**: flips ${flips}; samples outside ${outside}; feet self-crossings ${crossD + crossT}; ring to body ${f(10 * toBody, 4)} mm for s <= 0.85 (${f(10 * toBody2, 4)} mm for s in [0.02, 0.85])`,
          '',
        );
        emit('ends-ring.md', out.join('\n'));
        expect(faces.length).toBeGreaterThan(0);
      }
    },
    3_600_000,
  );
});
