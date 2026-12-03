// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The clean model's tips (docs/design/clean-tips.md): what the net does near the nose and the
 * tail, and tip constructions compared by a fold test that sees folds at any distance from a
 * tip. A study, run on demand:
 *
 *   COMPILE_STUDY=1 TIPS_PART=<part> COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-tips.measure.test.ts
 *
 * Parts: `readout` (the columns near each tip, the tip column's panel, the outline's normal),
 * `folds` (the fold test, pole spread and stringer order for each construction in
 * `TIPS_VARIANTS`, a JSON list of names from `VARIANTS`). The board and the net's options are
 * the clean probe's (`CLEAN_BOARD`, `CLEAN_GS`, `CLEAN_CONTOURS`, ...).
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  curveDerivatives,
  curvePoint,
  makeCurve,
  surfaceDerivatives,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { linePointsOf } from './test-support/clean-net';
import { acrossSeams, alongSeams, mirrorSeam } from './test-support/fit-seams';
import { runProbe } from './test-support/clean-probe';
import type { ContourKind, KChoice, Probe, ProbeOptions } from './test-support/clean-probe';
import {
  bezierBlend,
  bezierPanel,
  columnSpread,
  capSolverOf,
  fairCap,
  foldScan,
  rangesOf,
} from './test-support/clean-tips';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const PART = process.env.TIPS_PART ?? 'folds';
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

/** Tip caps applied after the build: columns taken over at the nose and at the tail. */
const CAPS: Record<
  string,
  {
    readonly base: string;
    readonly nose: number;
    readonly tail: number;
    readonly stringers?: 'exact' | 'heights';
    /** Sample holds per cap instead of exact lines. */
    readonly holds?: number;
    /** Soft pull toward the lines in the caps. */
    readonly pull?: number;
    /** Cap extents in s instead of column counts: the nose cap up to `noseS`, the tail cap from `tailS`. */
    readonly noseS?: number;
    readonly tailS?: number;
  }
> = {
  'cap s 0.05/0.78 holds 12 pull 1e2': {
    base: 'paper',
    nose: 0,
    tail: 0,
    noseS: 0.05,
    tailS: 0.78,
    holds: 12,
    pull: 1e2,
  },
  'cap s 0.05/0.78 holds 12 pull 1e4': {
    base: 'paper',
    nose: 0,
    tail: 0,
    noseS: 0.05,
    tailS: 0.78,
    holds: 12,
    pull: 1e4,
  },
  'cap s 0.05/0.78 holds 12 pull 1e6': {
    base: 'paper',
    nose: 0,
    tail: 0,
    noseS: 0.05,
    tailS: 0.78,
    holds: 12,
    pull: 1e6,
  },
  'cap s 0.05/0.92 holds 12': {
    base: 'paper',
    nose: 0,
    tail: 0,
    noseS: 0.05,
    tailS: 0.92,
    holds: 12,
  },
  'cap s 0.05/0.97 holds 12': {
    base: 'paper',
    nose: 0,
    tail: 0,
    noseS: 0.05,
    tailS: 0.97,
    holds: 12,
  },
  'cap s 0.05/0.78 holds 12': {
    base: 'paper',
    nose: 0,
    tail: 0,
    noseS: 0.05,
    tailS: 0.78,
    holds: 12,
  },
  'cap s 0.05/0.78 exact': { base: 'paper', nose: 0, tail: 0, noseS: 0.05, tailS: 0.78 },
  'cap 14/16 heights': { base: 'paper', nose: 14, tail: 16, stringers: 'heights' },
  'cap 14/18 heights': { base: 'paper', nose: 14, tail: 18, stringers: 'heights' },
  'cap 10/8 heights': { base: 'paper', nose: 10, tail: 8, stringers: 'heights' },
  'cap 14/8 heights': { base: 'paper', nose: 14, tail: 8, stringers: 'heights' },
  'cap 14/26 heights': { base: 'paper', nose: 14, tail: 26, stringers: 'heights' },
  'cap 8/0 on paper': { base: 'paper', nose: 8, tail: 0 },
  'cap 14/0 on paper': { base: 'paper', nose: 14, tail: 0 },
  'cap 20/0 on paper': { base: 'paper', nose: 20, tail: 0 },
  'cap 14/8 on paper': { base: 'paper', nose: 14, tail: 8 },
  'cap 14/14 on paper': { base: 'paper', nose: 14, tail: 14 },
  'cap 14/20 on paper': { base: 'paper', nose: 14, tail: 20 },
  'cap 14/26 on paper': { base: 'paper', nose: 14, tail: 26 },
};

