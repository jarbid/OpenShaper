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
  curvePoint,
  splitSurface,
  surfaceDerivatives,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { buildChain, chainLayout, SEAMS } from './test-support/clean-patches';
import type { Chain, ChainMetric, TieKind } from './test-support/clean-patches';
import { foldGrid, foldScan } from './test-support/clean-tips';
import type { FoldRange } from './test-support/clean-tips';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { interiorOf, LAW_NAMES, tolOf } from './test-support/clean-curves';
import { runProbe } from './test-support/clean-probe';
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

/** The stretches of s the layout gives to the nose cap, the body and the tail cap. */
const CUTS = JSON.parse(env('PATCH_CUTS', '[0.05, 0.95]')) as [number, number];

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

/** The body's faces: the chain net cut at the cap seams and at its own seams. */
function bodyFaces(net: NurbsSurface, sn: number, st: number): NurbsSurface[] {
  const mid = splitSurface(splitSurface(net, 'u', sn)[1], 'u', st)[0];
  const faces: NurbsSurface[] = [];
  let rest = mid;
  for (const v of SEAMS) {
    const [a, b] = splitSurface(rest, 'v', v);
    faces.push(a);
    rest = b;
  }
  faces.push(rest);
  return faces;
}

/** Continuity along a natural-boundary seam: max normal angle (deg), max curvature jump (1/cm), where. */
function seamReading(
  a: NurbsSurface,
  ea: SurfaceEdge,
  b: NurbsSurface,
  eb: SurfaceEdge,
): { angle: number; at: number; curv: number; curvAt: number; gap: number; rmsAngle: number } {
  const p = boundaryContinuity(
    { surface: a, edge: ea, sameSense: true },
    { surface: b, edge: eb, sameSense: true },
  );
  return {
    angle: p.max.normalAngle * DEG,
    at: p.argmax.normalAngle,
    curv: p.max.curvatureMismatch,
    curvAt: p.argmax.curvatureMismatch,
    gap: p.max.gap,
    rmsAngle: p.rms.normalAngle * DEG,
  };
}

const f = (x: number, d = 3): string =>
  Math.abs(x) < 1e-3 && x !== 0 ? x.toExponential(1) : x.toFixed(d);

study('clean model: one surface per element', () => {
  it.runIf(PART === 'knots')(
    'the knots along the board, by region, and each design curve own need per region',
    () => {
      const p = runProbe(base());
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
      const p = runProbe(o);
      const [sn, st] = CUTS;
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

  it.runIf(PART === 'tuckdiag')(
    'the tuck near the tail: are its lines in order, and does the piece run backwards between them',
    () => {
      const o = base();
      const p = runProbe(o);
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
});
