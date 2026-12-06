// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * One surface per element (docs/design/clean-patches.md): where the clean model's knots sit
 * along the board, what each element needs by itself, and the per-element layout built on the
 * Shortboard. A study, run on demand:
 *
 *   COMPILE_STUDY=1 PATCH_PART=<part> COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-patches.measure.test.ts
 *
 * Parts: `knots` (the shared knot vector's knots by region, and each design curve's own
 * adaptive need over the body alone and over each tip). The board and the net's options are the
 * clean probe's (`CLEAN_BOARD`, `CLEAN_GS`, `CLEAN_CONTOURS`, ...), defaulting to the paper's
 * probe board (contours as lines at the 7 fractions 0.2 to 0.95).
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  approximateCurve,
  boundaryContinuity,
  boundaryCurve,
  checkBrep,
  createScratch,
  DEFAULT_TOLERANCES,
  projectPointsToSurfaceInto,
  surfaceEvalGridInto,
  curvePoint,
  isoCurve,
  massProperties,
  principalCurvatures,
  splitSurface,
  surfaceDerivatives,
  swapUV,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsCurve, NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import type { RailsBoard } from '../trim/board';
import { describe, expect, it } from 'vitest';
import {
  apexRange,
  autoNotchZone,
  bodyFaces,
  buildCap,
  buildChain,
  chainLayout,
  brepOf,
  elementsFrom,
  elementsOf,
  halfOnLayout,
  mirrored,
  naturalApexRatios,
  rebuildColumns,
  reducedCuts,
  reducedOf,
  removeKnotV,
  tailSeam,
} from './test-support/clean-patches';
import { buildColumns } from './test-support/clean-net';
import { measureNet, REGIONS } from './test-support/fit-measure';
import { kernelOf } from './test-support/strip';
import { studyBoard } from './test-support/boards';
import type { Cap } from './test-support/clean-patches';
import type {
  ApexKind,
  Chain,
  ChainMetric,
  TieKind,
  TieOrders,
} from './test-support/clean-patches';
import { fairCap, foldGrid, foldScan } from './test-support/clean-tips';
import type { FoldRange } from './test-support/clean-tips';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { interiorOf, LAW_NAMES, tolOf } from './test-support/clean-curves';
import { runProbe } from './test-support/clean-probe';
import { runNative } from './test-support/clean-native';
import type { ProbeBase } from './test-support/clean-assemble';
import { containFace, containTolerance, planLoopOf } from './test-support/clean-contain';
import type { ContourKind, KChoice, ProbeOptions } from './test-support/clean-probe';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const PART = process.env.PATCH_PART ?? 'knots';
const OUT = process.env.COMPILE_OUT;
const env = (n: string, d: string): string => process.env[n] ?? d;

function emit(file: string, text: string): void {
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    appendFileSync(join(OUT, file), text + '\n');
  } else console.log(text);
}

const base = (): ProbeOptions => ({
  board: env('CLEAN_BOARD', 'shortboard'),
  gs: JSON.parse(env('CLEAN_GS', '[0.2,0.4,0.6,0.7,0.8,0.9,0.95]')) as number[],
  railTs: JSON.parse(env('CLEAN_RAIL', '[0.25, 0.5, 0.75]')) as number[],
  tuckTs: JSON.parse(env('CLEAN_TUCK', '[0.25, 0.5, 0.75]')) as number[],
  k: env('CLEAN_K', 'outline') as KChoice,
  contours: env('CLEAN_CONTOURS', 'lines') as ContourKind,
});

/**
 * The probe's source (`CLEAN_SOURCE`): `native` reads the board's authored data
 * (docs/design/clean-native.md), anything else today's engine (the first probes' route). Only the
 * parts that need no engine objects (`p.layout`, `p.seeds`, the kernel's mesh) take either.
 */
const runBase = (o: ProbeOptions): ProbeBase =>
  env('CLEAN_SOURCE', 'old') === 'native'
    ? runNative({
        ...o,
        k: env('CLEAN_K', 'rail') as KChoice,
        minData: Number(env('CLEAN_MIN', '2')),
      })
    : runProbe(o);

/** The stretches of s the layout gives to the nose cap, the body and the tail cap. */
const CUTS = JSON.parse(env('PATCH_CUTS', '[0.05, 0.95]')) as [number, number];
/** The cuts of a board: the nose's as set, the tail's by rule (`tailSeam`: before a notch's V). */
const cutsOf = (pb: {
  readonly k: { readonly board: RailsBoard };
  readonly O: NurbsCurve<2>;
}): [number, number] => [CUTS[0], tailSeam(pb.O, autoNotchZone(pb.k.board.outline), CUTS[1])];

/**
 * The control count a curve needs by itself over `[a, b]` of s, adaptive to `tol`: its samples
 * there (`ps`, `vals` with `dim` values each) refitted on the stretch alone, ends free.
 */
function ownCount(
  ps: ArrayLike<number>,
  vals: ArrayLike<number>,
  dim: 1 | 2 | 3,
  a: number,
  b: number,
  tol: number,
): number {
  const params: number[] = [];
  const pts: number[] = [];
  for (let e = 0; e < ps.length; e++) {
    const s = ps[e]!;
    if (s < a - 1e-12 || s > b + 1e-12) continue;
    params.push(s);
    for (let k = 0; k < dim; k++) pts.push(vals[e * dim + k]!);
  }
  // the samples' own first and last s span the fit's parameter range
  const s0 = params[0]!;
  const s1 = params[params.length - 1]!;
  for (let j = 0; j < params.length; j++) params[j] = (params[j]! - s0) / (s1 - s0);
  const r = approximateCurve(pts, dim, { params, tolerance: tol });
  if (!r.ok) throw new Error(`own fit: ${r.issues.map((i) => i.message).join('; ')}`);
  return r.value.curve.basis.count;
}

const DEG = 180 / Math.PI;

/** The fold test's grid, mapped onto `[a, b]` of u: uniform plus geometric runs to both ends. */
const gridOn = (a: number, b: number): Float64Array => foldGrid().map((g) => a + (b - a) * g);

/** The chain's four pieces as fold ranges (the deck and bottom are height fields over the plan). */
const CHAIN_RANGES: FoldRange[] = [
  { name: 'deck', v0: 0, v1: 1, planSign: -1 },
  { name: 'deck rail +', v0: 1, v1: 2, planSign: 0 },
  { name: 'tuck +', v0: 2, v1: 3, planSign: 0 },
  { name: 'bottom', v0: 3, v1: 4, planSign: 1 },
];

/**
 * `boundaryContinuity` with the second face's orientation chosen so that the two faces' normals
 * agree in the root-mean-square: the faces here are not oriented as one solid yet, and a face
 * read the wrong way round would show every point as a 180 degree normal angle.
 */
function orientedProfile(
  a: NurbsSurface,
  ea: SurfaceEdge,
  b: NurbsSurface,
  eb: SurfaceEdge,
): ReturnType<typeof boundaryContinuity> {
  const one = (same: boolean): ReturnType<typeof boundaryContinuity> =>
    boundaryContinuity(
      { surface: a, edge: ea, sameSense: true },
      { surface: b, edge: eb, sameSense: same },
    );
  const p = one(true);
  if (p.rms.normalAngle < Math.PI / 2) return p;
  const q = one(false);
  return q.rms.normalAngle < p.rms.normalAngle ? q : p;
}

/** Continuity along a natural-boundary seam: max normal angle (deg), max curvature jump (1/cm), where. */
function seamReading(
  a: NurbsSurface,
  ea: SurfaceEdge,
  b: NurbsSurface,
  eb: SurfaceEdge,
): { angle: number; at: number; curv: number; curvAt: number; gap: number; rmsAngle: number } {
  const p = orientedProfile(a, ea, b, eb);
  return {
    angle: p.max.normalAngle * DEG,
    at: p.argmax.normalAngle,
    curv: p.max.curvatureMismatch,
    curvAt: p.argmax.curvatureMismatch,
    gap: p.max.gap,
    rmsAngle: p.rms.normalAngle * DEG,
  };
}

/**
 * One row of the cap-seam table: the seam's G0 gap and largest normal angle (deg), then the
 * largest angle and curvature jump with the stretches within 0.1, 1 and 3 cm of either corner
 * left out (a three-sheet corner cannot be G1, so the seam is judged away from it).
 */
function cornerAwareRow(
  nm: string,
  A: NurbsSurface,
  ea: SurfaceEdge,
  B: NurbsSurface,
  eb: SurfaceEdge,
): string {
  const pr = orientedProfile(A, ea, B, eb);
  const edge = boundaryCurve(A, ea);
  const [t0, t1] = edge.basis.domain;
  const P0 = curvePoint(edge, t0) as { x: number; y: number; z: number };
  const P1 = curvePoint(edge, t1) as { x: number; y: number; z: number };
  let g1z = 0;
  let g1a = 0;
  let g1b = 0;
  let g2a = 0;
  let g2b = 0;
  for (let q = 0; q < pr.t.length; q++) {
    const P = curvePoint(edge, pr.t[q]!) as { x: number; y: number; z: number };
    const dc = Math.min(
      Math.hypot(P.x - P0.x, P.y - P0.y, P.z - P0.z),
      Math.hypot(P.x - P1.x, P.y - P1.y, P.z - P1.z),
    );
    const ang = pr.normalAngle[q]! * DEG;
    if (dc > 0.1) g1z = Math.max(g1z, ang);
    if (dc > 1) {
      g1a = Math.max(g1a, ang);
      g2a = Math.max(g2a, pr.curvatureMismatch[q]!);
    }
    if (dc > 3) {
      g1b = Math.max(g1b, ang);
      g2b = Math.max(g2b, pr.curvatureMismatch[q]!);
    }
  }
  return `| ${nm} | ${f(pr.max.gap)} | ${f(pr.max.normalAngle * DEG, 4)} | ${f(g1z, 4)} | ${f(g1a, 4)} | ${f(g1b, 4)} | ${f(pr.max.curvatureMismatch, 4)} | ${f(g2a, 4)} | ${f(g2b, 4)} |`;
}

/**
 * The spread round a corner point where several faces meet: each face `[S, u, v]` has the corner
 * at its parameter corner `(u, v)`; on each, points at distance about `eps` (cm) from the corner
 * in seven directions into the face. Returns the largest angle between their normals (each
 * face's normals turned to agree with the first face's at the corner) and the spread of their
 * mean curvatures.
 */
