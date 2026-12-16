// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the cost of rung 2a's fit in plain Node (bundled by rounds/i/bundle-run-i.mjs; the vitest runner inflates
 * timings about five times, docs/design/compile-perf.md). The ring is built once (not timed); each run of the fit is
 * timed per pass. Lines go to COMPILE_OUT/node-fit-time.txt.
 *
 *   ENTRY=clean-fillfirst2-node.ts COMPILE_OUT=<dir> CLEAN_SOURCE=native CLEAN_GROW=1 node rounds/i/bundle-run-i.mjs <worktree>
 */
import { emit } from './clean-gates';
import { fitFill } from './clean-fillfirst2';
import { heightsOf } from './clean-heights';
import { boardRunOf } from './clean-run';

const WHICH = (process.env.FF2_WHICH ?? 'deck') as 'deck' | 'bottom';
const NAMES = JSON.parse(process.env.FF2_BOARDS ?? '["funboard"]') as string[];
for (const name of NAMES) {
  const run = boardRunOf(name);
  const F0 = heightsOf(run.band, run.rr.pb.O, { ...run.base(WHICH), ties: 'g0', refine: 'off' });
  for (let rep = 0; rep < 3; rep++) {
    const t0 = performance.now();
    const res = fitFill(F0, { data: run.heightOf(WHICH) }, () => undefined);
    const total = performance.now() - t0;
    const fit = res.passes.reduce((a, p) => a + p.ms.data + p.ms.prep + p.ms.solve, 0);
    emit(
      'node-fit-time.txt',
      `${name} ${WHICH} run ${rep + 1}: ${res.passes.length} passes, whole loop ${total.toFixed(0)} ms (fit ${fit.toFixed(0)} ms, readings ${(total - fit).toFixed(0)} ms); per pass data / prepare / solve / read ms: ${res.passes.map((p) => `${p.ms.data.toFixed(0)}/${p.ms.prep.toFixed(0)}/${p.ms.solve.toFixed(1)}/${p.ms.read.toFixed(0)}`).join(', ')}`,
    );
  }
}
