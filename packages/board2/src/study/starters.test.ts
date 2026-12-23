// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The starting boards of the new engine against the gallery's they were made from. To make them again:
 * `WRITE_STARTERS=1 pnpm exec vitest run src/study/starters.test.ts --silent=false`, then format the file.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONVERSION_BUDGET } from '../clean/budget';
import { buildCurves } from '../core';
import { STARTERS } from '../starters';
import { buildRails, meshRails } from '../trim/native';
import { apart, halfOf, halfOfMesh } from './test-support/curves-apart';
import { STARTED_FROM, plainGallery, starterFrom } from './test-support/starters';

const WRITE = process.env.WRITE_STARTERS !== undefined;
const boards = WRITE
  ? STARTED_FROM.map((s) => ({ name: s.name, board: starterFrom(s) }))
  : STARTERS;
if (WRITE)
  writeFileSync(
    fileURLToPath(new URL('../starters/boards.json', import.meta.url)),
    JSON.stringify(boards, null, 2),
  );

describe('the starting boards', () => {
  it('are the app’s five', () => {
    expect(boards.map((b) => b.name)).toEqual(STARTED_FROM.map((s) => s.name));
  });

  it.each(STARTED_FROM.map((s, i) => [s.name, s.gallery, boards[i]!.board] as const))(
    '%s builds with its hard tail, and without it is within 3 mm of the old one and 1 mm over 95 parts in 100',
    (name, gallery, board) => {
      const hard = buildCurves(board);
      expect(hard.ok ? null : hard.message).toBeNull();
      const r = buildCurves({ ...board, edges: [] });
      if (!r.ok) throw new Error(r.message);
      const today = buildRails(plainGallery(gallery));
      if (!today.ok) throw new Error('today’s engine refuses it');
      const theirs = halfOfMesh(meshRails(today.value));
      const ours = halfOf(r.value.parts, 1.4 * board.length);
      for (const off of [apart(ours, theirs, board.length), apart(theirs, ours, board.length)]) {
        if (WRITE || process.env.CURVES_STUDY)
          console.log(
            name,
            Object.entries(off)
              .map(
                ([k, v]) =>
                  `${k} ${(10 * v.most).toFixed(2)}/${(10 * v.p95).toFixed(2)}/${(10 * v.half).toFixed(2)}`,
              )
              .join(' '),
          );
        expect(off.all.most).toBeLessThanOrEqual(CONVERSION_BUDGET.maxDeviation);
        expect(off.all.p95).toBeLessThanOrEqual(CONVERSION_BUDGET.typicalDeviation);
      }
    },
  );

  it.each(boards.map((b) => [b.name, b.board] as const))(
    '%s has its rocker and deck points at the same few places',
    (_, board) => {
      expect(board.deck.map(([at]) => at)).toEqual(board.rocker.map(([at]) => at));
      expect(board.rocker.length).toBeLessThanOrEqual(9);
    },
  );
});
