// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The clean-model probe (docs/design/clean-model.md, section 9): the Shortboard's design curves
 * fitted one by one from today's board (P1), the net built exactly from them (P2), and both
 * measured held out (P3). A study, run on demand:
 *
 *   COMPILE_STUDY=1 CLEAN_PART=<part> COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean.measure.test.ts
 *
 * Parts: `curves` (the design curves' fits), `net` (the net against today's kernel, its seams,
 * its poles, the band the shaper typed against the band the board has, the outline's
 * overshoot), `time` (build and per-edit times). `CLEAN_K` picks what drives the knot vector
 * (`outline`, default; `rail`; `all`), `CLEAN_CONTOURS` the panel contours (`stations`,
 * default; `lines`), `CLEAN_GS` the contour fractions, `CLEAN_RAIL` and `CLEAN_TUCK` the conic
 * parameters of the rail lines. Tables go to `COMPILE_OUT` when it is set.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  closestPointOnCurve,
  createScratch,
  curveDerivatives,
  curvePoint,
  surfaceDerivatives,
  surfaceEvalGridInto,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { mm } from './test-support/boards';
import { acrossOf, buildColumns, builderOf, netOf } from './test-support/clean-net';
import { runProbe } from './test-support/clean-probe';
import type { ContourKind, KChoice, Probe } from './test-support/clean-probe';
import { measureNet, REGIONS } from './test-support/fit-measure';
import type { RegionStats } from './test-support/fit-measure';
import { acrossSeams, alongSeams, mirrorSeam } from './test-support/fit-seams';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const PART = process.env.CLEAN_PART ?? 'net';
const OUT = process.env.COMPILE_OUT;
const env = (n: string, d: string): string => process.env[n] ?? d;

function emit(file: string, text: string): void {
  console.log(text);
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    appendFileSync(join(OUT, file), text + '\n');
  }
}

const options = () => ({
  board: env('CLEAN_BOARD', 'shortboard'),
  gs: JSON.parse(env('CLEAN_GS', '[0.25, 0.5, 0.75]')) as number[],
  railTs: JSON.parse(env('CLEAN_RAIL', '[0.25, 0.5, 0.75]')) as number[],
  tuckTs: JSON.parse(env('CLEAN_TUCK', '[0.25, 0.5, 0.75]')) as number[],
  k: env('CLEAN_K', 'outline') as KChoice,
  contours: env('CLEAN_CONTOURS', 'stations') as ContourKind,
  bend: Number(env('CLEAN_BEND', '1')),
  minData: Number(env('CLEAN_MIN', '0')),
});

const label = (o: ReturnType<typeof options>): string =>
  `${o.board}, K by ${o.k}, contours ${o.contours}, gs ${JSON.stringify(o.gs)}, rail t ${JSON.stringify(o.railTs)}, tuck t ${JSON.stringify(o.tuckTs)}`;