function cornerSpread(
  faces: readonly (readonly [NurbsSurface, number, number])[],
  eps: number,
): { angle: number; dH: number } {
  const ns: number[][] = [];
  const hs: number[] = [];
  let ref: number[] | null = null;
  for (const [S, u0, v0] of faces) {
    const [ua, ub] = S.u.domain;
    const [va, vb] = S.v.domain;
    const du = u0 === ua ? 1 : -1;
    const dv = v0 === va ? 1 : -1;
    const C = surfacePoint(S, u0, v0);
    const pts: [number, number][] = [];
    for (let k = 0; k < 7; k++) {
      const th = ((k + 0.5) / 7) * (Math.PI / 2);
      // the parameter radius at which the point is eps from the corner, by bisection
      let lo = 0;
      let hi = 1;
      const at = (r: number): [number, number] => [
        Math.min(ub, Math.max(ua, u0 + du * r * (ub - ua) * Math.cos(th))),
        Math.min(vb, Math.max(va, v0 + dv * r * (vb - va) * Math.sin(th))),
      ];
      for (let it = 0; it < 80; it++) {
        const m = 0.5 * (lo + hi);
        const [u, v] = at(m);
        const P = surfacePoint(S, u, v);
        if (Math.hypot(P.x - C.x, P.y - C.y, P.z - C.z) < eps) lo = m;
        else hi = m;
      }
      pts.push(at(lo));
    }
    const local: number[][] = [];
    const lh: number[] = [];
    for (const [u, v] of pts) {
      const c = principalCurvatures(S, u, v);
      if (c === null) continue;
      local.push([c.n.x, c.n.y, c.n.z]);
      lh.push(c.H);
    }
    if (local.length === 0) continue;
    let sgn = 1;
    if (ref === null) ref = local[0]!;
    else if (local[0]![0]! * ref[0]! + local[0]![1]! * ref[1]! + local[0]![2]! * ref[2]! < 0)
      sgn = -1;
    for (const n of local) ns.push(n.map((x) => sgn * x));
    for (const h of lh) hs.push(sgn * h);
  }
  let worst = 0;
  for (const a of ns)
    for (const b of ns)
      worst = Math.max(
        worst,
        Math.acos(Math.max(-1, Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!))) * DEG,
      );
  return { angle: worst, dH: Math.max(...hs) - Math.min(...hs) };
}

const f = (x: number, d = 3): string =>
  Math.abs(x) < 1e-3 && x !== 0 ? x.toExponential(1) : x.toFixed(d);

