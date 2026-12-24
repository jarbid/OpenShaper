// SPDX-License-Identifier: GPL-3.0-or-later
/** The setup each starting board is to open with, by the research (docs/design/feature-presets.md 5). */
import { draftCurves, standFins } from '@openshaper/board2/core';
import { readFins, setFins, tailEdge, type FinPresetId } from '@openshaper/store/curves';
import { expect, it } from 'vitest';
import { STARTERS } from './engine';

const OPENS_WITH: Readonly<Record<string, FinPresetId>> = {
  Shortboard: 'thruster',
  'Mid length': '2+1',
  'Mini Simmons': 'keel-twin',
  Longboard: '2+1',
  Fish: 'keel-twin',
  Groveler: 'quad',
};

it('fits its setup on every starting board, with the hard edge to the front fins', () => {
  expect(STARTERS.map((s) => s.name)).toEqual(Object.keys(OPENS_WITH));
  for (const { name, board } of STARTERS) {
    const following = {
      ...board,
      edges: board.edges.map((e) => ({ ...e, follows: 'fins' as const })),
    };
    const fitted = setFins(following, OPENS_WITH[name]!);
    expect(readFins(fitted), name).toEqual({ id: OPENS_WITH[name], usual: true });
    const drawn = draftCurves(fitted);
    if (!drawn.ok) throw new Error(drawn.message);
    expect(standFins(drawn.value).warnings, name).toEqual([]);
    const front = fitted.fins!.fins[0]!;
    expect(tailEdge(fitted)!.places[2] * board.length, name).toBeCloseTo(
      front.at * board.length + front.base,
      8,
    );
  }
});