function regionTable(title: string, m: RegionStats): string {
  const rows = REGIONS.map((r) => {
    const a = m.kernelToNet[r];
    const b = m.netToKernel[r];
    const w = m.worst.kernelToNet[r];
    return `| ${r} | ${a.n} | ${mm(a.max)} / ${mm(a.p99)} / ${mm(a.rms)} | ${b.n} | ${mm(b.max)} / ${mm(b.p99)} | x ${w[1]!.toFixed(1)}, y ${w[2]!.toFixed(1)} |`;
  });
  return [
    `**${title}** (held out, mm; projections failed ${m.failed}, rechecked ${m.rechecked})`,
    '',
    '| Region | n | today -> net: max / p99 / rms | n | net -> today: max / p99 | worst today -> net at |',
    '| --- | ---: | --- | ---: | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

/** Degrees between two unit vectors. */
const angle = (a: readonly number[], b: readonly number[]): number =>
  (Math.acos(Math.max(-1, Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!))) * 180) /
  Math.PI;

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

/**
 * The spread of normals round a pole: at distance `eps` in s from the tip, the largest angle
 * between the normals at 41 points across the panel range. G1 at the pole needs it to fall to
 * zero with `eps`; a cone point keeps it.
 */
function poleSpread(S: NurbsSurface, s: number, v0: number, v1: number): number {
  const ns: number[][] = [];
  for (let j = 1; j < 40; j++) ns.push(normalAt(S, s, v0 + ((v1 - v0) * j) / 40));
  let worst = 0;
  for (const a of ns) for (const b of ns) worst = Math.max(worst, angle(a, b));
  return worst;
}

study('clean model probe', () => {
  it.runIf(PART === 'curves' || PART === 'net')(
    'shortboard: design curves, net, import cost, seams, poles, band, outline',
    () => {
      const o = options();
      const p = runProbe(o);
      const file = `clean-${PART}.md`;
      emit(file, `### ${label(o)}\n`);
      emit(
        file,
        `K: ${p.K.count} control columns (${p.K.count - 3} spans); across: ${p.across.lines.length} lines, ${p.across.basis.count} rows; ` +
          `net ${p.K.count} x ${p.across.basis.count} = ${p.K.count * p.across.basis.count} controls per half. ` +
          `fits ${p.ms.fits.toFixed(0)} ms, across factor ${p.ms.across.toFixed(1)} ms, columns ${p.ms.columns.toFixed(1)} ms; ` +
          `largest constraint residual of a column solve ${p.builder.residual.toExponential(1)} cm\n`,
      );
      emit(
        file,
        [
          '| Design curve | Tolerance | Own adaptive controls | Held-out max on K | p99 | at s |',
          '| --- | ---: | ---: | ---: | ---: | ---: |',
          ...p.reports.map(
            (r) =>
              `| ${r.name} | ${r.tol} | ${r.ownCount} | ${r.max.toExponential(2)}${r.both ? ` (loop->curve ${mm(r.both[0])} mm, curve->loop ${mm(r.both[1])} mm)` : ''} | ${Number.isFinite(r.p99) ? r.p99.toExponential(2) : '-'} | ${r.at.toFixed(3)} |`,
          ),
          '',
        ].join('\n'),
      );
      if (PART === 'curves') return;
      netPart(p, file);
      expect(p.net.u.count).toBeGreaterThan(0);
    },
    3_600_000,
  );

  it.runIf(PART === 'pole')(
    'shortboard: the net near a tip, read across the deck panel',
    () => {
      const p = runProbe(options());
      const vBe = p.across.lines[p.across.bandEdge]!.v;
      for (const s of [0, 1e-3, 1e-2, 3e-2]) {
        const row: string[] = [];
        for (let j = 0; j <= 10; j++) {
          const v = (vBe * j) / 10;
          const P = surfacePoint(p.net, s, v);
          const n = s > 0 ? normalAt(p.net, s, v) : [NaN, NaN, NaN];
          row.push(
            `v${j}: (${P.x.toFixed(3)}, ${P.y.toFixed(4)}, ${P.z.toFixed(4)}) nz ${n[2]!.toFixed(3)}`,
          );
        }
        emit('clean-pole.md', `s ${s}: ${row.join('; ')}`);
      }
      expect(p.net.u.count).toBeGreaterThan(0);
    },
    600_000,
  );

  it.runIf(PART === 'time')(
    'shortboard: build and per-edit times',
    () => {
      const o = options();
      const p = runProbe(o);
      timePart(p, `clean-time.md`, label(o));
      expect(p.net.u.count).toBeGreaterThan(0);
    },
    3_600_000,
  );
});

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const p95 = (xs: number[]): number =>
  [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(0.95 * xs.length))]!;

/**
 * Times (ms) of the build and of one edit of each kind. An edit changes the design curves'
 * control values, rebuilds the columns the rules say it reaches, makes the new net, and
 * evaluates positions and first derivatives on a view grid over the s-span those columns
 * reach (0.5 cm along the outline, 64 across): a stand-in for the view mesh's update, which
 * is not built here.
 */
