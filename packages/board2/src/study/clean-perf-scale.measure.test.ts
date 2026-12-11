// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * How each stage's cost grows with the samples, K, the dense outline's spacing and the fills' corner
 * refinement (docs/design/compile-perf.md, T2). The loop builder is memoized here (its cost is O(n^2)
 * in the dense outline and would hide the other stages; clean-perf.measure.test.ts, part `loop`, times
 * it on its own) and every point is warmed once before it is timed.
 *
 *   COMPILE_STUDY=1 PERF_BOARD=shortboard COMPILE_OUT=<dir> \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-perf-scale.measure.test.ts
 */
import { it, vi } from 'vitest';

vi.mock('../trim/loop', async (importOriginal) => {
  const m = await importOriginal<typeof import('../trim/loop')>();
  const { memoizedLoop } = await import('./test-support/clean-prof');
  return { ...m, buildLoop: memoizedLoop(m.buildLoop) };
});

import { studyBoard } from './test-support/boards';
import { compileOf } from './test-support/clean-compile';
import type { Compiled, CompileOptions } from './test-support/clean-compile';
import { emit, study } from './test-support/clean-gates';
import { loadNow, timed } from './test-support/clean-prof';
import type { RunTimes } from './test-support/clean-prof';

const NAME = process.env.PERF_BOARD ?? 'shortboard';
const ms = (x: number): string => x.toFixed(1);

interface Point {
  readonly sweep: string;
  readonly value: string;
  readonly opts: CompileOptions;
}

const POINTS: Point[] = [
  { sweep: 'default', value: '-', opts: {} },
  ...[0.05, 0.2, 0.4, 0.8].map((v) => ({ sweep: 'step', value: String(v), opts: { step: v } })),
  ...[0.2, 0.1].map((v) => ({ sweep: 'spacing', value: String(v), opts: { spacing: v } })),
  ...(['outline', 'all'] as const).map((v) => ({ sweep: 'k', value: v, opts: { k: v } })),
  ...[4, 8, 16].map((v) => ({ sweep: 'minData', value: String(v), opts: { minData: v } })),
  { sweep: 'refine', value: 'off', opts: { refine: 'off' as const } },
];

study('the compile: how the stages grow', () => {
  it(`${NAME}: sweeps of step, spacing, K and refinement`, () => {
    const board = studyBoard(NAME);
    emit(
      'scale.txt',
      `# ${NAME}; the loop builder memoized and warmed; best of 3 after a warm-up; load at start ${loadNow()}; PROVISIONAL times`,
    );
    for (const route of ['default', 'construction'] as const)
      for (const p of POINTS) {
        const o: CompileOptions = { ...p.opts, construction: route === 'construction' };
        try {
          compileOf(board, o);
          let last: Compiled | undefined;
          const runs: RunTimes[] = [];
          for (let i = 0; i < 3; i++)
            runs.push(
              timed((stage) => {
                last = compileOf(board, { ...o, stage });
              }),
            );
          const best = runs.reduce((a, b) => (b.wall < a.wall ? b : a));
          const c = last!;
          const stages = [...best.laps].map(([k, l]) => `${k} ${ms(l.selfCpu)}`).join('; ');
          emit(
            'scale.txt',
            `${route} ${p.sweep} ${p.value}: dense n ${c.half.dense.x.length}, samples m ${c.src.today.s.length}, K ${c.pb.K.count}, ring ${c.ring.band.u.count} x ${c.ring.band.v.count}, fill ${c.deck.surface.u.count} x ${c.deck.surface.v.count}; best wall ${ms(best.wall)} cpu ${ms(best.cpu)} (load ${best.loadAfter}); self cpu ms by stage: ${stages}`,
          );
          emit(
            'scale.jsonl',
            JSON.stringify({
              board: NAME,
              route,
              sweep: p.sweep,
              value: p.value,
              n: c.half.dense.x.length,
              m: c.src.today.s.length,
              K: c.pb.K.count,
              ring: [c.ring.band.u.count, c.ring.band.v.count],
              fill: [c.deck.surface.u.count, c.deck.surface.v.count],
              wall: best.wall,
              cpu: best.cpu,
              load: best.loadAfter,
              stages: Object.fromEntries(
                [...best.laps].map(([k, l]) => [
                  k,
                  { cpu: l.cpu, selfCpu: l.selfCpu, calls: l.calls },
                ]),
              ),
            }),
          );
        } catch (e) {
          emit(
            'scale.txt',
            `${route} ${p.sweep} ${p.value}: FAILED ${e instanceof Error ? e.message : String(e)}`,
          );
        }
      }
  }, 3_600_000);
});