study('clean model: one surface per element', () => {
  it.runIf(PART === 'knots')(
    'the knots along the board, by region, and each design curve own need per region',
    () => {
      const p = runBase(base());
      const [sn, st] = CUTS;
      const knots = interiorOf(p.O);
      const region = (s: number): 0 | 1 | 2 => (s < sn ? 0 : s <= st ? 1 : 2);
      const counts = [0, 0, 0];
      for (const k of knots) counts[region(k)]!++;
      const xAt = (s: number): number => (curvePoint(p.O, s) as { x: number }).x;
      const out: string[] = [];
      out.push(
        `### ${base().board}: K has ${p.K.count} columns, ${knots.length} interior knots; cuts at s ${sn} (x ${xAt(sn).toFixed(1)} cm) and ${st} (x ${xAt(st).toFixed(1)} cm)`,
        '',
        `Interior knots of K: nose cap ${counts[0]}, body ${counts[1]}, tail cap ${counts[2]}`,
        '',
        '| s from | s to | x from (cm) | x to (cm) | knots |',
        '| ---: | ---: | ---: | ---: | ---: |',
      );
      const edges = [0, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
      edges.push(0.95, 0.97, 0.98, 0.99, 0.995, 1);
      for (let j = 0; j + 1 < edges.length; j++) {
        const a = edges[j]!;
        const b = edges[j + 1]!;
        const n = knots.filter((k) => k >= a && k < b).length;
        out.push(`| ${a} | ${b} | ${xAt(a).toFixed(1)} | ${xAt(b).toFixed(1)} | ${n} |`);
      }
      // each design curve's own adaptive need over each region, refitted on that stretch alone
      const T = p.today;
      const regions: [string, number, number][] = [
        ['nose cap', 0, sn],
        ['body', sn, st],
        ['tail cap', st, 1],
      ];
      out.push(
        '',
        "Own adaptive control count per region (each curve refitted on the region alone, ends free, at its budget; the outline to the dense outline, the band edge to the net's band-edge line at 4,001 s, the laws to today's samples)",
        '',
        '| Curve | Tolerance | Nose cap | Body | Tail cap | On K (whole) |',
        '| --- | ---: | ---: | ---: | ---: | ---: |',
      );
      const dense = { s: [] as number[], xy: [] as number[] };
      {
        // the outline curve itself, densely: what the outline needs per region
        for (let j = 0; j <= 8000; j++) {
          const s = j / 8000;
          const q = curvePoint(p.O, s) as { x: number; y: number };
          dense.s.push(s);
          dense.xy.push(q.x, q.y);
        }
      }
      const row = (name: string, tol: number, f: (a: number, b: number) => number): void => {
        const c = regions.map(([, a, b]) => f(a, b));
        out.push(`| ${name} | ${tol} | ${c[0]} | ${c[1]} | ${c[2]} | ${p.K.count} |`);
      };
      row('outline (2D)', CLEAN_BUDGET.curveFit, (a, b) =>
        ownCount(dense.s, dense.xy, 2, a, b, CLEAN_BUDGET.curveFit),
      );
      {
        const vBe = p.across.lines[p.across.bandEdge]!.v;
        const vTe = p.across.lines[p.across.tuckEdge]!.v;
        for (const [nm, v] of [
          ['band edge line (3D)', vBe],
          ['tuck edge line (3D)', vTe],
        ] as const) {
          const ss: number[] = [];
          const xyz: number[] = [];
          for (let j = 0; j <= 4000; j++) {
            const s = j / 4000;
            const q = surfacePoint(p.net, s, v);
            ss.push(s);
            xyz.push(q.x, q.y, q.z);
          }
          row(nm, CLEAN_BUDGET.curveFit, (a, b) =>
            ownCount(ss, xyz, 3, a, b, CLEAN_BUDGET.curveFit),
          );
        }
      }
      for (const name of LAW_NAMES)
        row(name, tolOf(name), (a, b) => ownCount(T.s, T.laws[name], 1, a, b, tolOf(name)));
      base().gs.forEach((g, j) => {
        row(`deck drop g ${g}`, CLEAN_BUDGET.curveFit, (a, b) =>
          ownCount(T.s, T.dropD[j]!, 1, a, b, CLEAN_BUDGET.curveFit),
        );
        row(`bottom rise g ${g}`, CLEAN_BUDGET.curveFit, (a, b) =>
          ownCount(T.s, T.riseB[j]!, 1, a, b, CLEAN_BUDGET.curveFit),
        );
      });
      emit('patches-knots.md', out.join('\n') + '\n');
      expect(p.K.count).toBeGreaterThan(4);
    },
    600_000,
  );

  it.runIf(PART === 'body')(
    'the body as chains of elements: ratios, construction, folds, seams',
    () => {
      const o = base();
      const p = runBase(o);
      const [sn, st] = cutsOf(p);
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const kinds = JSON.parse(env('PATCH_TIES', '["exact","column"]')) as TieKind[];
      const out: string[] = [];
      out.push(
        `### ${o.board}: body s ${sn} to ${st}; chain across ${lay.V.count} controls (deck ${lay.deck[1] - lay.deck[0] + 1}, rail ${lay.seamCp[1]! - lay.seamCp[0]! + 1}, tuck ${lay.seamCp[2]! - lay.seamCp[1]! + 1}, bottom ${lay.bottom[1] - lay.bottom[0] + 1}, sharing seam points)`,
        '',
      );
      const K = p.K;
      const greville = (i: number): number =>
        (K.knots[i + 1]! + K.knots[i + 2]! + K.knots[i + 3]!) / 3;
      const metrics = JSON.parse(env('PATCH_METRICS', '["parametric","scaled"]')) as ChainMetric[];
      const chains: Chain[] = kinds.flatMap((kind) =>
        metrics.map((m) => buildChain(p.builder, lay, kind, [sn, st], m)),
      );
      {
        // the natural ratios along the body (from the per-column chain's or recomputed)
        const ch = buildChain(p.builder, lay, 'column', [sn, st]);
        out.push(
          'Natural speed ratio at each seam over the body columns (right piece over left piece)',
          '',
          '| Seam | min | median | max | at s (max) | at s (min) |',
          '| --- | ---: | ---: | ---: | ---: | ---: |',
        );
        ['band edge', 'apex', 'tuck edge'].forEach((nm, k) => {
          const v: [number, number][] = [];
          for (let i = 0; i < K.count; i++) {
            const g = greville(i);
            if (g >= sn && g <= st) v.push([ch.lams[3 * i + k]!, g]);
          }
          v.sort((a, b) => a[0] - b[0]);
          out.push(
            `| ${nm} | ${f(v[0]![0])} | ${f(v[Math.floor(v.length / 2)]![0])} | ${f(v[v.length - 1]![0])} | ${f(v[v.length - 1]![1], 4)} | ${f(v[0]![1], 4)} |`,
          );
        });
        out.push('');
      }
      for (const ch of chains) {
        out.push(
          `#### ties: ${ch.kind}, energy ${ch.metric}; factor ${ch.ms.factor.toFixed(1)} ms, ${K.count} columns ${ch.ms.columns.toFixed(1)} ms; largest constraint residual ${ch.residual.toExponential(1)} cm`,
          '',
        );
        // folds on the body stretch of each piece
        const reads = foldScan(ch.net, CHAIN_RANGES, gridOn(sn, st));
        out.push(
          '| Piece | Plan Jacobian wrong | Normal flips | Skipped | Stretches of s with a finding |',
          '| --- | ---: | ---: | ---: | --- |',
        );
        for (const r of reads)
          out.push(
            `| ${r.name} | ${r.planWrong} | ${r.flips} | ${r.skipped} | ${r.runs.length === 0 ? '-' : r.runs.map(([a, b]) => `${f(a, 4)}-${f(b, 4)}`).join(', ')} |`,
          );
        out.push('');
        // seams between the body's faces
        const faces = bodyFaces(ch.net, sn, st);
        out.push(
          '| Seam (body faces) | G0 gap (cm) | G1: max normal angle (deg), at s | rms (deg) | G2: max curvature jump (1/cm), at s |',
          '| --- | ---: | --- | ---: | --- |',
        );
        [
          'band edge (deck / deck rail)',
          'apex (deck rail / tuck)',
          'tuck edge (tuck / bottom)',
        ].forEach((nm, k) => {
          const r = seamReading(faces[k]!, 'v1', faces[k + 1]!, 'v0');
          out.push(
            `| ${nm} | ${f(r.gap)} | ${f(r.angle, 4)}, ${f(r.at, 4)} | ${f(r.rmsAngle, 4)} | ${f(r.curv, 4)}, ${f(r.curvAt, 4)} |`,
          );
        });
        out.push('');
      }
      emit('patches-body.md', out.join('\n') + '\n');
      expect(chains.length).toBe(kinds.length * metrics.length);
    },
    1_200_000,
  );

  it.runIf(PART === 'apex')(
    'the rail as one piece: the apex tie at ratio 1, then the double knot out of the net',
    () => {
      const o = base();
      const p = runBase(o);
      const [sn, st] = cutsOf(p);
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const grid = gridOn(sn, st);
      const ranges: FoldRange[] = [
        ...CHAIN_RANGES,
        { name: 'rail + as one (v 1 to 3)', v0: 1, v1: 3, planSign: 0 },
      ];
      const seamNames = [
        'band edge (deck / deck rail)',
        'apex (deck rail / tuck)',
        'tuck edge (tuck / bottom)',
      ];
      const out: string[] = [
        `### ${o.board}: body s ${f(sn, 4)} to ${f(st, 4)}, column ties, scaled energy; the apex tie at the column's own ratio (tied) and at ratio 1 (c2). Default removal tolerance ${DEFAULT_TOLERANCES.point} cm.`,
        '',
      ];
      const foldTable = (net: NurbsSurface): void => {
        out.push(
          '| Piece | Plan Jacobian wrong | Normal flips | Skipped | Stretches of s with a finding |',
          '| --- | ---: | ---: | ---: | --- |',
        );
        for (const r of foldScan(net, ranges, grid))
          out.push(
            `| ${r.name} | ${r.planWrong} | ${r.flips} | ${r.skipped} | ${r.runs.length === 0 ? '-' : r.runs.map(([a, b]) => `${f(a, 4)}-${f(b, 4)}`).join(', ')} |`,
          );
        out.push('');
      };
      const seamTable = (net: NurbsSurface): void => {
        const faces = bodyFaces(net, sn, st);
        out.push(
          '| Seam (body faces) | G0 gap (cm) | G1: max normal angle (deg), at s | rms (deg) | G2: max curvature jump (1/cm), at s |',
          '| --- | ---: | --- | ---: | --- |',
        );
        seamNames.forEach((nm, k) => {
          const r = seamReading(faces[k]!, 'v1', faces[k + 1]!, 'v0');
          out.push(
            `| ${nm} | ${r.gap.toExponential(1)} | ${f(r.angle, 6)}, ${f(r.at, 4)} | ${f(r.rmsAngle, 6)} | ${r.curv.toExponential(2)}, ${f(r.curvAt, 4)} |`,
          );
        });
        out.push('');
      };
      const chains = (['tied', 'c2'] as const).map((apex) => ({
        apex,
        ch: buildChain(p.builder, lay, 'column', [sn, st], 'scaled', undefined, apex),
      }));
      {
        // the ratio the apex would take on its own (the tied chain's), column by column
        const K = p.K;
        const g = (i: number): number => (K.knots[i + 1]! + K.knots[i + 2]! + K.knots[i + 3]!) / 3;
        const rows: string[] = [];
        for (let i = 0; i < K.count; i++)
          if (g(i) >= sn && g(i) <= st && (i % 4 === 0 || g(i) > 0.8))
            rows.push(`${f(g(i), 4)}: ${f(chains[0]!.ch.lams[3 * i + 1]!, 3)}`);
        out.push(
          'The ratio the apex takes on its own in the tied chain (s: right speed over left speed)',
          '',
          rows.join(', '),
          '',
        );
      }
      for (const { apex, ch } of chains) {
        out.push(
          `#### apex ${apex}; factor ${ch.ms.factor.toFixed(1)} ms, ${p.K.count} columns ${ch.ms.columns.toFixed(1)} ms; largest constraint residual ${ch.residual.toExponential(1)} cm`,
          '',
        );
        foldTable(ch.net);
        seamTable(ch.net);
      }
      // what the apex ratio costs: the c2 net against the tied one at the same (u, v)
      const tied = chains[0]!.ch.net;
      const c2 = chains[1]!.ch.net;
      {
        const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
        const NV = 81;
        out.push(
          'The c2 net against the tied net, at the same (u, v): the largest distance between the two points (mm) and the largest part of it along the c2 surface normal (mm), with where',
          '',
          '| Piece | max distance (mm) | at s, v | max along normal (mm) | at s, v |',
          '| --- | ---: | --- | ---: | --- |',
        );
        for (const [name, v0, v1] of [
          ['deck', 0, 1],
          ['rail + (v 1 to 3)', 1, 3],
          ['bottom', 3, 4],
        ] as const) {
          const vs = Float64Array.from({ length: NV }, (_, j) => v0 + ((v1 - v0) * j) / (NV - 1));
          const a = new Float64Array(grid.length * NV * 9);
          const b = new Float64Array(grid.length * NV * 9);
          surfaceEvalGridInto(tied, grid, vs, 1, a, sc);
          surfaceEvalGridInto(c2, grid, vs, 1, b, sc);
          let dMax = 0;
          let dAt = '';
          let nMax = 0;
          let nAt = '';
          for (let i = 0; i < grid.length; i++)
            for (let j = 0; j < NV; j++) {
              const q = (i * NV + j) * 9;
              const dx = a[q]! - b[q]!;
              const dy = a[q + 1]! - b[q + 1]!;
              const dz = a[q + 2]! - b[q + 2]!;
              const d = Math.hypot(dx, dy, dz);
              if (d > dMax) {
                dMax = d;
                dAt = `${f(grid[i]!, 4)}, ${f(vs[j]!, 3)}`;
              }
              const nx = b[q + 4]! * b[q + 8]! - b[q + 5]! * b[q + 7]!;
              const ny = b[q + 5]! * b[q + 6]! - b[q + 3]! * b[q + 8]!;
              const nz = b[q + 3]! * b[q + 7]! - b[q + 4]! * b[q + 6]!;
              const l = Math.hypot(nx, ny, nz);
              if (!(l > 1e-14)) continue;
              const dn = Math.abs((dx * nx + dy * ny + dz * nz) / l);
              if (dn > nMax) {
                nMax = dn;
                nAt = `${f(grid[i]!, 4)}, ${f(vs[j]!, 3)}`;
              }
            }
          out.push(`| ${name} | ${f(10 * dMax, 5)} | ${dAt} | ${f(10 * nMax, 5)} | ${nAt} |`);
        }
        out.push('');
      }
      // the double knot out of the c2 net, then out of the tied net at growing tolerances
      const rm = removeKnotV(c2, 2, 2);
      out.push(
        `Removing the apex's double knot (v = 2) from the c2 net, every column: removed ${rm.removed} of 2, ${rm.failed.length} of ${p.K.count} columns fell short, certified deviation ${rm.maxDeviation.toExponential(2)} cm`,
        '',
        'The same removal on the tied net, at growing tolerances (cm)',
        '',
        '| tolerance | removed (least over columns) | columns short | certified deviation (cm) |',
        '| ---: | ---: | ---: | ---: |',
      );
      for (const tol of [1e-8, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1e-1]) {
        const r = removeKnotV(tied, 2, 2, { point: tol });
        out.push(
          `| ${tol} | ${r.removed} | ${r.failed.length} | ${r.maxDeviation.toExponential(2)} |`,
        );
      }
      out.push('');
      if (rm.removed === 2) {
        const net = rm.net;
        out.push(
          `The merged net: ${net.v.count} controls across (the c2 net's ${c2.v.count}), apex knot now multiplicity ${Array.from(net.v.knots).filter((k) => k === 2).length}`,
          '',
        );
        foldTable(net);
        seamTable(net);
        // the merged net against the c2 net it came from
        const sc = createScratch({ maxDegree: 3, maxDerivs: 0 });
        const vs = Float64Array.from({ length: 401 }, (_, j) => (4 * j) / 400);
        const a = new Float64Array(grid.length * vs.length * 3);
        const b = new Float64Array(grid.length * vs.length * 3);
        surfaceEvalGridInto(c2, grid, vs, 0, a, sc);
        surfaceEvalGridInto(net, grid, vs, 0, b, sc);
        let worst = 0;
        for (let q = 0; q < a.length; q += 3)
          worst = Math.max(
            worst,
            Math.hypot(a[q]! - b[q]!, a[q + 1]! - b[q + 1]!, a[q + 2]! - b[q + 2]!),
          );
        out.push(
          `Merged net against the c2 net, on the grid: largest distance ${worst.toExponential(2)} cm`,
          '',
        );
      }
      emit('patches-apex.md', out.join('\n') + '\n');
      expect(chains.length).toBe(2);
    },
    1_200_000,
  );

  it.runIf(PART === 'reduced')(
    'the board as six faces: each rail and each cap one piece (docs/design/clean-reduced.md)',
    () => {
      const o = base();
      const p = runBase(o);
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const ratios = naturalApexRatios(p.builder, lay);
      const [, apexHi] = apexRange(ratios.s, ratios.ratio, CLEAN_BUDGET.apexRatio);
      const notch = tailSeam(p.O, autoNotchZone(p.k.board.outline), CUTS[1]);
      const rule = reducedCuts(p, lay, CUTS[1]);
      const cuts: [number, number] = [
        env('PATCH_NOSE', '') === '' ? rule[0] : Number(env('PATCH_NOSE', '')),
        env('PATCH_TAIL', '') === '' ? rule[1] : Number(env('PATCH_TAIL', '')),
      ];
      const [sn, st] = cuts;
      const out: string[] = [
        `### ${o.board}: six faces; cuts s ${f(sn, 4)} (nose) and ${f(st, 4)} (tail); the apex rule (ratio within ${CLEAN_BUDGET.apexRatio} either way) ends the body at ${f(apexHi, 4)}, the notch rule at ${f(notch, 4)}`,
        '',
      ];
      const t0 = performance.now();
      const R = reducedOf(p.builder, lay, 'column', 'scaled', cuts);
      const ms = performance.now() - t0;
      const [deck, rail, bottom, , noseCap, tailCap] = R.faces.map((F) => F.surface) as [
        NurbsSurface,
        NurbsSurface,
        NurbsSurface,
        NurbsSurface,
        NurbsSurface,
        NurbsSurface,
      ];
      const maxMult = (b: {
        readonly knots: ArrayLike<number>;
        readonly degree: number;
      }): number => {
        const k = Array.from(b.knots).slice(b.degree + 1, b.knots.length - b.degree - 1);
        let m = 0;
        for (const x of k) m = Math.max(m, k.filter((y) => y === x).length);
        return m;
      };
      out.push(
        `Built in ${ms.toFixed(0)} ms. Removal of the apex's double knot, certified deviation (cm): body ${R.removal.body.toExponential(2)}, nose sheet ${R.removal.nose.toExponential(2)}, tail sheet ${R.removal.tail.toExponential(2)}`,
        '',
        '| Face | controls u x v | interior knot multiplicity, u / v |',
        '| --- | ---: | ---: |',
        ...R.faces.map(
          (F) =>
            `| ${F.name} | ${F.surface.u.count} x ${F.surface.v.count} | ${maxMult(F.surface.u as never)} / ${maxMult(F.surface.v as never)} |`,
        ),
        '',
      );
      // the same surfaces as the ten faces of the same chain
      const ten = elementsFrom(R.chain, cuts);
      {
        const worst = (A: NurbsSurface, B: NurbsSurface, v0: number, v1: number): number => {
          let w = 0;
          const [ua, ub] = A.u.domain;
          for (let i = 0; i <= 200; i++)
            for (let j = 0; j <= 60; j++) {
              const u = ua + ((ub - ua) * i) / 200;
              const v = v0 + ((v1 - v0) * j) / 60;
              const a = surfacePoint(A, u, v);
              const b = surfacePoint(B, u, v);
              w = Math.max(w, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
            }
          return w;
        };
        const tenBy = (nm: string): NurbsSurface => ten.faces.find((F) => F.name === nm)!.surface;
        out.push(
          'Against the ten faces cut from the same chain, at the same parameters (cm)',
          '',
          '| Face | largest distance |',
          '| --- | ---: |',
          `| deck | ${worst(deck, tenBy('deck'), 0, 1).toExponential(2)} |`,
          `| rail + over the deck rail (v 1 to 2) | ${worst(rail, tenBy('deck rail +'), 1, 2).toExponential(2)} |`,
          `| rail + over the tuck (v 2 to 3) | ${worst(rail, tenBy('tuck +'), 2, 3).toExponential(2)} |`,
          `| bottom | ${worst(bottom, tenBy('bottom'), 3, 4).toExponential(2)} |`,
          `| nose cap over its upper face (w 0 to 1/2) | ${worst(noseCap, ten.nose.upper, 0, 0.5).toExponential(2)} |`,
          `| nose cap over its lower face (w 1/2 to 1) | ${worst(noseCap, ten.nose.lower, 0.5, 1).toExponential(2)} |`,
          `| tail cap over its upper face (w 0 to 1/2) | ${worst(tailCap, ten.tail.upper, 0, 0.5).toExponential(2)} |`,
          `| tail cap over its lower face (w 1/2 to 1) | ${worst(tailCap, ten.tail.lower, 0.5, 1).toExponential(2)} |`,
          '',
        );
      }
      // the solid
      {
        const brep = brepOf(R.faces);
        const check = checkBrep(brep);
        const mp = massProperties(brep);
        const bTen = brepOf(ten.faces);
        const mTen = massProperties(bTen);
        out.push(
          `B-rep: ${brep.faces.length} faces, ${brep.edges.length} edges, ${brep.vertices.length} vertices; checkBrep ok ${check.ok}, max edge gap ${check.maxEdgeGap} cm, issues [${check.issues.map((i) => i.code).join(',')}]; volume ${(mp.volume.value / 1000).toFixed(6)} L against the ten faces' ${(mTen.volume.value / 1000).toFixed(6)} L (difference ${Math.abs(mp.volume.value - mTen.volume.value).toExponential(2)} cm3)`,
          '',
        );
      }
      // the tip: a cap's double knot across the stringer, can it go too (is the sheet C2 there)
      {
        out.push(
          '| Cap | tolerance (cm) | removed of 1 | columns short | certified deviation (cm) |',
          '| --- | ---: | ---: | ---: | ---: |',
        );
        for (const [nm, F] of [
          ['nose cap', noseCap],
          ['tail cap', tailCap],
        ] as const)
          for (const tol of [DEFAULT_TOLERANCES.point, 1e-5, 1e-4, 1e-3, 1e-2]) {
            const r = removeKnotV(swapUV(F), 0.5, 1, { point: tol });
            out.push(
              `| ${nm} | ${tol} | ${r.removed} | ${r.failed.length} | ${r.maxDeviation.toExponential(2)} |`,
            );
          }
        out.push('');
        // the sheet cut at the tip, the two halves read as faces: how smooth is the surface there
        out.push(
          '| Cap | across the tip: G0 gap (cm) | G1 max (deg) | G2 max curvature jump (1/cm) |',
          '| --- | ---: | ---: | ---: |',
        );
        for (const [nm, F] of [
          ['nose cap', noseCap],
          ['tail cap', tailCap],
        ] as const) {
          const [a, b] = splitSurface(F, 'u', 0.5);
          const r = seamReading(a, 'u1', b, 'u0');
          out.push(
            `| ${nm} | ${r.gap.toExponential(1)} | ${r.angle.toExponential(2)} | ${r.curv.toExponential(2)} |`,
          );
        }
        out.push('');
      }
      // folds
      {
        const bodyRanges: [string, NurbsSurface, number, number, -1 | 0 | 1][] = [
          ['deck', deck, 0, 1, -1],
          ['rail +', rail, 1, 3, 0],
          ['bottom', bottom, 3, 4, 1],
        ];
        out.push(
          '| Face | Plan Jacobian wrong | Normal flips | Skipped | Stretches of s with a finding |',
          '| --- | ---: | ---: | ---: | --- |',
        );
        for (const [nm, F, v0, v1, ps] of bodyRanges) {
          const r = foldScan(F, [{ name: nm, v0, v1, planSign: ps }], gridOn(sn, st))[0]!;
          out.push(
            `| ${nm} | ${r.planWrong} | ${r.flips} | ${r.skipped} | ${r.runs.length === 0 ? '-' : r.runs.map(([a, b]) => `${f(a, 4)}-${f(b, 4)}`).join(', ')} |`,
          );
        }
        out.push('');
        out.push(
          '| Cap | Normal flips (runs to the u ends) | Normal flips (runs to the w ends) | Skipped | Where (u or w) |',
          '| --- | ---: | ---: | ---: | --- |',
        );
        for (const [nm, F] of [
          ['nose cap', noseCap],
          ['tail cap', tailCap],
        ] as const) {
          const a = foldScan(F, [{ name: nm, v0: 0, v1: 1, planSign: 0 }], gridOn(0, 1))[0]!;
          const b = foldScan(
            swapUV(F),
            [{ name: nm, v0: 0, v1: 1, planSign: 0 }],
            gridOn(0, 1),
          )[0]!;
          out.push(
            `| ${nm} | ${a.flips} | ${b.flips} | ${a.skipped + b.skipped} | ${[...a.runs.map(([x, y]) => `u ${f(x, 4)}-${f(y, 4)}`), ...b.runs.map(([x, y]) => `w ${f(x, 4)}-${f(y, 4)}`)].join(', ') || '-'} |`,
          );
        }
        out.push('');
      }
      // seams
      {
        out.push(
          '| Seam | G0 gap (cm) | G1: max normal angle (deg), at s | rms (deg) | G2: max curvature jump (1/cm), at s |',
          '| --- | ---: | --- | ---: | --- |',
        );
        for (const [nm, A, ea, B, eb] of [
          ['band edge + (deck / rail)', deck, 'v1', rail, 'v0'],
          ['tuck edge + (rail / bottom)', rail, 'v1', bottom, 'v0'],
        ] as const) {
          const r = seamReading(A, ea, B, eb);
          out.push(
            `| ${nm} | ${r.gap.toExponential(1)} | ${f(r.angle, 4)}, ${f(r.at, 4)} | ${f(r.rmsAngle, 4)} | ${f(r.curv, 4)}, ${f(r.curvAt, 4)} |`,
          );
        }
        out.push('');
        const railMirror = mirrored(rail);
        for (const [end, cap] of [
          ['nose', noseCap],
          ['tail', tailCap],
        ] as const) {
          const at = end === 'nose' ? 'u0' : 'u1';
          out.push(
            `#### ${end} cap seams`,
            '',
            '| Seam | G0 gap (cm) | G1 max (deg) | G1 more than 0.1 cm from a corner (deg) | more than 1 cm (deg) | more than 3 cm (deg) | G2 max jump (1/cm) | G2 more than 1 cm (1/cm) | more than 3 cm (1/cm) |',
            '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
            cornerAwareRow('deck end', cap, 'v0', deck, at),
            cornerAwareRow('side end +', cap, 'u0', rail, at),
            cornerAwareRow('side end -', cap, 'u1', railMirror, at),
            cornerAwareRow('bottom end', cap, 'v1', bottom, at),
            '',
          );
          const uc = end === 'nose' ? sn : st;
          const corners: [string, [NurbsSurface, number, number][]][] = [
            [
              'band edge + (deck, rail, cap)',
              [
                [deck, uc, 1],
                [rail, uc, 1],
                [cap, 0, 0],
              ],
            ],
            [
              'tuck edge + (rail, bottom, cap)',
              [
                [rail, uc, 3],
                [bottom, uc, 3],
                [cap, 0, 1],
              ],
            ],
          ];
          const epss = [1, 0.1, 0.01, 1e-3, 1e-4];
          out.push(
            `| Corner | ${epss.map((e) => `normal spread at ${e} cm (deg)`).join(' | ')} |`,
            `| --- | ${epss.map(() => '---:').join(' | ')} |`,
          );
          for (const [nm, fs] of corners) {
            out.push(
              `| ${nm} | ${epss.map((e) => cornerSpread(fs, e).angle.toFixed(3)).join(' | ')} |`,
              `| ${nm}, the cap alone | ${epss.map((e) => cornerSpread([fs[2]!], e).angle.toFixed(3)).join(' | ')} |`,
            );
          }
          out.push('');
        }
      }
      // inside the plan (a tail's V cut-out)
      {
        const L = planLoopOf(p.k.board);
        const tol = containTolerance(L);
        const rows: string[] = [];
        let any = 0;
        for (const F of R.faces) {
          const r = containFace(F.name, F.surface, L, 160, 60, tol);
          any += r.outside;
          rows.push(`${F.name} ${r.outside}/${r.samples} (worst ${f(r.worst, 4)})`);
        }
        out.push(
          `Inside the plan loop, tolerance ${f(tol, 4)} cm: ${any} samples outside; ${rows.join('; ')}`,
          '',
        );
      }
      emit('patches-reduced.md', out.join('\n') + '\n');
      expect(R.faces.length).toBe(6);
    },
    1_200_000,
  );

  it.runIf(PART === 'crease')(
    'a seam without its curvature tie at the thin tuck: does the plain-energy fold go (crease-probe.md)',
    () => {
      const o = base();
      const p = runBase(o);
      const [sn, st] = CUTS;
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const K = p.K;
      const onset = Number(env('CREASE_FROM', '0.9'));
      const greville = (i: number): number =>
        (K.knots[i + 1]! + K.knots[i + 2]! + K.knots[i + 3]!) / 3;
      // The first masked column, and the knot where its basis function starts: before that knot
      // the surface does not depend on any masked column, so it must equal the base's exactly.
      let first = 0;
      while (greville(first) < onset) first++;
      const untouched = K.knots[first]!;
      const both: TieOrders = [1, 2];
      const cells: { name: string; metric: ChainMetric; keep?: readonly TieOrders[] }[] = [
        { name: '0 base, plain energy', metric: 'parametric' },
        { name: '0s base, scaled energy', metric: 'scaled' },
        {
          name: '1 tuck edge keeps the tangent tie only',
          metric: 'parametric',
          keep: [both, both, [1]],
        },
        {
          name: '2 apex and tuck edge keep the tangent tie only',
          metric: 'parametric',
          keep: [both, [1], [1]],
        },
        {
          name: '3 apex and tuck edge keep no tie',
          metric: 'parametric',
          keep: [both, [], []],
        },
      ];
      type Reading = ReturnType<typeof seamReading>;
      const read = (net: NurbsSurface, a: number, b: number): Reading[] => {
        const faces = bodyFaces(net, a, b);
        return [0, 1, 2].map((k) => seamReading(faces[k]!, 'v1', faces[k + 1]!, 'v0'));
      };
      const same = (x: Reading, y: Reading): boolean =>
        x.angle === y.angle &&
        x.at === y.at &&
        x.curv === y.curv &&
        x.curvAt === y.curvAt &&
        x.gap === y.gap &&
        x.rmsAngle === y.rmsAngle;
      const seamNames = [
        'band edge (deck / deck rail)',
        'apex (deck rail / tuck)',
        'tuck edge (tuck / bottom)',
      ];
      const out: string[] = [
        `### ${o.board}: body s ${sn} to ${st}, per-column ties. The masked stretch is the columns with s at least ${onset} (column ${first} of ${K.count}, s ${f(greville(first), 4)}). Before the knot at s ${f(untouched, 4)} the surface does not depend on them: window A is s ${sn} to ${f(untouched, 4)}, window B is ${f(untouched, 4)} to ${st}.`,
        '',
      ];
      interface Summary {
        readonly name: string;
        readonly masked: boolean;
        readonly flips: number;
        readonly tuckFlips: number;
        readonly planWrong: number;
        readonly residual: number;
        readonly a: Reading[];
        readonly b: Reading[];
      }
      const summaries: Summary[] = [];
      for (const c of cells) {
        const ch = buildChain(
          p.builder,
          lay,
          'column',
          [sn, st],
          c.metric,
          c.keep === undefined ? undefined : { from: onset, keep: c.keep },
        );
        if (summaries.length === 0) {
          out.push(
            'Tuck plan width (apex to tuck edge), from the base cell',
            '',
            '| s | width (mm) |',
            '| ---: | ---: |',
          );
          for (const s of [0.8, 0.85, 0.9, 0.92, 0.93, 0.95]) {
            const P0 = surfacePoint(ch.net, s, 2);
            const P1 = surfacePoint(ch.net, s, 3);
            out.push(`| ${s} | ${f(10 * Math.hypot(P1.x - P0.x, P1.y - P0.y))} |`);
          }
          out.push('');
        }
        out.push(
          `#### cell ${c.name}; factor ${ch.ms.factor.toFixed(1)} ms, ${K.count} columns ${ch.ms.columns.toFixed(1)} ms; largest constraint residual ${ch.residual.toExponential(1)} cm`,
          '',
        );
        const reads = foldScan(ch.net, CHAIN_RANGES, gridOn(sn, st));
        out.push(
          '| Piece | Plan Jacobian wrong | Normal flips | Skipped | Stretches of s with a finding |',
          '| --- | ---: | ---: | ---: | --- |',
        );
        for (const r of reads)
          out.push(
            `| ${r.name} | ${r.planWrong} | ${r.flips} | ${r.skipped} | ${r.runs.length === 0 ? '-' : r.runs.map(([a, b]) => `${f(a, 4)}-${f(b, 4)}`).join(', ')} |`,
          );
        out.push('');
        const a = read(ch.net, sn, untouched);
        const b = read(ch.net, untouched, st);
        out.push(
          '| Seam | Window | G0 gap (cm) | G1: max normal angle (deg), at s | rms (deg) | G2: max curvature jump (1/cm), at s |',
          '| --- | --- | ---: | --- | ---: | --- |',
        );
        for (const [w, rs] of [
          ['A', a],
          ['B', b],
        ] as const)
          rs.forEach((r, k) =>
            out.push(
              `| ${seamNames[k]} | ${w} | ${f(r.gap)} | ${f(r.angle, 4)}, ${f(r.at, 4)} | ${f(r.rmsAngle, 4)} | ${f(r.curv, 4)}, ${f(r.curvAt, 4)} |`,
            ),
          );
        out.push('');
        summaries.push({
          name: c.name,
          masked: c.keep !== undefined,
          flips: reads.reduce((n, r) => n + r.flips, 0),
          tuckFlips: reads.find((r) => r.name === 'tuck +')?.flips ?? 0,
          planWrong: reads.reduce((n, r) => n + r.planWrong, 0),
          residual: ch.residual,
          a,
          b,
        });
      }
      // The pre-registered rules (docs/design/crease-probe.md, section 4), read by the code.
      const base0 = summaries[0]!;
      out.push(
        '#### The rules of section 4, as read by the code',
        '',
        '| Cell | Flips (all pieces) | Tuck flips | Plan Jacobian faults | P1 fold | P2 window A equals the base | G1 apex, window B (deg) | G1 tuck edge, window B (deg) | P3 G1 | Residual (cm) | P5 |',
        '| --- | ---: | ---: | ---: | --- | --- | ---: | ---: | --- | ---: | --- |',
      );
      for (const s of summaries) {
        const p1 = s.flips === 0 && s.planWrong === 0;
        const p2 = s.a.every((r, k) => same(r, base0.a[k]!));
        const p3 = [1, 2].every(
          (k) => s.b[k]!.angle <= Math.max(base0.b[k]!.angle, CLEAN_BUDGET.g1Degrees),
        );
        const p5 = s.residual <= 5e-8;
        out.push(
          `| ${s.name} | ${s.flips} | ${s.tuckFlips} | ${s.planWrong} | ${p1 ? 'pass' : 'fail'} | ${s.masked ? (p2 ? 'pass' : 'fail') : '-'} | ${f(s.b[1]!.angle, 4)} | ${f(s.b[2]!.angle, 4)} | ${s.masked ? (p3 ? 'pass' : 'fail') : '-'} | ${s.residual.toExponential(1)} | ${p5 ? 'pass' : 'fail'} |`,
        );
      }
      out.push('');
      emit('patches-crease.md', out.join('\n') + '\n');
      expect(summaries.length).toBe(cells.length);
      // P5: a misaligned values array, or a masked solve that lost its lines, shows here
      for (const s of summaries) expect(s.residual).toBeLessThanOrEqual(5e-8);
    },
    1_200_000,
  );

  it.runIf(PART === 'notch')(
    "the faces against the outline: nothing may cover a tail's V cut-out (docs/design/clean-patches.md, section 5)",
    () => {
      const o = base();
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const boards = ['shortboard', 'fish-shortboard', 'swallow-shortboard'];
      const trials: [string, [number, number]][] = JSON.parse(env('NOTCH_TRIALS', '[]')) as [
        string,
        [number, number],
      ][];
      const rows: string[] = [
        '| board | cuts | face | outside | worst (cm) | at x, y (cm) |',
        '| --- | --- | --- | ---: | ---: | --- |',
      ];
      const runs: [string, [number, number]][] =
        trials.length > 0 ? trials : boards.map((b) => [b, [-1, -1]]);
      for (const [board, trial] of runs) {
        const pb = runBase({ ...o, board });
        const cuts = trial[0] < 0 ? cutsOf(pb) : trial;
        const L = planLoopOf(pb.k.board);
        const tol = containTolerance(L);
        const el = elementsOf(pb.builder, lay, 'column', 'scaled', cuts);
        let any = 0;
        for (const F of el.faces) {
          const r = containFace(F.name, F.surface, L, 160, 60, tol);
          any += r.outside;
          if (r.outside > 0 || r.worst > 0.5 * tol)
            rows.push(
              `| ${board} | ${cuts.join(', ')} | ${F.name} | ${r.outside} / ${r.samples} | ${f(r.worst, 4)} | ${
                r.at ? `${f(r.at.x, 2)}, ${f(r.at.y, 2)}` : ''
              } |`,
            );
        }
        rows.push(
          `| ${board} | ${cuts.join(', ')} | **all faces** | ${any} | tolerance ${f(tol, 4)} | |`,
        );
      }
      emit('notch-containment.md', rows.join('\n'));
    },
    1_200_000,
  );

  it.runIf(PART === 'captrial')(
    "a notched tail's cap against its spare knots in w and its stations: where the stringer's meridian backtracks into the V (docs/design/clean-patches.md, section 5)",
    () => {
      const o = base();
      const pb = runBase(o);
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const [sn, st] = cutsOf(pb);
      const ch = buildChain(pb.builder, lay, 'column', [sn, st], 'scaled');
      const L = planLoopOf(pb.k.board);
      const tol = containTolerance(L);
      // the crotch: where the outline ends (the tail's end of the plus side's outline)
      const xc = (curvePoint(pb.O, 1) as { x: number }).x;
      const trials = JSON.parse(
        env(
          'CAP_TRIALS',
          JSON.stringify(
            [0, 1, 2, 3].flatMap((spare) => [2, 3, 4, 5].map((stations) => ({ spare, stations }))),
          ),
        ),
      ) as { spare: number; stations: number }[];
      const rows: string[] = [
        `### ${o.board}: tail seam s ${f(st, 4)}, crotch x ${f(xc, 4)} cm, containment tolerance ${f(tol, 4)} cm`,
        '',
        '| spare knots in w | stations | stringer least x less crotch x (cm) | upper outside (worst cm) | lower outside (worst cm) | normal flips | constraint residual (cm) |',
        '| ---: | ---: | ---: | --- | --- | ---: | ---: |',
      ];
      const deckStringer = isoCurve(ch.net, 'v', 0.5);
      const bottomStringer = isoCurve(ch.net, 'v', 3.5);
      for (const t of trials) {
        try {
          const cap = buildCap(ch.net, {
            end: 'tail',
            sc: st,
            deckStringer,
            bottomStringer,
            stations: t.stations,
            spareW: t.spare,
          });
          let least = Infinity;
          for (let j = 0; j <= 400; j++)
            least = Math.min(least, surfacePoint(cap.sheet, 0.5, j / 400).x);
          const up = containFace('upper', cap.upper, L, 160, 60, tol);
          const lo = containFace('lower', cap.lower, L, 160, 60, tol);
          const fold = foldScan(
            cap.sheet,
            [{ name: 'cap', v0: 0, v1: 1, planSign: 0 }],
            gridOn(0, 1),
          )[0]!;
          rows.push(
            `| ${t.spare} | ${t.stations} | ${f(least - xc, 4)} | ${up.outside} (${f(up.worst, 4)}) | ${lo.outside} (${f(lo.worst, 4)}) | ${fold.flips} | ${cap.residual.toExponential(1)} |`,
          );
        } catch (e) {
          rows.push(`| ${t.spare} | ${t.stations} | ${(e as Error).message} | | | | |`);
        }
      }
      emit('notch-cap-trials.md', rows.join('\n') + '\n');
    },
    1_200_000,
  );

  it.runIf(PART === 'viz')(
    'the board and the thin tuck as compact grids for a 3D viewer (crease-probe.md)',
    () => {
      const o = base();
      const p = runBase(o);
      const [sn, st] = CUTS;
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      // `VIZ_LAYOUT=reduced`: each board as its six faces (docs/design/clean-reduced.md), each with
      // its own cuts; otherwise the ten faces
      const layout = env('VIZ_LAYOUT', 'ten');
      const cutsByBoard: Record<string, [number, number]> = {};
      const b64 = (a: Int8Array | Int16Array): string =>
        Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
      /**
       * `S` on a uniform grid over `[u0, u1] x [v0, v1]`, v running fastest, as Int16 within the
       * grid's own box (a viewer decodes `lo + (q + 32768) / 65535 * (hi - lo)`): about 1e-5 of
       * the box's size, far below what is drawn.
       */
      const pack = (
        S: NurbsSurface,
        [u0, u1]: readonly [number, number],
        [v0, v1]: readonly [number, number],
        nu: number,
        nv: number,
      ): { box: number[]; pos: string } => {
        const P = new Float64Array(3 * nu * nv);
        for (let i = 0; i < nu; i++)
          for (let j = 0; j < nv; j++) {
            const q = surfacePoint(
              S,
              u0 + ((u1 - u0) * i) / (nu - 1),
              v0 + ((v1 - v0) * j) / (nv - 1),
            );
            P.set([q.x, q.y, q.z], 3 * (i * nv + j));
          }
        const lo = [Infinity, Infinity, Infinity];
        const hi = [-Infinity, -Infinity, -Infinity];
        for (let k = 0; k < P.length; k++) {
          lo[k % 3] = Math.min(lo[k % 3]!, P[k]!);
          hi[k % 3] = Math.max(hi[k % 3]!, P[k]!);
        }
        // the box as written is the box used, so the viewer decodes against exactly it
        const box = [
          ...lo.map((x) => Math.floor(x * 1e6) / 1e6),
          ...hi.map((x) => Math.ceil(x * 1e6) / 1e6),
        ];
        const q = new Int16Array(P.length);
        for (let k = 0; k < P.length; k++) {
          const a = k % 3;
          q[k] = Math.round(
            ((P[k]! - box[a]!) / Math.max(box[a + 3]! - box[a]!, 1e-9)) * 65535 - 32768,
          );
        }
        return { box, pos: b64(q) };
      };

      // The board: ten faces each, the engine's one fold-free construction (per-column ties, scaled
      // energy). The short boards the repo already holds, the probe's board first. The layout was
      // studied on the Shortboard alone, so the other two are built with its settings and a board
      // that does not build is written as an error record, not dropped.
      const SHORT_BOARDS = [
        o.board,
        ...['shortboard', 'fish-shortboard', 'swallow-shortboard'].filter((n) => n !== o.board),
      ];
      interface FaceRec {
        readonly k: 'face';
        readonly board: string;
        readonly name: string;
        readonly group: string;
        readonly nu: number;
        readonly nv: number;
        readonly box: number[];
        readonly pos: string;
      }
      interface ErrorRec {
        readonly k: 'error';
        readonly board: string;
        readonly message: string;
      }
      const faces = SHORT_BOARDS.flatMap((board): (FaceRec | ErrorRec)[] => {
        try {
          const pb = board === o.board ? p : runBase({ ...o, board });
          if (layout === 'reduced') {
            const cuts = reducedCuts(pb, lay, CUTS[1]);
            cutsByBoard[board] = cuts;
            const R = reducedOf(pb.builder, lay, 'column', 'scaled', cuts);
            // odd counts, so that the tip (u = 1/2) and the apex (w = 1/2, v = 2) are sampled rows
            return R.faces.map((F): FaceRec => {
              const n = F.name;
              const [nuF, nvF] = n.startsWith('rail')
                ? [160, 21]
                : n === 'deck' || n === 'bottom'
                  ? [160, 30]
                  : [29, 57];
              const group = n.startsWith('rail')
                ? 'rails'
                : n.startsWith('nose')
                  ? 'nose'
                  : n.startsWith('tail')
                    ? 'tail'
                    : n;
              return {
                k: 'face',
                board,
                name: n,
                group,
                nu: nuF,
                nv: nvF,
                ...pack(F.surface, F.surface.u.domain, F.surface.v.domain, nuF, nvF),
              };
            });
          }
          const el = elementsOf(pb.builder, lay, 'column', 'scaled', cutsOf(pb));
          return el.faces.map((F): FaceRec => {
            const n = F.name;
            const [nuF, nvF] = n.startsWith('deck rail')
              ? [160, 14]
              : n.startsWith('tuck')
                ? [160, 6]
                : n === 'deck' || n === 'bottom'
                  ? [160, 30]
                  : [28, 28];
            const group = n.startsWith('deck rail')
              ? 'rails'
              : n.startsWith('tuck')
                ? 'tucks'
                : n.startsWith('nose')
                  ? 'nose'
                  : n.startsWith('tail')
                    ? 'tail'
                    : n;
            return {
              k: 'face',
              board,
              name: n,
              group,
              nu: nuF,
              nv: nvF,
              ...pack(F.surface, F.surface.u.domain, F.surface.v.domain, nuF, nvF),
            };
          });
        } catch (e) {
          return [{ k: 'error', board, message: e instanceof Error ? e.message : String(e) }];
        }
      });

      // the tuck: its ribbon in each cell of the crease part, with where it runs backwards
      const onset = Number(env('CREASE_FROM', '0.9'));
      const both: TieOrders = [1, 2];
      const defs: {
        id: string;
        title: string;
        ties: string;
        metric: ChainMetric;
        keep?: readonly TieOrders[];
      }[] = [
        { id: '0', title: 'Base', ties: 'every tie, plain energy', metric: 'parametric' },
        {
          id: '0s',
          title: 'Scaled energy',
          ties: 'every tie, energy weighed by piece size',
          metric: 'scaled',
        },
        {
          id: '1',
          title: 'Cell 1',
          ties: 'tuck edge keeps the tangent tie only, plain energy',
          metric: 'parametric',
          keep: [both, both, [1]],
        },
        {
          id: '2',
          title: 'Cell 2',
          ties: 'apex and tuck edge keep the tangent tie only, plain energy',
          metric: 'parametric',
          keep: [both, [1], [1]],
        },
        {
          id: '3',
          title: 'Cell 3',
          ties: 'apex and tuck edge keep no tie, plain energy',
          metric: 'parametric',
          keep: [both, [], []],
        },
      ];
      const [U0, U1, nu, nv] = [0.89, 0.95, 160, 33] as const;
      const cells = defs.map((d) => {
        const ch = buildChain(
          p.builder,
          lay,
          'column',
          [sn, st],
          d.metric,
          d.keep === undefined ? undefined : { from: onset, keep: d.keep },
        );
        // The cosine between the piece's direction across and its own apex-to-edge chord (the
        // `tuckdiag` measure): below 0 the piece runs backwards, which is the fold. And the speed
        // across, |Sv| in mm per unit of v, as 1000 log10 so that three decades fit an Int16.
        const cos = new Int8Array(nu * nv);
        const spd = new Int16Array(nu * nv);
        for (let i = 0; i < nu; i++) {
          const u = U0 + ((U1 - U0) * i) / (nu - 1);
          const A = surfacePoint(ch.net, u, 2);
          const E = surfacePoint(ch.net, u, 3);
          const c = [E.x - A.x, E.y - A.y, E.z - A.z];
          const L = Math.hypot(c[0]!, c[1]!, c[2]!);
          for (let j = 0; j < nv; j++) {
            // the strip's own derivative: at its last sample the default side (right) is the bottom's
            const Sv = surfaceDerivatives(
              ch.net,
              u,
              2 + j / (nv - 1),
              1,
              j === nv - 1 ? { v: 'left' } : undefined,
            ).Sv;
            const sp = Math.hypot(Sv.x, Sv.y, Sv.z);
            const k = (Sv.x * c[0]! + Sv.y * c[1]! + Sv.z * c[2]!) / (sp * L);
            cos[i * nv + j] = Math.round(127 * Math.max(-1, Math.min(1, k)));
            spd[i * nv + j] = Math.round(1000 * Math.log10(Math.max(10 * sp, 1e-6)));
          }
        }
        const tuck = foldScan(ch.net, CHAIN_RANGES, gridOn(sn, st)).find(
          (r) => r.name === 'tuck +',
        )!;
        return {
          k: 'cell',
          id: d.id,
          title: d.title,
          ties: d.ties,
          nu,
          nv,
          u0: U0,
          u1: U1,
          flips: tuck.flips,
          runs: tuck.runs.map(([a, b]) => [Number(a.toFixed(4)), Number(b.toFixed(4))]),
          ...pack(ch.net, [U0, U1], [2, 3], nu, nv),
          cos: b64(cos),
          spd: b64(spd),
        };
      });
      // a first record the viewer reads its labels from: the cuts and the masked stretch's onset
      const meta = {
        k: 'meta',
        board: o.board,
        cuts: [sn, st],
        onset,
        window: [U0, U1],
        ...(layout === 'reduced' ? { layout, cutsByBoard } : {}),
      };
      emit(
        'viz-data.json',
        '[\n' + [meta, ...faces, ...cells].map((r) => JSON.stringify(r)).join(',\n') + '\n]',
      );
      // the probe's own board: its ten faces, and the crease part's tuck flips cell by cell
      expect(faces.filter((r) => r.k === 'face' && r.board === o.board).length).toBe(
        layout === 'reduced' ? 6 : 10,
      );
      if (o.board === 'shortboard') expect(cells.map((c) => c.flips)).toEqual([27, 0, 42, 47, 132]);
      for (const r of faces)
        if (r.k === 'error') console.log(`viz: ${r.board} did not build: ${r.message}`);
    },
    1_200_000,
  );

  it.runIf(PART === 'tuckdiag')(
    'the tuck near the tail: are its lines in order, and does the piece run backwards between them',
    () => {
      const o = base();
      const p = runBase(o);
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const kind = env('PATCH_TIE', 'column') as TieKind;
      const ch = buildChain(
        p.builder,
        lay,
        kind,
        CUTS,
        env('PATCH_METRIC', 'parametric') as ChainMetric,
      );
      const out: string[] = [
        `### tuck near the tail (${kind} ties, ${ch.metric} energy): line chords and the piece's derivative across`,
        '',
        '| s | tuck width (mm) | line chords turning back (pairs) | worst chord angle (deg) | Sv against the apex-to-edge chord: min (fraction) | at v |',
        '| ---: | ---: | ---: | ---: | ---: | ---: |',
      ];
      const tv = [2, 2.25, 2.5, 2.75, 3];
      for (let q = 0; q <= 30; q++) {
        const s = 0.92 + (0.035 * q) / 30;
        const P = tv.map((v) => surfacePoint(ch.net, s, v));
        const ch0 = [P[4]!.x - P[0]!.x, P[4]!.y - P[0]!.y, P[4]!.z - P[0]!.z];
        const L = Math.hypot(ch0[0]!, ch0[1]!, ch0[2]!);
        let back = 0;
        let worst = 0;
        for (let k = 0; k + 2 < P.length; k++) {
          const a = [P[k + 1]!.x - P[k]!.x, P[k + 1]!.y - P[k]!.y, P[k + 1]!.z - P[k]!.z];
          const b = [
            P[k + 2]!.x - P[k + 1]!.x,
            P[k + 2]!.y - P[k + 1]!.y,
            P[k + 2]!.z - P[k + 1]!.z,
          ];
          const c =
            (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) /
            (Math.hypot(a[0]!, a[1]!, a[2]!) * Math.hypot(b[0]!, b[1]!, b[2]!));
          const ang = Math.acos(Math.max(-1, Math.min(1, c))) * DEG;
          worst = Math.max(worst, ang);
          if (c < 0) back++;
        }
        let min = Infinity;
        let at = 0;
        for (let j = 0; j <= 200; j++) {
          const v = 2 + j / 200;
          const d = surfaceDerivatives(ch.net, s, v, 1);
          const sp = Math.hypot(d.Sv.x, d.Sv.y, d.Sv.z);
          const c = (d.Sv.x * ch0[0]! + d.Sv.y * ch0[1]! + d.Sv.z * ch0[2]!) / (sp * L);
          if (c < min) {
            min = c;
            at = v;
          }
        }
        const pw = Math.hypot(P[4]!.x - P[0]!.x, P[4]!.y - P[0]!.y);
        out.push(
          `| ${s.toFixed(4)} | ${f(10 * pw)} | ${back} | ${worst.toFixed(1)} | ${min.toFixed(3)} | ${at.toFixed(3)} |`,
        );
      }
      emit('patches-tuckdiag.md', out.join('\n') + '\n');
      expect(out.length).toBeGreaterThan(4);
    },
    600_000,
  );

  it.runIf(PART === 'caps')(
    'the caps: construction, folds, seams with the body, the three-sheet corners',
    () => {
      const o = base();
      const p = runBase(o);
      const [sn, st] = cutsOf(p);
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const kind = env('PATCH_TIE', 'column') as TieKind;
      const metric = env('PATCH_METRIC', 'scaled') as ChainMetric;
      const apex = env('PATCH_APEX', 'tied') as ApexKind;
      const ch = buildChain(p.builder, lay, kind, [sn, st], metric, undefined, apex);
      // unset: the cap's own default (a notched tail takes more stations and a spare knot)
      const optional = (name: string): number | undefined =>
        env(name, '') === '' ? undefined : Number(env(name, ''));
      const spareW = optional('PATCH_SPARE_W');
      const out: string[] = [
        `### ${o.board}: caps on the body built with ${kind} ties, ${metric} energy, apex ${apex}; cap seams at s ${sn} and ${st}`,
        '',
      ];
      const faces = bodyFaces(ch.net, sn, st);
      const [deck, rail, tuck, bottom] = faces as [
        NurbsSurface,
        NurbsSurface,
        NurbsSurface,
        NurbsSurface,
      ];
      const railM = mirrored(rail);
      const tuckM = mirrored(tuck);
      const deckStringer = isoCurve(ch.net, 'v', 0.5);
      const bottomStringer = isoCurve(ch.net, 'v', 3.5);
      for (const end of ['nose', 'tail'] as const) {
        const sc = end === 'nose' ? sn : st;
        let cap: Cap;
        try {
          cap = buildCap(ch.net, {
            end,
            sc,
            deckStringer,
            bottomStringer,
            spareW,
            stations: optional('PATCH_STATIONS'),
          });
        } catch (e) {
          out.push(`#### ${end} cap: FAILED to build: ${(e as Error).message}`, '');
          continue;
        }
        out.push(
          `#### ${end} cap: ${cap.sheet.u.count} x ${cap.sheet.v.count} = ${cap.controls} controls; factor ${cap.ms.factor.toFixed(1)} ms, solve ${cap.ms.solve.toFixed(2)} ms; constraint residual ${cap.residual.toExponential(1)} cm; apex ratio ${cap.lamApex.toFixed(3)}; tip knot removal ${cap.apexRemoval.toExponential(1)} cm`,
          '',
        );
        // folds: each face read with the geometric runs toward its u ends, then toward its w ends
        out.push(
          '| Cap face | Normal flips (runs to the u ends) | Normal flips (runs to the w ends) | Skipped | Where (u or w) |',
          '| --- | ---: | ---: | ---: | --- |',
        );
        for (const [nm, F] of [
          ['upper (deck side)', cap.upper],
          ['lower (bottom side)', cap.lower],
        ] as const) {
          const [w0, w1] = [F.v.domain[0], F.v.domain[1]];
          const a = foldScan(F, [{ name: nm, v0: w0, v1: w1, planSign: 0 }], gridOn(0, 1))[0]!;
          const T = swapUV(F);
          const b = foldScan(T, [{ name: nm, v0: 0, v1: 1, planSign: 0 }], gridOn(w0, w1))[0]!;
          out.push(
            `| ${nm} | ${a.flips} | ${b.flips} | ${a.skipped + b.skipped} | ${[...a.runs.map(([x, y]) => `u ${f(x, 4)}-${f(y, 4)}`), ...b.runs.map(([x, y]) => `w ${f(x, 4)}-${f(y, 4)}`)].join(', ') || '-'} |`,
          );
        }
        out.push('');
        {
          // the sheet's own apex row (w = 1/2): is its double knot removable, so the cap is one piece
          const rm = removeKnotV(cap.sheet, 0.5, 2);
          out.push(
            `The sheet's apex knot (w = 1/2) taken out twice: removed ${rm.removed} of 2, ${rm.failed.length} of ${cap.sheet.u.count} columns fell short, certified deviation ${rm.maxDeviation.toExponential(2)} cm; the cap's apex ratio ${cap.lamApex.toPrecision(10)}`,
            '',
          );
        }
        // seams with the body
        const at = end === 'nose' ? 'u0' : 'u1';
        const seams: [string, NurbsSurface, SurfaceEdge, NurbsSurface, SurfaceEdge][] = [
          ['deck end', cap.upper, 'v0', deck, at],
          ['rail end +', cap.upper, 'u0', rail, at],
          ['rail end -', cap.upper, 'u1', railM, at],
          ['tuck end +', cap.lower, 'u0', tuck, at],
          ['tuck end -', cap.lower, 'u1', tuckM, at],
          ['bottom end', cap.lower, 'v1', bottom, at],
          ['apex round the tip (upper / lower)', cap.upper, 'v1', cap.lower, 'v0'],
        ];
        out.push(
          '| Seam | G0 gap (cm) | G1 max (deg) | G1 more than 0.1 cm from a corner (deg) | more than 1 cm (deg) | more than 3 cm (deg) | G2 max jump (1/cm) | G2 more than 1 cm (1/cm) | more than 3 cm (1/cm) |',
          '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
        );
        for (const [nm, A, ea, B, eb] of seams) out.push(cornerAwareRow(nm, A, ea, B, eb));
        out.push('');
        // the three-sheet corners (plus side; the minus side is their mirror)
        const uc = end === 'nose' ? sn : st;
        const corners: [string, [NurbsSurface, number, number][]][] = [
          [
            'band edge + (deck, deck rail, cap)',
            [
              [deck, uc, 1],
              [rail, uc, 1],
              [cap.upper, 0, 0],
            ],
          ],
          [
            'tuck edge + (tuck, bottom, cap)',
            [
              [tuck, uc, 3],
              [bottom, uc, 3],
              [cap.lower, 0, 1],
            ],
          ],
        ];
        const epss = [1, 0.1, 0.01, 1e-3, 1e-4];
        out.push(
          `| Corner | ${epss.map((e) => `normal spread at ${e} cm (deg)`).join(' | ')} | mean curvature spread at 0.1 / 0.01 cm (1/cm) |`,
          `| --- | ${epss.map(() => '---:').join(' | ')} | ---: |`,
        );
        for (const [nm, fs] of corners) {
          const spread = epss.map((e) => cornerSpread(fs, e));
          out.push(
            `| ${nm} | ${spread.map((r) => r.angle.toFixed(3)).join(' | ')} | ${f(spread[1]!.dH, 3)} / ${f(spread[2]!.dH, 3)} |`,
          );
          // the cap sheet alone at the same scales: its own normals' turning near the corner
          const own = epss.map((e) => cornerSpread([fs[2]!], e));
          out.push(
            `| ${nm}, the cap alone | ${own.map((r) => r.angle.toFixed(3)).join(' | ')} | ${f(own[1]!.dH, 3)} / ${f(own[2]!.dH, 3)} |`,
          );
        }
        out.push('');
      }
      emit('patches-caps.md', out.join('\n') + '\n');
      expect(out.length).toBeGreaterThan(3);
    },
    1_200_000,
  );

  it.runIf(PART === 'time')(
    'build and per-edit times, the seam re-solves and the caps included',
    () => {
      const o = base();
      const p = runProbe(o);
      const [sn, st] = CUTS;
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const kind = env('PATCH_TIE', 'column') as TieKind;
      const metric = env('PATCH_METRIC', 'scaled') as ChainMetric;
      const reps = Number(env('PATCH_REPS', '30'));
      const b = p.builder;
      const K = p.K;
      const nK = K.count;
      const t0 = performance.now();
      const el = elementsOf(b, lay, kind, metric, [sn, st]);
      const cold = performance.now() - t0;
      const ch = el.chain;
      const deckStringer = (): NurbsCurve<3> => isoCurve(net, 'v', 0.5);
      const bottomStringer = (): NurbsCurve<3> => isoCurve(net, 'v', 3.5);
      let net = ch.net;
      const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
      const vs = Float64Array.from({ length: 64 }, (_, j) => (4 * j) / 63);
      const sEnd = p.layout.sEnd;
      const gridOver = (s0: number, s1: number): void => {
        const n = Math.max(2, Math.ceil(((s1 - s0) * sEnd) / 0.5));
        const us = Float64Array.from({ length: n + 1 }, (_, j) => s0 + ((s1 - s0) * j) / n);
        const out = new Float64Array(us.length * vs.length * 9);
        surfaceEvalGridInto(net, us, vs, 1, out, sc);
      };
      const median = (xs: number[]): number =>
        [...xs].sort((a, c) => a - c)[Math.floor(xs.length / 2)]!;
      const p95 = (xs: number[]): number =>
        [...xs].sort((a, c) => a - c)[Math.min(xs.length - 1, Math.floor(0.95 * xs.length))]!;
      const time = (fn: () => void): number[] => {
        for (let r = 0; r < 3; r++) fn();
        const t: number[] = [];
        for (let r = 0; r < reps; r++) {
          const a = performance.now();
          fn();
          t.push(performance.now() - a);
        }
        return t;
      };
      const rows: string[] = [];
      // a cap is rebuilt when an edited column's support reaches into it (its seam's end rows,
      // its apex line and its stringer stations all read the body there)
      const reaches = (cols: readonly number[], cap: 'nose' | 'tail'): boolean =>
        cols.some((i) => (cap === 'nose' ? K.knots[i]! < sn : K.knots[i + 4]! > st));
      const capMs = { nose: [] as number[], tail: [] as number[] };
      const rebuild = (cols: readonly number[]): void => {
        buildColumns(b, cols);
        net = rebuildColumns(ch, b, cols);
        for (const cap of ['nose', 'tail'] as const)
          if (reaches(cols, cap)) {
            const a = performance.now();
            buildCap(net, {
              end: cap,
              sc: cap === 'nose' ? sn : st,
              deckStringer: deckStringer(),
              bottomStringer: bottomStringer(),
            });
            capMs[cap].push(performance.now() - a);
          }
      };
      const all = Array.from({ length: nK }, (_, i) => i);
      rows.push(
        `| cold: the whole board (every column's solver and solve, both caps) | ${nK} | ${cold.toFixed(1)} | |`,
      );
      {
        const t = time(() => rebuild(all));
        rows.push(
          `| warm: the whole board (every column re-factored and solved, both caps) | ${nK} | ${median(t).toFixed(2)} | ${p95(t).toFixed(2)} |`,
        );
      }
      {
        const t = time(() => gridOver(0, 1));
        rows.push(
          `| warm: view grid of the whole body net (0.5 cm x 64) | - | ${median(t).toFixed(2)} | ${p95(t).toFixed(2)} |`,
        );
      }
      const d = b.design;
      const editRow = (name: string, cols: number[], change: (sign: number) => void): void => {
        const s0 = K.knots[Math.min(...cols)]!;
        const s1 = K.knots[Math.min(K.knots.length - 1, Math.max(...cols) + 4)]!;
        let sign = 1;
        capMs.nose = [];
        capMs.tail = [];
        const t = time(() => {
          change(sign);
          sign = -sign;
          rebuild(cols);
          gridOver(s0, s1);
        });
        const caps = (['nose', 'tail'] as const).filter((c) => reaches(cols, c));
        rows.push(
          `| edit: ${name} | ${cols.length} (s ${s0.toFixed(3)} to ${s1.toFixed(3)})${caps.length > 0 ? `, ${caps.join(' and ')} cap (median ${caps.map((c) => median(capMs[c]).toFixed(1)).join(', ')} ms)` : ''} | ${median(t).toFixed(2)} | ${p95(t).toFixed(2)} |`,
        );
      };
      const i = Math.floor(nK / 2);
      editRow('an outline control point, 2 mm out', [i - 1, i, i + 1], (sg) => {
        const a = d.O as Float64Array;
        a[2 * i + 1] = a[2 * i + 1]! + sg * 0.2;
      });
      editRow('a rocker control point, 1 mm', [i], (sg) => {
        const a = d.laws.zr as Float64Array;
        a[i] = a[i]! + sg * 0.1;
      });
      editRow('a deck-line control point, 1 mm', [i], (sg) => {
        const a = d.laws.zd as Float64Array;
        a[i] = a[i]! + sg * 0.1;
      });
      editRow(
        'a band value, 2 mm (moves the band edge: the deck and the rail follow together)',
        [i],
        (sg) => {
          const a = d.laws.band as Float64Array;
          a[i] = a[i]! + sg * 0.2;
        },
      );
      if (d.contours.kind === 'lines') {
        const drop = d.contours.dropD[0] as Float64Array;
        editRow('a deck contour value, 1 mm', [i], (sg) => {
          drop[i] = drop[i]! + sg * 0.1;
        });
      }
      // an outline control point beside the nose cap's seam: the body's end and the cap follow
      {
        let j = 0;
        while (K.knots[j + 4]! < sn) j++;
        editRow(
          'an outline control point at the nose cap seam, 2 mm out',
          [j - 1, j, j + 1],
          (sg) => {
            const a = d.O as Float64Array;
            a[2 * j + 1] = a[2 * j + 1]! + sg * 0.2;
          },
        );
      }
      emit(
        'patches-time.md',
        [
          `### ${o.board}: body ${kind} ties, ${metric} energy; median of ${reps} after 3 warm-up runs`,
          '',
          '| What | Columns rebuilt | Median ms | p95 ms |',
          '| --- | --- | ---: | ---: |',
          ...rows,
        ].join('\n') + '\n',
      );
      expect(rows.length).toBeGreaterThan(3);
    },
    3_600_000,
  );

  it.runIf(PART === 'import')(
    'distance from today: the body by the paper measure, the caps against the view mesh',
    () => {
      const o = base();
      const p = runProbe(o);
      const [sn, st] = CUTS;
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const kind = env('PATCH_TIE', 'column') as TieKind;
      const metric = env('PATCH_METRIC', 'scaled') as ChainMetric;
      const el = elementsOf(p.builder, lay, kind, metric, [sn, st]);
      const xn = (surfacePoint(el.chain.net, sn, 1) as { x: number }).x;
      const xt = (surfacePoint(el.chain.net, st, 1) as { x: number }).x;
      const out: string[] = [
        `### ${o.board}: distance from today (mm); body ${kind} ties, ${metric} energy; body x ${xt.toFixed(1)} to ${xn.toFixed(1)} cm`,
        '',
      ];
      // the body, by the paper's measure, kept to the body's x range (the paper's net beside it)
      const keep = (x: number): boolean => x > xt && x < xn;
      const half = halfOnLayout(el.chain.net, p.layout.breaks);
      for (const [nm, S] of [
        ['per-element body', half],
        ["paper's one net, same x range", p.net],
      ] as const) {
        const m = measureNet(p.layout, p.k, S, p.seeds.points, p.seeds.uv, p.heldSamples, {
          grid: 1,
          stripSteps: 16,
          netSteps: 12,
          keep,
        });
        out.push(`#### ${nm} (projections failed ${m.failed}, rechecked ${m.rechecked})`, '');
        out.push(
          '| Region | today to new: max / p99 / rms | new to today: max / p99 |',
          '| --- | --- | --- |',
        );
        for (const r of REGIONS) {
          const a = m.kernelToNet[r];
          const c = m.netToKernel[r];
          if (a.n === 0 && c.n === 0) continue;
          out.push(
            `| ${r} | ${(10 * a.max).toFixed(3)} / ${(10 * a.p99).toFixed(3)} / ${(10 * a.rms).toFixed(3)} | ${(10 * c.max).toFixed(3)} / ${(10 * c.p99).toFixed(3)} |`,
          );
        }
        out.push('');
      }
      // the caps: both ways against today's view mesh (exact at the loop samples, straight between)
      const k = kernelOf(studyBoard(o.board), true);
      const pos = k.mesh.positions;
      out.push(
        "#### The ends, against today's view mesh (the mesh is straight between the loop samples, so its own chord error is in these numbers; the paper's net measured the same way beside)",
        '',
        '| End | Surface | today to it: max / p99 | it to today: max / p99 | points |',
        '| --- | --- | --- | --- | ---: |',
      );
      const dev = (v: number[]): string => {
        v.sort((a, c) => a - c);
        return `${(10 * v[v.length - 1]!).toFixed(3)} / ${(10 * v[Math.floor(0.99 * (v.length - 1))]!).toFixed(3)}`;
      };
      const K1 = p.K;
      for (const [end, cap, inEnd, sRange] of [
        ['nose', el.nose, (x: number) => x >= xn, [0, sn]],
        ['tail', el.tail, (x: number) => x <= xt, [st, 1]],
      ] as const) {
        const mesh: number[] = [];
        for (let q = 0; q < pos.length; q += 3)
          if (inEnd(pos[q]!) && pos[q + 1]! >= 0) mesh.push(pos[q]!, pos[q + 1]!, pos[q + 2]!);
        const P = Float64Array.from(mesh);
        const n = P.length / 3;
        // the one net with the tips study's faired caps over the same stretches (12 holds)
        const kn = K1.knots;
        let nc = 0;
        while (nc < K1.count && kn[nc + 1]! < sn) nc++;
        let tc = 0;
        while (tc < K1.count && kn[K1.count - tc + 2]! > st) tc++;
        const vApex = p.across.lines[p.across.apex]!.v;
        const faired = fairCap(p.net, { nose: nc, tail: tc, vApex, holds: 12 });
        const surfaces: [string, NurbsSurface, number, number, number, number][] = [
          ['cap', cap.sheet, 0, 0.5, 0, 1],
          ["paper's net", p.net, sRange[0], sRange[1], 0, p.net.v.domain[1]],
          ['one net, faired caps (tips study)', faired, sRange[0], sRange[1], 0, p.net.v.domain[1]],
        ];
        for (const [nm, S, u0, u1, w0, w1] of surfaces) {
          // seeds by a coarse search, then geom's projection
          const G = 60;
          const grid: [number, number, number, number, number][] = [];
          for (let a = 0; a <= G; a++)
            for (let c = 0; c <= G; c++) {
              const u = u0 + ((u1 - u0) * a) / G;
              const w = w0 + ((w1 - w0) * c) / G;
              const Q = surfacePoint(S, u, w);
              grid.push([u, w, Q.x, Q.y, Q.z]);
            }
          const seeds = new Float64Array(2 * n);
          for (let q = 0; q < n; q++) {
            let best = Infinity;
            for (const g of grid) {
              const dd =
                (g[2] - P[3 * q]!) ** 2 + (g[3] - P[3 * q + 1]!) ** 2 + (g[4] - P[3 * q + 2]!) ** 2;
              if (dd < best) {
                best = dd;
                seeds[2 * q] = g[0];
                seeds[2 * q + 1] = g[1];
              }
            }
          }
          const uv = new Float64Array(2 * n);
          const dist = new Float64Array(n);
          const failed = projectPointsToSurfaceInto(S, P, uv, dist, { seeds });
          const toIt = Array.from(dist);
          const back: number[] = [];
          for (let a = 0; a <= 120; a++)
            for (let c = 0; c <= 120; c++) {
              const Q = surfacePoint(S, u0 + ((u1 - u0) * a) / 120, w0 + ((w1 - w0) * c) / 120);
              if (!inEnd(Q.x)) continue;
              back.push(k.index.distance(Q.x, Q.y, Q.z, 10));
            }
          out.push(
            `| ${end} | ${nm} | ${dev(toIt)} | ${dev(back)} | ${n} / ${back.length}; projections failed ${failed} |`,
          );
        }
      }
      emit('patches-import.md', out.join('\n') + '\n');
      expect(out.length).toBeGreaterThan(3);
    },
    3_600_000,
  );

  it.runIf(PART === 'solidseams')(
    "every seam and corner read with the solid's own orientation (a fold-back across a seam shows)",
    () => {
      const o = base();
      const p = runBase(o);
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const kind = env('PATCH_TIE', 'column') as TieKind;
      const metric = env('PATCH_METRIC', 'scaled') as ChainMetric;
      const el = elementsOf(p.builder, lay, kind, metric, CUTS);
      const brep = brepOf(el.faces);
      // the outward orientation geom gave each face (makeBrep keeps the faces in order)
      const same = brep.faces.map((f) => f.sameSense);
      const out: string[] = [
        `### ${o.board}: ${kind} ties, ${metric} energy, cuts ${JSON.stringify(CUTS)}; every face read outward as the solid has it`,
        '',
        '| Seam | Faces | G1 max (deg) | beyond 0.1 cm of an end (deg) | beyond 1 cm (deg) |',
        '| --- | --- | ---: | ---: | ---: |',
      ];
      const F = el.faces;
      const sides = ['u0', 'u1', 'v0', 'v1'] as const;
      const seen = new Set<string>();
      for (let a = 0; a < F.length; a++)
        for (const ea of sides) {
          const key = F[a]!.sides[ea];
          if (seen.has(key)) continue;
          for (let b = a + 1; b < F.length; b++)
            for (const eb of sides) {
              if (F[b]!.sides[eb] !== key) continue;
              seen.add(key);
              const A = F[a]!.surface;
              const pr = boundaryContinuity(
                { surface: A, edge: ea, sameSense: same[a]! },
                { surface: F[b]!.surface, edge: eb, sameSense: same[b]! },
              );
              const edge = boundaryCurve(A, ea);
              const [t0, t1] = edge.basis.domain;
              const P0 = curvePoint(edge, t0) as { x: number; y: number; z: number };
              const P1 = curvePoint(edge, t1) as { x: number; y: number; z: number };
              let g01 = 0;
              let g1 = 0;
              for (let q = 0; q < pr.t.length; q++) {
                const P = curvePoint(edge, pr.t[q]!) as { x: number; y: number; z: number };
                const dc = Math.min(
                  Math.hypot(P.x - P0.x, P.y - P0.y, P.z - P0.z),
                  Math.hypot(P.x - P1.x, P.y - P1.y, P.z - P1.z),
                );
                const ang = pr.normalAngle[q]! * DEG;
                if (dc > 0.1) g01 = Math.max(g01, ang);
                if (dc > 1) g1 = Math.max(g1, ang);
              }
              out.push(
                `| ${key} | ${F[a]!.name} / ${F[b]!.name} | ${f(pr.max.normalAngle * DEG, 4)} | ${f(g01, 4)} | ${f(g1, 4)} |`,
              );
            }
        }
      emit('patches-solidseams.md', out.join('\n') + '\n');
      expect(seen.size).toBe(20);
    },
    600_000,
  );
});