function timePart(p: Probe, file: string, title: string): void {
  const reps = Number(env('CLEAN_REPS', '50'));
  const b = p.builder;
  const S0 = p.net;
  const nK = p.K.count;
  const sEnd = p.layout.sEnd;
  const vEnd = p.across.lines[p.across.lines.length - 1]!.v;
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const vs = Float64Array.from({ length: 64 }, (_, j) => (vEnd * j) / 63);
  const gridOver = (S: NurbsSurface, s0: number, s1: number): void => {
    const n = Math.max(2, Math.ceil(((s1 - s0) * sEnd) / 0.5));
    const us = Float64Array.from({ length: n + 1 }, (_, j) => s0 + ((s1 - s0) * j) / n);
    const out = new Float64Array(us.length * vs.length * 9);
    surfaceEvalGridInto(S, us, vs, 1, out, sc);
  };
  const time = (f: () => void): number[] => {
    for (let r = 0; r < 5; r++) f();
    const t: number[] = [];
    for (let r = 0; r < reps; r++) {
      const t0 = performance.now();
      f();
      t.push(performance.now() - t0);
    }
    return t;
  };
  const rows: string[] = [];
  const row = (name: string, cols: number, t: number[]): void => {
    rows.push(`| ${name} | ${cols} | ${median(t).toFixed(3)} | ${p95(t).toFixed(3)} |`);
  };
  rows.push(`| cold: across factor (once per board) | - | ${p.ms.across.toFixed(3)} | |`);
  rows.push(`| cold: every column, first time | ${nK} | ${p.ms.columns.toFixed(3)} | |`);
  row(
    'warm: every column and the net',
    nK,
    time(() => {
      buildColumns(b);
      netOf(b);
    }),
  );
  row(
    'warm: view grid of the whole board (0.5 cm x 64)',
    nK,
    time(() => gridOver(S0, 0, 1)),
  );
  // the s-span the columns `cols` reach: knots K[min] to K[max + 4]
  const spanOf = (cols: readonly number[]): [number, number] => {
    const lo = Math.min(...cols);
    const hi = Math.max(...cols);
    return [p.K.knots[lo]!, p.K.knots[Math.min(p.K.knots.length - 1, hi + 4)]!];
  };
  const editRow = (name: string, cols: number[], change: (sign: number) => void): void => {
    const [s0, s1] = spanOf(cols);
    let sign = 1;
    const t = time(() => {
      change(sign);
      sign = -sign;
      buildColumns(b, cols);
      const S = netOf(b);
      gridOver(S, s0, s1);
    });
    rows.push(
      `| edit: ${name} | ${cols.length} (s ${s0.toFixed(3)} to ${s1.toFixed(3)}) | ${median(t).toFixed(3)} | ${p95(t).toFixed(3)} |`,
    );
  };
  const i = Math.floor(nK / 2);
  const d = b.design;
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
  editRow('a band control value, 2 mm', [i], (sg) => {
    const a = d.laws.band as Float64Array;
    a[i] = a[i]! + sg * 0.2;
  });
  if (d.contours.kind === 'lines') {
    const drop = d.contours.dropD[0] as Float64Array;
    editRow('a deck contour line, 1 mm', [i], (sg) => {
      drop[i] = drop[i]! + sg * 0.1;
    });
  } else {
    // a station's contour drop moves the columns between its neighbouring stations
    const xs = p.k.board.stations.map((st) => st.x);
    const lo = xs[1]!;
    const hi = xs[3]!;
    const cols: number[] = [];
    for (let c = 0; c < nK; c++) {
      const qx = d.O[2 * c]! + d.laws.band[c]! * b.normals[2 * c]!;
      if (qx >= lo && qx <= hi) cols.push(c);
    }
    const f = (d.contours.deck as ((x: number) => number)[])[1]!;
    const deck = d.contours.deck as ((x: number) => number)[];
    let bump = 0;
    deck[1] = (x: number): number => f(x) + bump;
    editRow(`a station's deck contour (the middle station, g = ${d.gs[1]}), 1 %`, cols, (sg) => {
      bump += sg * 0.01;
    });
    deck[1] = f;
  }
  emit(
    file,
    [
      `### ${title}`,
      '',
      '| What | Columns rebuilt | Median ms | p95 ms |',
      '| --- | --- | ---: | ---: |',
      ...rows,
      '',
    ].join('\n'),
  );
}

function netPart(p: Probe, file: string): void {
  const S = p.net;
  if (env('CLEAN_MEASURE', '1') === '1') {
    const m = measureNet(p.layout, p.k, S, p.seeds.points, p.seeds.uv, p.heldSamples, {
      grid: 1,
      stripSteps: 16,
      netSteps: 12,
    });
    emit(file, regionTable('import cost: today -> clean net', m));
  }
  constructionChecks(p, file);
  seamChecks(p, file);
  railChecks(p, file);
}

/** The construction does not depend on the bending weight, and meets its lines. */
function constructionChecks(p: Probe, file: string): void {
  const a2 = acrossOf(p.layout.breaks, p.design.gs, p.design.railTs, p.design.tuckTs, 1e-3);
  const b2 = builderOf(p.design, a2);
  buildColumns(b2);
  let diff = 0;
  for (let q = 0; q < b2.cw.length; q++)
    diff = Math.max(diff, Math.abs(b2.cw[q]! - p.builder.cw[q]!));
  // the apex line is the outline, in plan, along the whole board
  const vApex = p.across.lines[p.across.apex]!.v;
  let apexOff = 0;
  for (let j = 0; j <= 2000; j++) {
    const s = j / 2000;
    const A = surfacePoint(p.net, s, vApex);
    const o = curvePoint(p.O, s);
    apexOff = Math.max(apexOff, Math.hypot(A.x - o.x, A.y - o.y));
  }
  emit(
    file,
    `Construction: bending weight 1 against 1e-3, largest control-point difference ${diff.toExponential(1)} cm; ` +
      `apex line against the outline curve in plan, largest distance over 2,001 s: ${apexOff.toExponential(1)} cm\n`,
  );
}