/** The tip constructions compared, by name. */
const VARIANTS: Record<string, Partial<ProbeOptions>> = {
  paper: {},
  'paper+tipPoles': { tipPoles: true },
  'bezier 0.5': { panelAt: bezierPanel(0.5) },
  'bezier 0.5+tipPoles': { panelAt: bezierPanel(0.5), tipPoles: true },
  'bezier 0.5 r1': { panelAt: bezierPanel(0.5, 1) },
  'bezier 0.5 r2': { panelAt: bezierPanel(0.5, 2) },
  'bezier 0.5+edgeSpeed': { panelAt: bezierPanel(0.5), edgeSpeed: true },
  'bezier 0.5 r1+edgeSpeed': { panelAt: bezierPanel(0.5, 1), edgeSpeed: true },
  'paper+edgeSpeed': { edgeSpeed: true },
  'spindle nose': { spindle: [0] },
  'spindle nose, blend': { spindle: [0], panelAt: bezierBlend },
  'spindle nose, blend+tipPoles': { spindle: [0], panelAt: bezierBlend, tipPoles: true },
  'blend+tipPoles': { panelAt: bezierBlend, tipPoles: true },
  'spindle both': { spindle: [0, 1] },
  'paper rail x3': { railScale: 3 },
  'bezier 0.5+tipPoles rail x2': { panelAt: bezierPanel(0.5), tipPoles: true, railScale: 2 },
  'bezier 0.5+tipPoles rail x3': { panelAt: bezierPanel(0.5), tipPoles: true, railScale: 3 },
  'bezier 0.5+tipPoles rail x5': { panelAt: bezierPanel(0.5), tipPoles: true, railScale: 5 },
  'bezier 0.5 r1 rail x3': { panelAt: bezierPanel(0.5, 1), railScale: 3 },
  'spindle nose taper 1, blend+tipPoles': {
    spindle: [0],
    taperNose: 1,
    panelAt: bezierBlend,
    tipPoles: true,
  },
  'spindle nose taper 2, blend+tipPoles': {
    spindle: [0],
    taperNose: 2,
    panelAt: bezierBlend,
    tipPoles: true,
  },
  'blend+tipPoles tuck x0.3': { panelAt: bezierBlend, tipPoles: true, tuckScale: 0.3 },
  'bezier 0.5 r1 tuck x0.3': { panelAt: bezierPanel(0.5, 1), tuckScale: 0.3 },
};

const DEG = 180 / Math.PI;

function normalAt(S: NurbsSurface, s: number, v: number): number[] {
  const d = surfaceDerivatives(S, s, v, 1);
  const n = [
    d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
    d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
    d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
  ];
  const l = Math.hypot(n[0]!, n[1]!, n[2]!);
  return n.map((c) => c / l);
}

/** Largest angle (degrees) between normals at 39 points across [v0, v1] at s. */
function poleSpread(S: NurbsSurface, s: number, v0: number, v1: number): number {
  const ns: number[][] = [];
  for (let j = 1; j < 40; j++) ns.push(normalAt(S, s, v0 + ((v1 - v0) * j) / 40));
  let worst = 0;
  for (const a of ns)
    for (const b of ns)
      worst = Math.max(
        worst,
        Math.acos(Math.max(-1, Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!))) * DEG,
      );
  return worst;
}

const vOf = (p: Probe) => {
  const L = p.across.lines;
  return {
    be: L[p.across.bandEdge]!.v,
    apex: L[p.across.apex]!.v,
    te: L[p.across.tuckEdge]!.v,
    end: L[L.length - 1]!.v,
  };
};

/** Reversals of the stringer's x along s (it must fall from nose to tail), on 20,001 s. */
function stringerReversals(
  S: NurbsSurface,
  v: number,
): { count: number; worst: number; first: number; last: number } {
  let prev = surfacePoint(S, 0, v).x;
  let count = 0;
  let worst = 0;
  let first = NaN;
  let last = NaN;
  for (let j = 1; j <= 20000; j++) {
    const x = surfacePoint(S, j / 20000, v).x;
    if (x > prev + 1e-12) {
      if (count === 0) first = j / 20000;
      last = j / 20000;
      count++;
      worst = Math.max(worst, x - prev);
    }
    prev = x;
  }
  return { count, worst, first, last };
}

