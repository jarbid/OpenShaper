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
  curvePoint,
  isoCurve,
  principalCurvatures,
  splitSurface,
  surfaceDerivatives,
  swapUV,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { buildCap, buildChain, chainLayout, mirrored, SEAMS } from './test-support/clean-patches';
import type { Cap } from './test-support/clean-patches';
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

  it.runIf(PART === 'caps')(
    'the caps: construction, folds, seams with the body, the three-sheet corners',
    () => {
      const o = base();
      const p = runProbe(o);
      const [sn, st] = CUTS;
      const lay = chainLayout(o.gs, o.railTs, o.tuckTs);
      const kind = env('PATCH_TIE', 'column') as TieKind;
      const metric = env('PATCH_METRIC', 'scaled') as ChainMetric;
      const ch = buildChain(p.builder, lay, kind, [sn, st], metric);
      const spareW = Number(env('PATCH_SPARE_W', '0'));
      const out: string[] = [
        `### ${o.board}: caps on the body built with ${kind} ties, ${metric} energy; cap seams at s ${sn} and ${st}`,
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
            stations: Number(env('PATCH_STATIONS', '3')),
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
        for (const [nm, A, ea, B, eb] of seams) {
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
          out.push(
            `| ${nm} | ${f(pr.max.gap)} | ${f(pr.max.normalAngle * DEG, 4)} | ${f(g1z, 4)} | ${f(g1a, 4)} | ${f(g1b, 4)} | ${f(pr.max.curvatureMismatch, 4)} | ${f(g2a, 4)} | ${f(g2b, 4)} |`,
          );
        }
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
        }
        out.push('');
      }
      emit('patches-caps.md', out.join('\n') + '\n');
      expect(out.length).toBeGreaterThan(3);
    },
    1_200_000,
  );
});