function seamChecks(p: Probe, file: string): void {
  const S = p.net;
  const lines = p.across.lines.slice(1, -1).map((l) => ({ name: l.name, v: l.v }));
  const body = acrossSeams(S, lines, 201, [0.02, 0.98]);
  const nose = acrossSeams(S, lines, 41, [0, 0.02]);
  const tail = acrossSeams(S, lines, 41, [0.98, 1]);
  const row = (r: {
    name: string;
    count: number;
    angle: number;
    curvature: number;
    degenerate: number;
  }) =>
    `${r.angle.toExponential(1)} deg, ${r.curvature.toExponential(1)} 1/cm (${r.count} read, ${r.degenerate} degenerate)`;
  const pickNamed = ['deck band edge', 'apex', 'tuck edge'];
  const out: string[] = [
    '| Line across (a knot line of the net) | Body | Nose (s < 0.02) | Tail (s > 0.98) |',
    '| --- | --- | --- | --- |',
  ];
  let worstA = 0;
  let worstK = 0;
  body.forEach((b, j) => {
    worstA = Math.max(worstA, b.angle);
    worstK = Math.max(worstK, b.curvature);
    if (pickNamed.includes(b.name))
      out.push(`| ${b.name} | ${row(b)} | ${row(nose[j]!)} | ${row(tail[j]!)} |`);
  });
  out.push(
    `| every line, body (max) | ${worstA.toExponential(1)} deg, ${worstK.toExponential(1)} 1/cm | | |`,
  );
  const vEnd = p.across.lines[p.across.lines.length - 1]!.v;
  const vBe = p.across.lines[p.across.bandEdge]!.v;
  const vTe = p.across.lines[p.across.tuckEdge]!.v;
  const mirrors = [
    mirrorSeam(S, 'deck stringer', 'v', 0, [0.02, 0.98], 400),
    mirrorSeam(S, 'bottom stringer', 'v', vEnd, [0.02, 0.98], 400),
    mirrorSeam(S, 'nose crossing, rail part', 'u', 0, [vBe, vTe], 80),
    mirrorSeam(S, 'tail crossing, rail part', 'u', 1, [vBe, vTe], 80),
  ];
  for (const r of mirrors) out.push(`| mirror: ${r.name} | ${row(r)} | | |`);
  // knot lines along: every interior knot of K, read on 31 iso-curves across
  const vs = Array.from({ length: 31 }, (_, j) => (vEnd * (j + 0.5)) / 31);
  const kn = [...new Set(Array.from(p.K.knots).filter((x) => x > 0 && x < 1))];
  let aA = 0;
  let aK = 0;
  let deg = 0;
  for (const r of alongSeams(
    S,
    kn.map((x) => ({ name: `s ${x}`, s: x })),
    vs,
  )) {
    aA = Math.max(aA, r.angle);
    aK = Math.max(aK, r.curvature);
    deg += r.degenerate;
  }
  out.push(
    `| every knot along s (${kn.length}), 31 isos each | ${aA.toExponential(1)} deg, ${aK.toExponential(1)} 1/cm (${deg} degenerate) | | |`,
  );
  emit(
    file,
    ['**Seams** (`knotContinuity`; G1 tangent angle, G2 curvature jump)', '', ...out, ''].join(
      '\n',
    ),
  );
  // poles: the panels collapse to a point at each tip
  const vB4 = vEnd;
  const pole: string[] = ['| Pole | eps 1e-2 | 1e-3 | 1e-4 |', '| --- | ---: | ---: | ---: |'];
  for (const [name, at, v0, v1] of [
    ['deck, nose', 0, 0, vBe],
    ['deck, tail', 1, 0, vBe],
    ['bottom, nose', 0, vTe, vB4],
    ['bottom, tail', 1, vTe, vB4],
  ] as const) {
    const sp = [1e-2, 1e-3, 1e-4].map((e) => poleSpread(S, at === 0 ? e : 1 - e, v0, v1));
    pole.push(`| ${name} | ${sp.map((x) => x.toFixed(3)).join(' | ')} |`);
  }
  // folds: where a panel's normal turns over (its z part changes sign across the panel)
  for (const [name, v0, v1] of [
    ['deck panel', 0, vBe],
    ['bottom panel', vTe, vB4],
  ] as const) {
    let folded = 0;
    let sLast = 0;
    let sFirst = 1;
    const N = 2000;
    for (let q = 1; q < N; q++) {
      const s = q / N;
      let pos = 0;
      let neg = 0;
      for (let j = 1; j < 60; j++) {
        const nz = normalAt(S, s, v0 + ((v1 - v0) * j) / 60)[2]!;
        if (nz > 0) pos++;
        else neg++;
      }
      if (pos > 0 && neg > 0) {
        folded++;
        // the fold's reach from each tip: the last folded s in the nose half, the first in the tail half
        if (s < 0.5) sLast = Math.max(sLast, s);
        else sFirst = Math.min(sFirst, s);
      }
    }
    pole.push(
      `| folds, ${name}: isos (of ${N - 1}) whose normal turns over across the panel | ${folded} | from the nose to s ${sLast.toFixed(4)} (band-edge x ${surfacePoint(S, sLast, v1).x.toFixed(1)}); from s ${sFirst.toFixed(4)} (x ${surfacePoint(S, sFirst, v1).x.toFixed(1)}) to the tail | |`,
    );
  }
  emit(
    file,
    [
      '**Poles**: largest angle (degrees) between normals across the panel range at distance eps in s from the tip',
      '',
      ...pole,
      '',
    ].join('\n'),
  );
}

