// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the study's compile timed in plain Node, as a bundle (rounds/d2/bundle-run.mjs builds and
 * runs it). The test runner turns every read of an imported constant into a getter call, and the app's
 * bundle has none, so a loop that reads `TRIM` per iteration runs about ten times slower under the
 * runner (docs/design/compile-perf.md, "The harness"). Same compile, same timer and stage names as
 * clean-perf.measure.test.ts; the lines go to COMPILE_OUT/node-time.txt and node-hash.txt (the hash
 * lines have hash-gate.txt's format, for a diff).
 *
 *   PERF_BOARDS='["shortboard"]' PERF_RUNS=4 COMPILE_OUT=<dir> node rounds/d2/bundle-run.mjs <worktree>
 */
import { studyBoard } from './boards';
import { compileOf, hashesOf } from './clean-compile';
import { emit } from './clean-gates';
import { lapLines, loadNow, median, ms, timed } from './clean-prof';

const BOARDS = JSON.parse(
  process.env.PERF_BOARDS ?? '["shortboard","funboard","longboard"]',
) as string[];
const RUNS = Math.max(2, Number(process.env.PERF_RUNS ?? '4'));

emit(
  'node-time.txt',
  `# plain node ${process.version}, bundled; load at start ${loadNow()}; PROVISIONAL unless the load is below 1`,
);
for (const name of BOARDS) {
  const board = studyBoard(name);
  for (const construction of [false, true]) {
    const runs = [];
    for (let i = 0; i < RUNS; i++)
      runs.push(timed((stage) => compileOf(board, { construction, stage })));
    const warm = runs.slice(1);
    const best = warm.reduce((a, b) => (b.wall < a.wall ? b : a));
    emit(
      'node-time.txt',
      `${name} ${construction ? 'construction' : 'default'}: run 1 ${ms(runs[0]!.wall)} ms; warm ${warm.map((r) => ms(r.wall)).join(' / ')} ms; best ${ms(best.wall)} ms (cpu ${ms(best.cpu)}), median ${ms(median(warm.map((r) => r.wall)))}; load ${runs[0]!.loadBefore} -> ${warm[warm.length - 1]!.loadAfter}`,
    );
    for (const l of lapLines(best)) emit('node-time.txt', l);
  }
  const h = hashesOf(compileOf(board, {}));
  for (const k of ['ring', 'deck', 'bottom'] as const)
    emit('node-hash.txt', `${name} default ${k}: ${h[k].size} cw ${h[k].cw}`);
}
