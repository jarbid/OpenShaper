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
import { runProbe } from './test-support/clean-probe';
import type { ContourKind, KChoice, Probe, ProbeOptions } from './test-support/clean-probe';
import { bezierPanel, columnSpread, foldScan, rangesOf } from './test-support/clean-tips';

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

/** The tip constructions compared, by name. */
const VARIANTS: Record<string, Partial<ProbeOptions>> = {
  paper: {},
  'paper+tipPoles': { tipPoles: true },
  'bezier 0.5': { panelAt: bezierPanel(0.5) },
  'bezier 0.5+tipPoles': { panelAt: bezierPanel(0.5), tipPoles: true },
  'bezier 0.5 r1': { panelAt: bezierPanel(0.5, 1) },
  'bezier 0.5 r2': { panelAt: bezierPanel(0.5, 2) },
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
function stringerReversals(S: NurbsSurface, v: number): { count: number; worst: number } {
  let prev = surfacePoint(S, 0, v).x;
  let count = 0;
  let worst = 0;
  for (let j = 1; j <= 20000; j++) {
    const x = surfacePoint(S, j / 20000, v).x;
    if (x > prev + 1e-12) {
      count++;
      worst = Math.max(worst, x - prev);
    }
    prev = x;
  }
  return { count, worst };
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
        '| Construction | Pole spread (deg) deck nose, deck tail, bottom nose, bottom tail at eps 1e-2 / 1e-4 / 1e-6 | Deck stringer x reversals (count, worst mm) | Bottom stringer | Controls | Build ms (cold) |',
        '| --- | --- | --- | --- | ---: | ---: |',
      ];
      for (const name of names) {
        const p = runProbe({ ...base(), ...VARIANTS[name]! });
        const v = vOf(p);
        const S = p.net;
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
          `| ${name} | ${sp(0, 0, v.be)}; ${sp(1, 0, v.be)}; ${sp(0, v.te, v.end)}; ${sp(1, v.te, v.end)} | ${ds.count}, ${(10 * ds.worst).toFixed(3)} | ${bs.count}, ${(10 * bs.worst).toFixed(3)} | ${S.u.count * S.v.count} | ${(p.ms.across + p.ms.columns).toFixed(0)} |`,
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