/** Region of a plan x: within 5 cm of a tip, or the body. */
const tipOrBody = (x: number, L: number): 'tips' | 'body' => (x < 5 || x > L - 5 ? 'tips' : 'body');

function railChecks(p: Probe, file: string): void {
  const S = p.net;
  const vEnd = p.across.lines[p.across.lines.length - 1]!.v;
  const L = p.k.length;
  const vBe = p.across.lines[p.across.bandEdge]!.v;
  const vTe = p.across.lines[p.across.tuckEdge]!.v;
  const vApex = p.across.lines[p.across.apex]!.v;
  const acc: Record<string, number[]> = {};
  const add = (k: string, v: number): void => {
    (acc[k] ??= []).push(v);
  };
  for (const e of p.held) {
    const s = p.today.s[e]!;
    for (const [name, v, law, todayV] of [
      ['band', vBe, p.laws.band, p.today.laws.band[e]!],
      ['tuck', vTe, p.laws.tuck, p.today.laws.tuck[e]!],
    ] as const) {
      const P = surfacePoint(S, s, v);
      const realised = closestPointOnCurve(p.O, { x: P.x, y: P.y }, { seed: s }).distance;
      const typed = curvePoint(law, s);
      const reg = tipOrBody(P.x, L);
      add(`${name} ${reg} typed`, Math.abs(realised - typed));
      add(`${name} ${reg} today`, Math.abs(realised - todayV));
    }
  }
  const rows = Object.entries(acc)
    .sort()
    .map(([k, v]) => {
      const a = [...v].sort((x, y) => x - y);
      return `| ${k} | ${a.length} | ${mm(a[a.length - 1]!)} | ${mm(a[Math.floor(0.99 * a.length)]!)} | ${mm(a[Math.floor(0.5 * a.length)]!)} |`;
    });
  emit(
    file,
    [
      "**The band the shaper typed against the band the board has**: the band edge line on the net, measured square to the outline curve (closest point), against the law at the same s (typed) and against today's kernel (today), held-out samples, mm",
      '',
      '| Band or tuck, region, against | n | max | p99 | median |',
      '| --- | ---: | ---: | ---: | ---: |',
      ...rows,
      '',
    ].join('\n'),
  );
  // the outline is the plan silhouette: nothing of the rail stands outside the apex line
  let over = 0;
  let overAt = 0;
  for (let j = 0; j <= 4000; j++) {
    const s = j / 4000;
    const d = curveDerivatives(p.O, s, 1);
    const o = d[0]!;
    const t = d[1]!;
    const l = Math.hypot(t.x, t.y);
    if (!(l > 0)) continue;
    // outward: the board is on the right of the travel direction
    const mx = t.y / l;
    const my = -t.x / l;
    for (let q = 0; q <= 80; q++) {
      // the whole column, stringer to stringer
      const v = (vEnd * q) / 80;
      const P = surfacePoint(S, s, v);
      const out = (P.x - o.x) * mx + (P.y - o.y) * my;
      if (out > over) {
        over = out;
        overAt = s;
      }
    }
  }
  emit(
    file,
    `Outline as silhouette: the largest distance of any rail point outside the outline curve, along its outward normal, ` +
      `over 4,001 s x 81 v across the whole column: ${mm(over)} mm at s ${overAt.toFixed(4)} (apex at v ${vApex.toFixed(3)})\n`,
  );
}
