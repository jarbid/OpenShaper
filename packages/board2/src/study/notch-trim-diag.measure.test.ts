// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Diagnostic after the stage 1 trip (notch-trim.measure.test.ts): the headings of each foot at the shared corner. Measurement only; nothing here changes a fill.
 *
 *   COMPILE_STUDY=1 pnpm --filter @openshaper/board2 exec vitest run src/study/test-support/notch-trim-diag.measure.test.ts
 */
import { surfaceDerivatives } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { footCorner, wingCorner } from './test-support/clean-notch';
import { study } from './test-support/clean-gates';
import { boardRunOf } from './test-support/clean-run';
import { DEG, sharedCorner } from './test-support/notch-trim';

study('notch trim diagnostic: the shared corner', () => {
  it('headings at the shared corner and the fold runs', () => {
    for (const name of ['fish-shortboard', 'swallow-shortboard']) {
      const run = boardRunOf(name);
      const c = sharedCorner(run);
      const wc = wingCorner(run.rr.pb.O, run.rr.half);
      for (const [which, v] of [
        ['deck', 1],
        ['bottom', 3],
      ] as const) {
        const own = footCorner(run.band, v, wc.s0, wc.s1, (-3 * Math.PI) / 4);
        const hd = (s: number): number => {
          const d = surfaceDerivatives(run.band, s, v, 1).Su;
          return Math.atan2(d.y, d.x) * DEG;
        };
        console.log(
          `${name} ${which}: own corner s ${own.toFixed(5)} heading ${hd(own).toFixed(2)}; shared s ${c.s.toFixed(5)} heading ${hd(c.s).toFixed(2)} deg; shared less own ${((c.s - own) * run.half).toFixed(3)} cm of foot`,
        );
      }
    }
    expect(true).toBe(true);
  }, 1_200_000);
});
