// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Round R1, one fact read off a finished run: where the fills fold. The Shortboard's deck and bottom fills
 * lose their `folds` row when K is grown (arm `on`, CLEAN_GROW=1) against today's K (arm `off`); this reads
 * `foldScan` over each fill's u isos, by end (the nearer corner in u) and by cm of outline from that corner
 * (the bins of the seam tables), and for every bin that folds lists the folding isos' range. The fills are
 * clean-family.measure.test.ts's (`heightsOf(band, rr.pb.O, run.base(which))`, the defaults); nothing is
 * changed, only read. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_GROW=1] [FOLDS_BOARDS='["shortboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-folds.measure.test.ts
 *
 * Output (COMPILE_OUT): folds-<board>-<arm>.txt.
 */
import { curvePoint } from '@openshaper/geom';
import { it } from 'vitest';
import { emit, f, foldsOf, planSign, study, uGrid } from './test-support/clean-gates';
import { heightsOf } from './test-support/clean-heights';
import { GROW } from './test-support/clean-knots';
import { boardRunOf } from './test-support/clean-run';
import { foldScan } from './test-support/clean-tips';

const NAMES = JSON.parse(process.env.FOLDS_BOARDS ?? '["shortboard"]') as string[];
const ARM = GROW.grow === true ? 'on' : 'off';
const BINS = [1, 3, 6, 12, 25, 50, Infinity];

study(`R1: where the fills fold (arm ${ARM})`, () => {
  for (const name of NAMES)
    it(`${name}: fold scan of the deck and bottom fills, by end and distance from the corner`, () => {
      const run = boardRunOf(name);
      const O = run.rr.pb.O;
      const file = `folds-${name}-${ARM}.txt`;
      for (const which of ['deck', 'bottom'] as const) {
        const F = heightsOf(run.band, O, run.base(which));
        const us = uGrid(F.sN, F.sT);
        const mid = 0.5 * (F.sN + F.sT);
        const sign = planSign(F.surface);
        const scan = (g: Float64Array): { flips: number; planWrong: number; skipped: number } =>
          foldScan(F.surface, [{ name: which, v0: 0, v1: 1, planSign: sign }], g)[0]!;
        emit(file, `${name} ${which} (arm ${ARM}): ${foldsOf(F, run.half).line.trim()}`);
        for (const end of ['nose', 'tail'] as const) {
          const away = (u: number): number => (end === 'nose' ? u - F.sN : F.sT - u) * run.half;
          let lo = 0;
          for (const hi of BINS) {
            const g = us.filter(
              (u) => (end === 'nose' ? u < mid : u >= mid) && away(u) >= lo && away(u) < hi,
            );
            lo = hi === Infinity ? lo : hi;
            if (g.length === 0) continue;
            const r = scan(g);
            emit(
              file,
              `  ${end} to ${f(hi, 0)} cm: ${g.length} isos, flips ${r.flips}, plan-wrong ${r.planWrong}, skipped ${r.skipped}`,
            );
            if (r.flips + r.planWrong === 0) continue;
            const bad = [...g].filter((u) => {
              const q = scan(Float64Array.of(u));
              return q.flips + q.planWrong > 0;
            });
            const d = bad.map(away);
            emit(
              file,
              `    folding isos ${bad.length}: ${f(Math.min(...d), 3)} to ${f(Math.max(...d), 3)} cm from the ${end} corner, outline x ${f(curvePoint(O, bad[0]!).x, 2)} to ${f(curvePoint(O, bad[bad.length - 1]!).x, 2)}`,
            );
          }
        }
      }
      // no assertion: the file is the result
    }, 300_000);
});
