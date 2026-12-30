// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves } from '@openshaper/board2/core';
import { createCurvesStore, TAIL_CHOICES } from '@openshaper/store/curves';
import { expect, it } from 'vitest';
import { READER, STARTERS } from './engine';

it.each(STARTERS)(
  'every set can be picked with every tail, in either order: $name',
  ({ name, board }) => {
    const refused: string[] = [];
    for (const tail of TAIL_CHOICES)
      for (const set of ['four', 'six', 'eight'] as const) {
        const [first, after] = [0, 1].map(() => createCurvesStore({ name, board }, READER)) as [
          ReturnType<typeof createCurvesStore>,
          ReturnType<typeof createCurvesStore>,
        ];
        first.getState().chooseTail(tail.id);
        first.getState().chooseChannels(set);
        after.getState().chooseChannels(set);
        after.getState().chooseTail(tail.id);
        // a set picked before the tail is laid anew with it
        expect(after.getState().board).toEqual(first.getState().board);
        const r = buildCurves(first.getState().board);
        if (!r.ok) refused.push(`${tail.id} ${set}: ${r.message}`);
      }
    expect(refused).toEqual([]);
  },
  60_000,
);