study('clean model: the tips', () => {
  it.runIf(PART === 'readout')(
    'the columns near each tip',
    () => {
      const p = runProbe(base());
      const v = vOf(p);
      const S = p.net;
      const b = p.builder;
      const d = p.design;
      const n = d.K.count;
      const file = 'tips-readout.md';
      const L = p.layout.sEnd;
      emit(
        file,
        `### ${env('CLEAN_BOARD', 'shortboard')}: ${n} columns, outline ${L.toFixed(1)} cm (s 0.01 = ${(0.01 * L).toFixed(2)} cm)\n`,
      );
      const rows: string[] = [
        '| Column | Greville s | Outline O (x, y) | -n from +y (deg): the plan corner at the band edge | band | band edge q (x, y) | x(v) - q.x over the deck range: min / max (mm) |',
        '| ---: | ---: | --- | ---: | ---: | --- | --- |',
      ];
      const kn = d.K.knots;
      const cols = [
        ...Array.from({ length: 8 }, (_, i) => i),
        ...Array.from({ length: 8 }, (_, i) => n - 8 + i),
      ];
      for (const i of cols) {
        const gr = (kn[i + 1]! + kn[i + 2]! + kn[i + 3]!) / 3;
        const ox = d.O[2 * i]!;
        const oy = d.O[2 * i + 1]!;
        const nx = b.normals[2 * i]!;
        const ny = b.normals[2 * i + 1]!;
        const band = d.laws.band[i]!;
        const qx = ox + band * nx;
        const qy = oy + band * ny;
        // the column's own curve across: its control row, as a curve on the across basis
        const nv = p.across.basis.count;
        const pts = new Float64Array(nv * 3);
        for (let r = 0; r < nv; r++)
          for (let c = 0; c < 3; c++)
            pts[3 * r + c] = b.cw[(i * nv + r) * 4 + c]! / b.cw[(i * nv + r) * 4 + 3]!;
        const col = makeCurve({ dim: 3, basis: p.across.basis, points: pts });
        let lo = Infinity;
        let hi = -Infinity;
        for (let j = 0; j <= 400; j++) {
          const x = (curvePoint(col, (v.be * j) / 400) as { x: number }).x;
          lo = Math.min(lo, x - qx);
          hi = Math.max(hi, x - qx);
        }
        rows.push(
          `| ${i} | ${gr.toFixed(4)} | (${ox.toFixed(2)}, ${oy.toFixed(2)}) | ${(Math.acos(Math.max(-1, Math.min(1, -ny))) * DEG).toFixed(1)} | ${band.toFixed(2)} | (${qx.toFixed(2)}, ${qy.toFixed(2)}) | ${(10 * lo).toFixed(2)} / ${(10 * hi).toFixed(2)} |`,
        );
      }
      emit(file, rows.join('\n') + '\n');
      // the tip columns' panels: how far the s = 0 and s = 1 edges stray from one point
      for (const [name, s] of [
        ['nose', 0],
        ['tail', 1],
      ] as const) {
        const P = surfacePoint(S, s, 0);
        const Pb = surfacePoint(S, s, v.end);
        emit(
          file,
          `${name}: the deck panel's edge at s = ${s} strays ${(10 * columnSpread(S, s, 0, v.be, P)).toFixed(4)} mm from the stringer point (${P.x.toFixed(3)}, ${P.z.toFixed(3)}); the bottom panel's ${(10 * columnSpread(S, s, v.te, v.end, Pb)).toFixed(4)} mm`,
        );
      }
      // the outline near each tip: its tangent's angle from y, against arc length from the tip
      const out: string[] = [
        '',
        '| From the tip (cm of outline) | Nose: O (x, y), tangent from +y (deg) | Tail: O (x, y), tangent from -y (deg) |',
        '| ---: | --- | --- |',
      ];
      for (const a of [0, 0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 7.5, 10, 15, 20]) {
        const cell = (s: number, sign: number): string => {
          const [o, t] = curveDerivatives(p.O, s, 1) as { x: number; y: number }[];
          const ang = Math.atan2(Math.abs(t!.x), sign * t!.y) * DEG;
          return `(${o!.x.toFixed(2)}, ${o!.y.toFixed(2)}), ${ang.toFixed(1)}`;
        };
        out.push(`| ${a} | ${cell(a / L, 1)} | ${cell(1 - a / L, -1)} |`);
      }
      emit(file, out.join('\n') + '\n');
      // the heights at the nose: today's deck along the stringer near the pole, the edge slope
      const panels = p.k.mesh.panels;
      const x0 = d.O[0]! + d.laws.band[0]! * -1;
      const dz = (panels.deck(x0 - 0.5, 0) - panels.deck(x0 - 1.5, 0)) / 1;
      const xt = d.O[2 * (n - 1)]! + d.laws.band[n - 1]!;
      const dzt = (panels.deck(xt + 1.5, 0) - panels.deck(xt + 0.5, 0)) / 1;
      emit(
        file,
        `Today's deck along the stringer: slope dz/dx 1 cm behind the nose pole (x ${x0.toFixed(2)}) ${dz.toFixed(3)}, 1 cm ahead of the tail pole (x ${xt.toFixed(2)}) ${dzt.toFixed(3)}; edge slope law at the tips: deck ${d.laws.sigD[0]!.toFixed(3)} / ${d.laws.sigD[n - 1]!.toFixed(3)}, bottom ${d.laws.sigB[0]!.toFixed(3)} / ${d.laws.sigB[n - 1]!.toFixed(3)}\n`,
      );
      expect(n).toBeGreaterThan(0);
    },
    600_000,
  );

  it.runIf(PART === 'iso')(
    'one iso across a range: points and normals (TIPS_S, TIPS_RANGE 0..3, TIPS_VARIANT)',
    () => {
      const p = runProbe({ ...base(), ...VARIANTS[env('TIPS_VARIANT', 'paper')]! });
      const v = vOf(p);
      const r = rangesOf(v.be, v.apex, v.te, v.end)[Number(env('TIPS_RANGE', '2'))]!;
      // TIPS_CAP='[nose, tail]' (columns, sampled holds 12) caps the net first
      const capCols = JSON.parse(env('TIPS_CAP', '[0,0]')) as [number, number];
      if (capCols[0] + capCols[1] > 0)
        (p as { net: NurbsSurface }).net = fairCap(p.net, {
          nose: capCols[0],
          tail: capCols[1],
          vApex: v.apex,
          holds: 12,
        });
      const lines: string[] = [];
      for (const s of JSON.parse(env('TIPS_S', '[0.95]')) as number[]) {
        lines.push(`s ${s} (${r.name}):`);
        for (let j = 0; j <= 20; j++) {
          const vv = r.v0 + ((r.v1 - r.v0) * j) / 20;
          const P = surfacePoint(p.net, s, vv);
          const n = normalAt(p.net, s, vv);
          lines.push(
            `  v ${vv.toFixed(4)}: (${P.x.toFixed(4)}, ${P.y.toFixed(4)}, ${P.z.toFixed(4)}) n (${n.map((c) => c.toFixed(3)).join(', ')})`,
          );
        }
      }
      emit('tips-iso.md', lines.join('\n'));
      expect(lines.length).toBeGreaterThan(0);
    },
    600_000,
  );

  it.runIf(PART === 'cells')(
    'the deck panel in plan, cell by cell: the lines and the control net (TIPS_VARIANT)',
    () => {
      const p = runProbe({ ...base(), ...VARIANTS[env('TIPS_VARIANT', 'paper')]! });
      const b = p.builder;
      const n = p.design.K.count;
      const nl = p.across.lines.length;
      const nv = p.across.basis.count;
      const be = p.across.bandEdge;
      const L: Float64Array[] = [];
      for (let i = 0; i < n; i++) {
        const v = new Float64Array(b.values.length);
        linePointsOf(b, i, v);
        L.push(v);
      }
      // the control rows of the deck panel: those whose Greville abscissa is below the band edge
      const kv = p.across.basis.knots;
      const vBe = p.across.lines[be]!.v;
      let rows = 0;
      while (rows < nv && (kv[rows + 1]! + kv[rows + 2]! + kv[rows + 3]!) / 3 < vBe - 1e-12) rows++;
      const cp = (i: number, r: number, c: number): number =>
        b.cw[(i * nv + r) * 4 + c]! / b.cw[(i * nv + r) * 4 + 3]!;
      // the sign of a plan cell: det(A(i+1, j) - A(i, j), A(i, j+1) - A(i, j)); the deck's is negative
      const cell = (
        get: (i: number, j: number, c: number) => number,
        i: number,
        j: number,
      ): string => {
        const ax = get(i + 1, j, 0) - get(i, j, 0);
        const ay = get(i + 1, j, 1) - get(i, j, 1);
        const bx = get(i, j + 1, 0) - get(i, j, 0);
        const by = get(i, j + 1, 1) - get(i, j, 1);
        const det = ax * by - ay * bx;
        return det < 0 ? '.' : det > 0 ? 'X' : '0';
      };
      const out: string[] = [
        `Deck panel cells in plan ('.' as oriented, 'X' turned over, '0' degenerate); lines 0..${be} (stringer to band edge), control rows 0..${rows}`,
        '',
        '| Columns | Lines (data) | Control net |',
        '| --- | --- | --- |',
      ];
      const cols = [
        ...Array.from({ length: 14 }, (_, i) => i),
        ...Array.from({ length: 8 }, (_, i) => n - 9 + i),
      ];
      for (const i of cols) {
        let a = '';
        for (let j = 0; j < be; j++) a += cell((ii, jj, c) => L[ii]![3 * jj + c]!, i, j);
        let c2 = '';
        for (let r = 0; r < rows; r++) c2 += cell((ii, rr, c) => cp(ii, rr, c), i, r);
        out.push(`| ${i}-${i + 1} | ${a} | ${c2} |`);
      }
      void nl;
      emit('tips-cells.md', out.join('\n') + '\n');
      expect(L.length).toBe(n);
    },
    600_000,
  );

  it.runIf(PART === 'diag')(
    'at a fold: Su, Sv and the column chord; the outline radius at the tips (TIPS_VARIANT, TIPS_SV)',
    () => {
      const p = runProbe({ ...base(), ...VARIANTS[env('TIPS_VARIANT', 'paper')]! });
      const S = p.net;
      const lv = p.across.lines.map((l) => l.v);
      const out: string[] = [];
      for (const [s, v] of JSON.parse(env('TIPS_SV', '[[0.02,17.3]]')) as [number, number][]) {
        const d = surfaceDerivatives(S, s, v, 1);
        // the chord of the column between the lines on either side of v
        let j = 0;
        while (j + 1 < lv.length - 1 && lv[j + 1]! <= v) j++;
        const a = surfacePoint(S, s, lv[j]!);
        const b = surfacePoint(S, s, lv[j + 1]!);
        const ch = [b.x - a.x, b.y - a.y, b.z - a.z];
        const cl = Math.hypot(ch[0]!, ch[1]!, ch[2]!);
        const along = (d.Sv.x * ch[0]! + d.Sv.y * ch[1]! + d.Sv.z * ch[2]!) / cl;
        // Su against Su a little earlier in s: does a line run backwards?
        const d0 = surfaceDerivatives(S, Math.max(0, s - 1e-3), v, 1);
        const su =
          (d.Su.x * d0.Su.x + d.Su.y * d0.Su.y + d.Su.z * d0.Su.z) /
          (Math.hypot(d.Su.x, d.Su.y, d.Su.z) * Math.hypot(d0.Su.x, d0.Su.y, d0.Su.z));
        const f = (q: { x: number; y: number; z: number }) =>
          `(${q.x.toFixed(4)}, ${q.y.toFixed(4)}, ${q.z.toFixed(4)})`;
        out.push(
          `s ${s} v ${v} (between lines ${p.across.lines[j]!.name} and ${p.across.lines[j + 1]!.name}): Su ${f(d.Su)}, Sv ${f(d.Sv)}, chord ${f({ x: ch[0]!, y: ch[1]!, z: ch[2]! })} (${(10 * cl).toFixed(3)} mm); Sv along the chord ${along.toFixed(4)}; Su against Su at s - 1e-3: cos ${su.toFixed(3)}`,
        );
      }
      {
        // the band edge's speed across in the net, against the panel's last chord per unit v
        const be = p.across.bandEdge;
        const lv2 = p.across.lines;
        const s0 = 0.5;
        const d = surfaceDerivatives(S, s0, lv2[be]!.v, 1);
        const a = surfacePoint(S, s0, lv2[be - 1]!.v);
        const b = surfacePoint(S, s0, lv2[be]!.v);
        const dv = lv2[be]!.v - lv2[be - 1]!.v;
        out.push(
          `s 0.5, band edge: Sv (${d.Sv.x.toFixed(4)}, ${d.Sv.y.toFixed(4)}, ${d.Sv.z.toFixed(4)}); panel chord / dv (${((b.x - a.x) / dv).toFixed(4)}, ${((b.y - a.y) / dv).toFixed(4)}, ${((b.z - a.z) / dv).toFixed(4)}); dv ${dv.toFixed(4)}`,
        );
      }
      // the outline's radius of curvature, and the band and tuck, near each tip
      out.push(
        '',
        '| s | From the tip (cm) | Outline radius (cm) | band (cm) | tuck (cm) |',
        '| ---: | ---: | ---: | ---: | ---: |',
      );
      const L = p.layout.sEnd;
      for (const a of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.75, 1, 1.5, 2, 3]) {
        for (const s of [a / L, 1 - a / L]) {
          const [, t, c] = curveDerivatives(p.O, s, 2) as { x: number; y: number }[];
          const sp = Math.hypot(t!.x, t!.y);
          const k = Math.abs(t!.x * c!.y - t!.y * c!.x) / sp ** 3;
          out.push(
            `| ${s.toFixed(5)} | ${a} | ${(1 / k).toFixed(3)} | ${curvePoint(p.laws.band, s).toFixed(3)} | ${curvePoint(p.laws.tuck, s).toFixed(3)} |`,
          );
        }
      }
      emit('tips-diag.md', out.join('\n') + '\n');
      expect(out.length).toBeGreaterThan(0);
    },
    600_000,
  );

  it.runIf(PART === 'capcost')(
    'a cap: the lines it lets go, its seams, its solve times (TIPS_CAPV, a CAPS name)',
    () => {
      const name = env('TIPS_CAPV', 'cap s 0.05/0.78 holds 12');
      const cap = CAPS[name]!;
      const p = runProbe({ ...base(), ...VARIANTS[cap.base]! });
      const v = vOf(p);
      const kn = p.K.knots;
      const nK = p.K.count;
      let nose = cap.nose;
      let tail = cap.tail;
      if (cap.noseS !== undefined) {
        nose = 0;
        while (nose < nK && kn[nose + 1]! < cap.noseS) nose++;
      }
      if (cap.tailS !== undefined) {
        tail = 0;
        while (tail < nK && kn[nK - tail + 2]! > cap.tailS) tail++;
      }
      const opts = {
        nose,
        tail,
        vApex: v.apex,
        ...(cap.holds !== undefined ? { holds: cap.holds } : {}),
        ...(cap.stringers ? { stringers: cap.stringers } : {}),
        ...(cap.pull !== undefined
          ? { pull: cap.pull, lineVs: p.across.lines.map((l) => l.v) }
          : {}),
      };
      const t0 = performance.now();
      const cs = capSolverOf(p.net, opts);
      const t1 = performance.now();
      const S = cs.solve();
      const t2 = performance.now();
      const reps: number[] = [];
      for (let r = 0; r < 55; r++) {
        const a = performance.now();
        cs.solve();
        if (r >= 5) reps.push(performance.now() - a);
      }
      reps.sort((a, b) => a - b);
      const sNose = nose > 0 ? kn[nose + 1]! : 0;
      const sTail = tail > 0 ? kn[nK - tail + 2]! : 1;
      const L = p.layout.sEnd;
      const out: string[] = [
        `### ${env('CLEAN_BOARD', 'shortboard')}, ${name}: nose cap ${nose} columns to s ${sNose.toFixed(4)} (${(sNose * L).toFixed(1)} cm of outline), tail cap ${tail} columns from s ${sTail.toFixed(4)} (${((1 - sTail) * L).toFixed(1)} cm)`,
        '',
        `Cap solve: factor ${(t1 - t0).toFixed(1)} ms, first solve ${(t2 - t1).toFixed(1)} ms, re-solve median ${reps[25]!.toFixed(2)} ms (p95 ${reps[47]!.toFixed(2)}); unknowns ${cs.solver.dofCount}; controls per half ${S.u.count * S.v.count}`,
        '',
        '| Line | In the nose cap: max distance from the line (mm) | In the tail cap |',
        '| --- | ---: | ---: |',
      ];
      // how far each line's iso moves in each cap, against the uncapped net (which carries it exactly)
      for (const l of p.across.lines) {
        const dev = (a: number, b: number): number => {
          let w = 0;
          for (let q = 0; q <= 2000; q++) {
            const s = a + ((b - a) * q) / 2000;
            const A = surfacePoint(S, s, l.v);
            const B = surfacePoint(p.net, s, l.v);
            w = Math.max(w, Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z));
          }
          return w;
        };
        out.push(
          `| ${l.name} | ${nose > 0 ? (10 * dev(0, sNose)).toFixed(3) : '-'} | ${tail > 0 ? (10 * dev(sTail, 1)).toFixed(3) : '-'} |`,
        );
      }
      // seams: the caps' seams are knots of the same net; every knot in the caps; lines across in the caps
      const vs = Array.from({ length: 31 }, (_, j) => (v.end * (j + 0.5)) / 31);
      const seamKnots = [...(nose > 0 ? [sNose] : []), ...(tail > 0 ? [sTail] : [])];
      const capKnots = [
        ...new Set(Array.from(kn).filter((x) => (x > 0 && x <= sNose) || (x < 1 && x >= sTail))),
      ];
      const r1 = alongSeams(
        S,
        seamKnots.map((x) => ({ name: `seam ${x}`, s: x })),
        vs,
      );
      const r2 = alongSeams(
        S,
        capKnots.map((x) => ({ name: `k ${x}`, s: x })),
        vs,
      );
      const mx = (rs: readonly { angle: number; curvature: number; degenerate: number }[]) =>
        `${Math.max(0, ...rs.map((r) => r.angle)).toExponential(1)} deg, ${Math.max(0, ...rs.map((r) => r.curvature)).toExponential(1)} 1/cm (${rs.reduce((a, r) => a + r.degenerate, 0)} degenerate)`;
      const lines = p.across.lines.slice(1, -1).map((l) => ({ name: l.name, v: l.v }));
      const inNose = nose > 0 ? acrossSeams(S, lines, 41, [1e-4, sNose]) : [];
      const inTail = tail > 0 ? acrossSeams(S, lines, 41, [sTail, 1 - 1e-4]) : [];
      const mir = [
        ...(nose > 0
          ? [
              mirrorSeam(S, 'nose crossing, whole column', 'u', 0, [1e-3, v.end - 1e-3], 400),
              mirrorSeam(S, 'deck stringer in the nose cap', 'v', 0, [1e-3, sNose], 400),
              mirrorSeam(S, 'bottom stringer in the nose cap', 'v', v.end, [1e-3, sNose], 400),
            ]
          : []),
        ...(tail > 0
          ? [
              mirrorSeam(S, 'tail crossing, whole column', 'u', 1, [1e-3, v.end - 1e-3], 400),
              mirrorSeam(S, 'deck stringer in the tail cap', 'v', 0, [sTail, 1 - 1e-3], 400),
              mirrorSeam(S, 'bottom stringer in the tail cap', 'v', v.end, [sTail, 1 - 1e-3], 400),
            ]
          : []),
      ];
      out.push(
        '',
        '| Seam (knotContinuity; mirrors by the normal against its mirror) | G1, G2 |',
        '| --- | --- |',
        `| the caps' seams with the body (${seamKnots.length} knots, 31 isos each) | ${mx(r1)} |`,
        `| every knot inside the caps (${capKnots.length}) | ${mx(r2)} |`,
        `| every line across, inside the nose cap | ${mx(inNose)} |`,
        `| every line across, inside the tail cap | ${mx(inTail)} |`,
        ...mir.map((r) => `| mirror: ${r.name} | ${mx([r])} |`),
        '',
      );
      emit('tips-capcost.md', out.join('\n'));
      expect(S.u.count).toBe(p.net.u.count);
    },
    3_600_000,
  );

  it.runIf(PART === 'folds')(
    'tip constructions: folds, poles, stringer order',
    () => {
      const names = JSON.parse(
        env('TIPS_VARIANTS', JSON.stringify(Object.keys(VARIANTS))),
      ) as string[];
      const file = 'tips-folds.md';
      emit(
        file,
        `### ${env('CLEAN_BOARD', 'shortboard')}, gs ${JSON.stringify(base().gs)}, contours ${base().contours}\n`,
      );
      const rows: string[] = [
        '| Construction | Range | Plan Jacobian wrong (samples) | Normal flips (pairs) | Mixed isos (the paper scan) | Skipped | Fold reach: nose to s / tail from s | Stretches of s with a finding |',
        '| --- | --- | ---: | ---: | ---: | ---: | --- | --- |',
      ];
      const poles: string[] = [
        '| Construction | Pole spread (deg) deck nose, deck tail, bottom nose, bottom tail at eps 1e-2 / 1e-4 / 1e-6 | Deck stringer x reversals (count, worst mm) | Bottom stringer | Controls | Build ms (cold) | Largest line residual (cm) |',
        '| --- | --- | --- | --- | ---: | ---: | ---: |',
      ];
      for (const name of names) {
        const cap = CAPS[name];
        const p = runProbe({ ...base(), ...VARIANTS[cap ? cap.base : name]! });
        const v = vOf(p);
        const t0 = performance.now();
        // a cap given in s takes every column whose span starts inside it
        const kn = p.K.knots;
        const nK = p.K.count;
        let nose = cap?.nose ?? 0;
        let tail = cap?.tail ?? 0;
        if (cap?.noseS !== undefined) {
          nose = 0;
          while (nose < nK && kn[nose + 1]! < cap.noseS) nose++;
        }
        if (cap?.tailS !== undefined) {
          tail = 0;
          while (tail < nK && kn[nK - tail + 2]! > cap.tailS) tail++;
        }
        const S = cap
          ? fairCap(p.net, {
              nose,
              tail,
              ...(cap.holds !== undefined ? { holds: cap.holds } : {}),
              ...(cap.pull !== undefined
                ? { pull: cap.pull, lineVs: p.across.lines.map((l) => l.v) }
                : {}),
              vApex: v.apex,
              ...(cap.stringers ? { stringers: cap.stringers } : {}),
            })
          : p.net;
        const capMs = performance.now() - t0;
        if (cap)
          emit(
            file,
            `${name}: ${nose} and ${tail} columns, cap seams at s ${nose > 0 ? kn[nose + 1]!.toFixed(4) : '-'} (nose) and ${tail > 0 ? kn[nK - tail + 2]!.toFixed(4) : '-'} (tail); cap solve (factor and solve, cold) ${capMs.toFixed(0)} ms\n`,
          );
        for (const r of foldScan(S, rangesOf(v.be, v.apex, v.te, v.end))) {
          const reach = `${Number.isNaN(r.noseReach) ? '-' : r.noseReach.toExponential(2)} / ${Number.isNaN(r.tailReach) ? '-' : r.tailReach.toFixed(5)}`;
          rows.push(
            `| ${name} | ${r.name} | ${r.planWrong} | ${r.flips} | ${r.mixedIsos} | ${r.skipped} | ${reach} | ${runsOf(r.runs)} |`,
          );
        }
        const sp = (at: 0 | 1, v0: number, v1: number): string =>
          [1e-2, 1e-4, 1e-6]
            .map((e) => poleSpread(S, at === 0 ? e : 1 - e, v0, v1).toFixed(1))
            .join(' / ');
        const ds = stringerReversals(S, 0);
        const bs = stringerReversals(S, v.end);
        poles.push(
          `| ${name} | ${sp(0, 0, v.be)}; ${sp(1, 0, v.be)}; ${sp(0, v.te, v.end)}; ${sp(1, v.te, v.end)} | ${ds.count}, ${(10 * ds.worst).toFixed(3)}, s ${ds.first.toFixed(4)} to ${ds.last.toFixed(4)} | ${bs.count}, ${(10 * bs.worst).toFixed(3)}, s ${bs.first.toFixed(4)} to ${bs.last.toFixed(4)} | ${S.u.count * S.v.count} | ${(p.ms.across + p.ms.columns).toFixed(0)} | ${p.builder.residual.toExponential(1)} |`,
        );
      }
      emit(file, rows.join('\n') + '\n');
      emit(file, poles.join('\n') + '\n');
      expect(names.length).toBeGreaterThan(0);
    },
    3_600_000,
  );
});

/** At most six stretches, as `a-b` in s. */
const runsOf = (runs: readonly (readonly [number, number])[]): string =>
  runs.length === 0
    ? '-'
    : runs
        .slice(0, 6)
        .map(([a, b]) => `${a.toPrecision(3)}-${b.toPrecision(3)}`)
        .join(', ') + (runs.length > 6 ? ` (+${runs.length - 6})` : '');
