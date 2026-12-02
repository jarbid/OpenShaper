// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Stage 6 of the compile study (docs/design/compile-study.md): a faired, constrained
 * least-squares net of today's surface, on the engine's own patches, measured against the
 * kernel on points the fit did not use. Printed, not asserted.
 *
 * A study, run on demand and not by the package's suite:
 *
 *   COMPILE_STUDY=1 pnpm --filter @openshaper/board2 exec vitest run src/study/fit.measure.test.ts
 *
 * `FIT_PART` picks a part (`smoke`, `sweep`); with `COMPILE_OUT` set to a directory the tables
 * are also written there.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mm, studyBoard } from './test-support/boards';
import { evenTaus, footMonotone, halfLayout, siteData } from './test-support/fit-layout';
import type { HalfLayout } from './test-support/fit-layout';
import { measureNet, REGIONS } from './test-support/fit-measure';
import type { Dev, RegionStats } from './test-support/fit-measure';
import { evenBreaks, fitNet } from './test-support/fit-net';
import { refineNet } from './test-support/fit-refine';
import {
  apexStep,
  bandEdgeStep,
  keyStep,
  panelCrease,
  stringerStep,
} from './test-support/fit-kernel';
import type { Step } from './test-support/fit-kernel';
import { isoOf } from './test-support/fit-layout';
import { acrossSeams, alongSeams, mirrorSeam } from './test-support/fit-seams';
import type { SeamReading } from './test-support/fit-seams';
import { projectPointsToSurfaceInto, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import type { NetOptions } from './test-support/fit-net';
import { kernelOf } from './test-support/strip';
import { TRIM } from '../params';
import type { Kernel } from './test-support/strip';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const PART = process.env.FIT_PART ?? 'smoke';
const OUT = process.env.COMPILE_OUT;

function emit(file: string, text: string): void {
  console.log(text);
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    appendFileSync(join(OUT, file), text + '\n');
  }
}

/**
 * The feature lines along s of a half: the ends of every corner arc and piece of the loop, and
 * every rail key's x, each where the loop crosses it on the half. Lines closer than
 * `minGap` (in s) to another or to an end are dropped (a span there would hold no data).
 */
function featureLines(
  layout: HalfLayout,
  minGap: number,
): { kept: number[]; dropped: number[]; names: string[] } {
  const k = layout.kernel;
  const loop = k.mesh.loop;
  const cand: [number, string][] = [];
  const ss = layout.samples;
  for (let j = 1; j < ss.length; j++) {
    const a = ss[j - 1]!;
    const b = ss[j]!;
    if (loop.seg[a] !== loop.seg[b]) {
      cand.push([
        0.5 * (layout.sOf.get(a)! + layout.sOf.get(b)!),
        `piece end x ${loop.x[b]!.toFixed(1)}`,
      ]);
    }
  }
  for (const key of k.board.rails.plus) {
    for (let j = 1; j < ss.length; j++) {
      const xa = loop.x[ss[j - 1]!]!;
      const xb = loop.x[ss[j]!]!;
      if ((xa - key.x) * (xb - key.x) < 0) {
        const f = (key.x - xa) / (xb - xa);
        const sa = layout.sOf.get(ss[j - 1]!)!;
        cand.push([sa + f * (layout.sOf.get(ss[j]!)! - sa), `rail key x ${key.x.toFixed(2)}`]);
      }
    }
  }
  cand.sort((a, b) => a[0] - b[0]);
  const kept: number[] = [];
  const names: string[] = [];
  const dropped: number[] = [];
  for (const [s, name] of cand) {
    const last = kept.length > 0 ? kept[kept.length - 1]! : 0;
    if (s - last < minGap || 1 - s < minGap) dropped.push(s);
    else {
      kept.push(s);
      names.push(name);
    }
  }
  return { kept, dropped, names };
}

const row = (s: Dev): string => (s.n === 0 ? '-' : `${mm(s.max)} / ${mm(s.p99)} / ${mm(s.rms)}`);

