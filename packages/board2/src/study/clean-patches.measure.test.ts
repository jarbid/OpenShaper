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
import { approximateCurve, curvePoint, surfacePoint } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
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
});
