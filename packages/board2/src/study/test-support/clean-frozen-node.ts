// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: clean-frozen.ts's timing run in plain Node, as a bundle (rounds/h/frozen-bundle-run.mjs builds it,
 * with clean-geom-shim.ts in front of geom's solver). Lines go to COMPILE_OUT/frozen-time.txt.
 *
 *   FROZEN_BOARDS='["funboard","shortboard"]' FROZEN_REPS=5 COMPILE_OUT=<dir> node rounds/h/frozen-bundle-run.mjs <worktree>
 */
import { studyBoard } from './boards';
import { EDITS, frozenReports } from './clean-frozen';
import { emit } from './clean-gates';
import { loadNow } from './clean-prof';

const BOARDS = JSON.parse(process.env.FROZEN_BOARDS ?? '["funboard","shortboard"]') as string[];
const REPS = Math.max(2, Number(process.env.FROZEN_REPS ?? '5'));

emit(
  'frozen-time.txt',
  `# plain node ${process.version}, bundled; load at start ${loadNow()}; PROVISIONAL unless the load is below 1`,
);
for (const name of BOARDS) {
  for (const r of frozenReports(name, studyBoard(name), EDITS, REPS, true)) {
    for (const l of r.lines) emit('frozen-time.txt', l);
  }
}
emit('frozen-time.txt', `# load at the end ${loadNow()}`);