function regionTable(title: string, r: RegionStats): string {
  const lines = [
    `${title} (failed projections: ${r.failed})`,
    '',
    '| Region | n | Kernel -> net max / p99 / rms | n | Net -> kernel max / p99 / rms |',
    '| --- | ---: | --- | ---: | --- |',
  ];
  for (const g of REGIONS) {
    const a = r.kernelToNet[g];
    const b = r.netToKernel[g];
    lines.push(`| ${g} | ${a.n} | ${row(a)} | ${b.n} | ${row(b)} |`);
  }
  for (const dir of ['kernelToNet', 'netToKernel'] as const) {
    lines.push(
      `worst ${dir}: ` +
        REGIONS.map((g) => {
          const w = r.worst[dir][g];
          return `${g} ${mm(w[0]!)} at (${w[1]!.toFixed(1)}, ${w[2]!.toFixed(1)}, ${w[3]!.toFixed(1)})`;
        }).join('; '),
    );
  }
  return lines.join('\n');
}

function seamTable(rs: readonly SeamReading[]): string {
  const lines = [
    '| Seam | readings | G1 angle (deg) | G2 jump (1/cm) | degenerate |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];
  for (const r of rs) {
    lines.push(
      `| ${r.name} | ${r.count} | ${r.angle.toExponential(2)} | ${r.curvature.toExponential(2)} | ${r.degenerate} |`,
    );
  }
  return lines.join('\n');
}

/**
 * How far the G2 net is from the G1 net of the same target, by range and near the seams (within
 * a tenth of a range's width of a break): points of the G2 net on a 400 x 200 grid, projected
 * onto the G1 net. That is the deviation G2 imposes, apart from either net's error.
 */
function g2Cost(g2: NurbsSurface, g1: NurbsSurface, layout: HalfLayout): string {
  const ns = 400;
  const nv = 200;
  const pts = new Float64Array(3 * (ns + 1) * (nv + 1));
  const uv = new Float64Array(2 * (ns + 1) * (nv + 1));
  const vEnd = layout.breaks[4]!;
  let q = 0;
  for (let a = 0; a <= ns; a++) {
    for (let b = 0; b <= nv; b++) {
      const s = 0.005 + (0.99 * a) / ns;
      const v = (vEnd * b) / nv;
      const p = surfacePoint(g2, s, v);
      pts[3 * q] = p.x;
      pts[3 * q + 1] = p.y;
      pts[3 * q + 2] = p.z;
      uv[2 * q] = s;
      uv[2 * q + 1] = v;
      q++;
    }
  }
  const outUV = new Float64Array(uv.length);
  const d = new Float64Array(q);
  projectPointsToSurfaceInto(g1, pts, outUV, d, { seeds: uv });
  const names = ['deck', 'deck blend', 'tuck', 'bottom'];
  const far = new Map<string, number>();
  for (let k = 0; k < q; k++) {
    const v = uv[2 * k + 1]!;
    let r = 0;
    while (r < 3 && v >= layout.breaks[r + 1]!) r++;
    let near = '';
    for (let b = 1; b <= 3; b++) {
      if (
        Math.abs(v - layout.breaks[b]!) <
        0.1 * Math.min(layout.widths[b - 1]!, layout.widths[b]!)
      )
        near = ` near ${['', 'deck band edge', 'apex', 'bottom band edge'][b]}`;
    }
    const key = near === '' ? names[r]! : near.slice(1);
    far.set(key, Math.max(far.get(key) ?? 0, d[k]!));
  }
  return 'G2 net to G1 net (mm, max): ' + [...far].map(([k, v]) => `${k} ${mm(v)}`).join('; ');
}

interface Setup {
  readonly k: Kernel;
  readonly layout: HalfLayout;
  readonly fitSamples: number[];
  readonly held: number[];
}

function setup(name: string, across: readonly number[]): Setup {
  const k = kernelOf(studyBoard(name));
  const taus = across.map((n, r) => (r === 0 ? evenTaus(n) : evenTaus(n).slice(1)));
  const layout = halfLayout(k, { taus });
  const fitSamples = layout.samples.filter((i) => i % 2 === 0);
  const held = layout.samples.filter((i) => i % 2 === 1);
  return { k, layout, fitSamples, held };
}

study('stage 6: least-squares net of the kernel', () => {
  it.runIf(PART === 'smoke')(
    'smoke: shortboard plus half, G1, one net',
    () => {
      const t0 = performance.now();
      const env = (n: string, d: string): string => process.env[n] ?? d;
      const st = setup(
        env('FIT_BOARD', 'shortboard'),
        JSON.parse(env('FIT_ACROSS', '[24, 16, 16, 24]')) as number[],
      );
      const { layout, k } = st;
      const mono = footMonotone(k, layout.samples);
      emit(
        'smoke.md',
        `layout: ${layout.samples.length} samples, sEnd ${layout.sEnd.toFixed(2)} cm, tail between ${layout.tailBetween.join(', ')}; ` +
          `widths ${layout.widths.map((w) => w.toFixed(2)).join(', ')}; slopes ${JSON.stringify(layout.slopes)}; ` +
          `foot turns ${JSON.stringify(mono)}; layout ms ${(performance.now() - t0).toFixed(0)}`,
      );
      const data = siteData(layout, k, st.fitSamples);
      const feats = featureLines(layout, 2.5 / layout.samples.length);
      emit(
        'smoke.md',
        `features kept ${feats.kept.map((s) => s.toFixed(4)).join(' ')}; dropped ${feats.dropped.map((s) => s.toFixed(4)).join(' ')}`,
      );
      const opts: NetOptions = {
        variant: env('FIT_VARIANT', 'G1') as 'G1' | 'G2',
        sBreaks: evenBreaks(Number(env('FIT_S', '48'))),
        vFracs: (JSON.parse(env('FIT_V', '[4, 3, 3, 4]')) as number[]).map((n) => evenBreaks(n)),
        features: feats.kept,
        bend: Number(env('FIT_BEND', '0')),
      };
      const net = fitNet(layout, data.points, data.uv, opts);
      emit(
        'smoke.md',
        `net ${net.controls} controls; fit ${net.ms.toFixed(0)} ms; kernel eval ${data.ms.toFixed(0)} ms; ` +
          `residual max ${mm(net.fit.maxError)} rms ${mm(net.fit.rmsError)}; warnings ${JSON.stringify([...net.warnings])}`,
      );
      const m = measureNet(layout, k, net.surface, data.points, data.uv, st.held, {
        grid: 1,
        stripSteps: 16,
        netSteps: 12,
      });
      emit(
        'smoke.md',
        regionTable(
          `${opts.variant} ${env('FIT_S', '48')} x ${env('FIT_V', '[4, 3, 3, 4]')}, bend ${opts.bend}`,
          m,
        ),
      );
      expect(net.controls).toBeGreaterThan(0);
    },
    3_600_000,
  );

  it.runIf(PART === 'refine')(
    'refine: shortboard, both variants, three targets',
    () => {
      const env = (n: string, d: string): string => process.env[n] ?? d;
      const board = env('FIT_BOARD', 'shortboard');
      const across = JSON.parse(env('FIT_ACROSS', '[24, 16, 16, 24]')) as number[];
      const st = setup(board, across);
      const { layout, k } = st;
      const panelsAll = env('FIT_PANELS_ALL', '1') === '1';
      const data = siteData(layout, k, st.fitSamples, panelsAll ? st.held : []);
      const isoLen = data.starts[1]! - data.starts[0]!;
      const feats = featureLines(layout, 2.5 / layout.samples.length);
      const variants = JSON.parse(env('FIT_VARIANTS', '["G1", "G2"]')) as ('G1' | 'G2')[];
      const targets = JSON.parse(env('FIT_TARGETS', '[0.01, 0.005, 0.002]')) as number[];
      const file = `refine-${board}.md`;
      emit(
        file,
        `## ${board}: ${st.fitSamples.length} fit isos x ${isoLen} points; held out ${st.held.length} isos; across data ${JSON.stringify(across)}; features ${feats.kept.length} kept, ${feats.dropped.length} dropped`,
      );
      const g1Nets = new Map<number, NurbsSurface>();
      for (const variant of variants) {
        for (const target of targets) {
          const t0 = performance.now();
          const r = refineNet(layout, data, {
            variant,
            features: feats.kept,
            bend: Number(env('FIT_BEND', '0')),
            target,
            share: Number(env('FIT_SHARE', '0.5')),
            maxControls: Number(env('FIT_MAX', '6000')),
            maxPasses: Number(env('FIT_PASSES', '12')),
            startS: Number(env('FIT_S0', '16')),
            startV: JSON.parse(env('FIT_V0', '[2, 1, 1, 2]')) as number[],
            minIsos: Number(env('FIT_MINISOS', '2')),
          });
          const refineMs = performance.now() - t0;
          const last = r.passes[r.passes.length - 1]!;
          emit(
            file,
            `\n### ${variant}, target ${mm(target)} mm: ${r.why} after ${r.passes.length} passes; ${last.controls} controls (${last.sSpans} s spans x v spans ${JSON.stringify(last.vSpans)}); last fit ${last.fitMs.toFixed(0)} ms; refinement ${refineMs.toFixed(0)} ms; kernel evaluation of the data ${data.ms.toFixed(0)} ms; data residual ${mm(last.residual)} mm; warnings ${JSON.stringify([...r.net.warnings])}; last marks ${JSON.stringify(r.marks)}`,
          );
          emit(
            file,
            'passes (controls: data residual, body residual, at x): ' +
              r.passes
                .map(
                  (p) =>
                    `${p.controls}: ${mm(p.residual)}, ${mm(p.bodyResidual)}, ${p.at[0]!.toFixed(1)} [body at ${p.bodyAt.map((x) => x.toFixed(2)).join(' ')}]`,
                )
                .join('; '),
          );
          const m = measureNet(layout, k, r.net.surface, data.points, data.uv, st.held, {
            grid: Number(env('FIT_GRID', '0.5')),
            stripSteps: 32,
            netSteps: 24,
          });
          emit(file, regionTable(`held-out, ${variant} at ${mm(target)} mm`, m));
          const S = r.net.surface;
          const vb = layout.breaks;
          const vs = Array.from({ length: 81 }, (_, j) => (vb[4]! * j) / 80);
          const seams: SeamReading[] = [
            ...acrossSeams(
              S,
              [
                { name: 'deck band edge', v: vb[1]! },
                { name: 'apex', v: vb[2]! },
                { name: 'bottom band edge', v: vb[3]! },
              ],
              200,
              0.01,
            ),
            ...alongSeams(
              S,
              feats.kept.map((s, j) => ({ name: feats.names[j]!, s })),
              vs,
            ),
            mirrorSeam(S, 'deck stringer', 'v', 0, [0.01, 0.99], 200),
            mirrorSeam(S, 'bottom stringer', 'v', vb[4]!, [0.01, 0.99], 200),
            mirrorSeam(S, 'nose crossing', 'u', 0, [0, vb[4]!], 200),
            mirrorSeam(S, 'tail crossing', 'u', 1, [0, vb[4]!], 200),
          ];
          emit(file, seamTable(seams));
          if (variant === 'G1') g1Nets.set(target, S);
          const g1 = g1Nets.get(target);
          if (variant === 'G2' && g1 !== undefined) emit(file, g2Cost(S, g1, layout));
        }
      }
      expect(variants.length).toBeGreaterThan(0);
    },
    3_600_000,
  );

  it.runIf(PART === 'kernel')(
    "kernel: the analytic surface's own steps",
    () => {
      const env = (n: string, d: string): string => process.env[n] ?? d;
      const board = env('FIT_BOARD', 'shortboard');
      const st = setup(board, [4, 4, 4, 4]);
      const { layout, k } = st;
      const file = `kernel-${board}.md`;
      const x0 = k.built.xiMin;
      const x1 = k.built.xiMax;
      const inBody = (x: number): boolean => x > x0 + 5 && x < x1 - 5;
      type Acc = { body: Step[]; ends: Step[] };
      const acc = (): Acc => ({ body: [], ends: [] });
      const deck = acc();
      const tuck = acc();
      const apex = acc();
      for (const i of layout.samples) {
        if (i === 0) continue;
        const iso = isoOf(k, i);
        const where = inBody(iso.place.x) ? 'body' : 'ends';
        deck[where].push(bandEdgeStep(k, iso, 0));
        tuck[where].push(bandEdgeStep(k, iso, 1));
        apex[where].push(apexStep(k, iso));
      }
      const summary = (xs: Step[]): string => {
        if (xs.length === 0) return '-';
        const a = xs.map((x) => x.angle).sort((p, q) => p - q);
        const c = xs.map((x) => x.curvature).sort((p, q) => p - q);
        const sideMax = Math.max(
          ...xs.map((x) => Math.max(Math.abs(x.sides[0]), Math.abs(x.sides[1]))),
        );
        const p99 = (v: number[]): number =>
          v[Math.min(v.length - 1, Math.floor(0.99 * v.length))]!;
        return `${a[a.length - 1]!.toExponential(2)} / ${p99(a).toExponential(2)} | ${c[c.length - 1]!.toFixed(3)} / ${p99(c).toFixed(3)} / median ${c[Math.floor(c.length / 2)]!.toFixed(3)} | ${sideMax.toFixed(3)}`;
      };
      emit(
        file,
        `## ${board}: kernel steps (angle deg max / p99 | curvature 1/cm max / p99 / median | largest curvature either side)`,
      );
      emit(file, '| Seam | Where | n | Steps |\n| --- | --- | ---: | --- |');
      for (const [name, a] of [
        ['deck band edge', deck],
        ['bottom band edge (tuck)', tuck],
        ['apex', apex],
      ] as const) {
        for (const w of ['body', 'ends'] as const)
          emit(file, `| ${name} | ${w} | ${a[w].length} | ${summary(a[w])} |`);
      }
      // stringer
      for (const which of [0, 1] as const) {
        const xs: Step[] = [];
        for (let x = x0 + 1; x < x1 - 1; x += 1) xs.push(stringerStep(k, which, x));
        emit(
          file,
          `| ${which === 0 ? 'deck' : 'bottom'} stringer | x every 1 cm | ${xs.length} | ${summary(xs)} |`,
        );
      }
      // rail keys (plus side)
      for (const key of k.board.rails.plus) {
        if (!(key.x > x0 + 1 && key.x < x1 - 1)) continue;
        const xs: Step[] = [];
        for (const side of [0, 1] as const)
          for (let j = 0; j <= 10; j++) xs.push(keyStep(k, k.plus, key.x, side, j / 10));
        emit(
          file,
          `| rail key x = ${key.x.toFixed(2)} | both strips, t every 0.1 | ${xs.length} | ${summary(xs)} |`,
        );
      }
      // panel crease lines inside the band edge
      for (const which of [0, 1] as const) {
        let worst = 0;
        let at = [0, 0];
        let over = 0;
        let count = 0;
        for (const i of layout.samples) {
          if (i % 4 !== 0) continue;
          const iso = isoOf(k, i);
          const foot = which === 0 ? iso.section.deck : iso.section.tuck;
          if (!inBody(foot.qx)) continue;
          const [a, y] = panelCrease(k, which, foot.qx, foot.qy, 0.01);
          count++;
          if (a > 0.1) over++;
          if (a > worst) {
            worst = a;
            at = [foot.qx, y];
          }
        }
        emit(
          file,
          `${which === 0 ? 'deck' : 'bottom'} panel, largest slope-angle change over 0.01 cm across the board inside the band edge (body, every 4th sample): ${worst.toFixed(3)} deg at x ${at[0]!.toFixed(1)}, y ${at[1]!.toFixed(2)}; ${over} of ${count} sections over 0.1 deg`,
        );
      }
      const floor = layout.samples.filter(
        (i) =>
          k.built.laws.deckWidth[i]! <= TRIM.bandMin + 1e-9 ||
          k.built.laws.tuckWidth[i]! <= TRIM.bandMin + 1e-9,
      ).length;
      emit(
        file,
        `band or tuck at the floor bandMin (${TRIM.bandMin} cm) on ${floor} of ${layout.samples.length} half samples`,
      );
      expect(deck.body.length).toBeGreaterThan(0);
    },
    3_600_000,
  );
});
