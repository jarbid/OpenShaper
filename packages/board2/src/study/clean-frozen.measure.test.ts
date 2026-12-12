// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The frozen-K re-solve of the clean compile (test-support/clean-frozen.ts), the correctness part: what the kept
 * factors give against a rebuild at the same K, which columns an edit changes, whether K itself moves. Times are
 * not read here (the runner makes them about five times too slow): rounds/h/frozen-bundle-run.mjs times it in
 * plain Node. The control (no edit) must replay bit-equal: it checks the recorder and the pairing.
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [FROZEN_BOARDS='["funboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-frozen.measure.test.ts
 */
import { expect, it, vi } from 'vitest';

vi.mock('@openshaper/geom', async (importOriginal) => {
  const g = await importOriginal<typeof import('@openshaper/geom')>();
  const { wrapGeom } = await import('./test-support/clean-frozen-rec');
  return { ...g, ...wrapGeom(g) };
});

import { studyBoard } from './test-support/boards';
import { EDITS, frozenReports } from './test-support/clean-frozen';
import { emit, study } from './test-support/clean-gates';

const BOARDS = JSON.parse(process.env.FROZEN_BOARDS ?? '["funboard","shortboard"]') as string[];

study('frozen-K re-solve of the clean compile', () => {
  for (const name of BOARDS) {
    it(`${name}: kept factors against a rebuild at the same K`, () => {
      const reports = frozenReports(name, studyBoard(name), EDITS, 1, false);
      for (const r of reports) for (const l of r.lines) emit('frozen-check.txt', l);
      const control = reports.find((r) => r.control)!;
      expect(control.changed).toBe(0);
      expect(control.cp).toBe(0);
    }, 1_800_000);
  }
});
