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
import { fitNet } from './test-support/fit-net';
import type { NetOptions } from './test-support/fit-net';
import { kernelOf } from './test-support/strip';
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
function featureLines(layout: HalfLayout, minGap: number): { kept: number[]; dropped: number[] } {
  const k = layout.kernel;
  const loop = k.mesh.loop;
  const cand: number[] = [];
  const ss = layout.samples;
  for (let j = 1; j < ss.length; j++) {
    const a = ss[j - 1]!;
    const b = ss[j]!;
    if (loop.seg[a] !== loop.seg[b]) cand.push(0.5 * (layout.sOf.get(a)! + layout.sOf.get(b)!));
  }
  for (const key of k.board.rails.plus) {
    for (let j = 1; j < ss.length; j++) {
      const xa = loop.x[ss[j - 1]!]!;
      const xb = loop.x[ss[j]!]!;
      if ((xa - key.x) * (xb - key.x) < 0) {
        const f = (key.x - xa) / (xb - xa);
        const sa = layout.sOf.get(ss[j - 1]!)!;
        cand.push(sa + f * (layout.sOf.get(ss[j]!)! - sa));
      }
    }
  }
  cand.sort((a, b) => a - b);
  const kept: number[] = [];
  const dropped: number[] = [];
  for (const s of cand) {
    const last = kept.length > 0 ? kept[kept.length - 1]! : 0;
    if (s - last < minGap || 1 - s < minGap) dropped.push(s);
    else kept.push(s);
  }
  return { kept, dropped };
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
  return lines.join('\n');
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
  it.runIf(PART === 'smoke')('smoke: shortboard plus half, G1, one net', () => {
    const t0 = performance.now();
    const st = setup('shortboard', [24, 16, 16, 24]);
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
      variant: 'G1',
      spansS: 48,
      spansV: [4, 3, 3, 4],
      features: feats.kept,
      bend: 0,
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
    emit('smoke.md', regionTable('G1 48 x [4,3,3,4], bend 0', m));
    expect(net.controls).toBeGreaterThan(0);
  });
});
