// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, standFins } from '@openshaper/board2/core';
import { createCurvesStore, TAIL_CHOICES } from '@openshaper/store/curves';
import { expect, it } from 'vitest';
import { READER, STARTERS } from './engine';

it.each(STARTERS)(
  'every set can be picked with every tail, in either order: $name',
  ({ name, board }) => {
    const refused: string[] = [];
    const warned: string[] = [];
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
        // nor does a usual set start the board with a warning, with the fins the board comes with
        else
          warned.push(
            ...standFins(r.value)
              .warnings.filter((w) => /channel/.test(w.text))
              .map((w) => `${tail.id} ${set}: ${w.text}`),
          );
      }
    // known since the boxes have their real widths, and waiting to be decided: eight narrow channels run under the
    // Groveler's rear boxes, and under the Shortboard's side boxes where the tail comes to a point or a round
    const crossed = (tails: readonly string[], who: string): string[] =>
      tails.map((t) => `${t} eight: The ${who}: their boxes lie across the edge of a channel.`);
    expect(warned).toEqual(
      name === 'Groveler'
        ? crossed(
            TAIL_CHOICES.map((t) => t.id).filter((t) => t !== 'diamond'),
            'rear fins',
          )
        : name === 'Shortboard'
          ? crossed(['round', 'rounded-pin', 'pin'], 'side fins')
          : [],
    );
    expect(refused).toEqual([]);
  },
  60_000,
);
