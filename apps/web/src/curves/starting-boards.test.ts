// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What each starting board opens with, by the research (docs/design/feature-presets.md 14): its usual bottom, its usual
 * fins, and the hard tail edge that follows them; and a rolled edge on the notch of the Fish, as every new fish has it.
 * board2's `study/starters.test.ts` draws the boards without; to put these on them afterwards, from apps/web:
 * `WRITE_STARTERS=1 pnpm exec vitest run src/curves/starting-boards.test.ts`, then format the file.
 */
import { writeFileSync } from 'node:fs';
import { buildCurves, standFins, type CurvesBoard } from '@openshaper/board2/core';
import {
  readBottom,
  readFins,
  setBottom,
  setFins,
  setNotch,
  type BottomPresetId,
  type FinPresetId,
} from '@openshaper/store/curves';
import { expect, it } from 'vitest';
import { READER, STARTERS } from './engine';
import { USUAL_FOAM } from './foam-limits';

const OPENS_WITH: Readonly<Record<string, readonly [BottomPresetId, FinPresetId]>> = {
  Shortboard: ['single-double', 'thruster'],
  'Mid length': ['single-vee', '2+1'],
  'Mini Simmons': ['vee', 'keel-twin'],
  Longboard: ['single-vee', '2+1'],
  Fish: ['vee', 'keel-twin'],
  Groveler: ['single-double-vee', 'quad'],
};

const fitted = (name: string, board: CurvesBoard): CurvesBoard => {
  const [bottom, fins] = OPENS_WITH[name]!;
  const edges = board.edges.map((e) => ({ ...e, follows: 'fins' as const }));
  const all = setBottom(setFins({ ...board, edges }, fins), bottom);
  return setNotch(all, 'rolled', READER);
};
const boards = process.env.WRITE_STARTERS
  ? STARTERS.map(({ name, board }) => ({ name, board: fitted(name, board) }))
  : STARTERS;
if (process.env.WRITE_STARTERS)
  writeFileSync('../../packages/board2/src/starters/boards.json', JSON.stringify(boards, null, 2));

it('are the ones with an answer here', () => {
  expect(boards.map((b) => b.name)).toEqual(Object.keys(OPENS_WITH));
});

it.each(boards.map((b) => [b.name, b.board] as const))(
  'the %s has its usual bottom, fins and notch, and they fit',
  (name, board) => {
    const [bottom, fins] = OPENS_WITH[name]!;
    expect(board).toEqual(fitted(name, board));
    expect(readBottom(board, READER)).toEqual({ id: bottom, usual: true });
    expect(readFins(board)).toEqual({ id: fins, usual: true });
    const built = buildCurves(board);
    if (!built.ok) throw new Error(built.message);
    expect(standFins(built.value).warnings).toEqual([]);
    expect(built.value.report.foam!.inside!.left).toBeGreaterThan(USUAL_FOAM.warn);
  },
);
