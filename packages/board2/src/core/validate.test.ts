// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { buildCurves } from './build';
import type { CurvesRefusal } from './refuse';
import { plank, shortboard, swallow } from './test-support/boards';
import type { CurvePoints, CurvesBoard, OutlinePoint } from './types';

const L = shortboard.length;
const flat = (value: number): CurvePoints => [
  [0, value],
  [1, value],
];
const outline = (
  points: readonly OutlinePoint[],
  parts = shortboard.outline.parts,
): CurvesBoard => ({
  ...shortboard,
  outline: { points, parts },
});
const P = shortboard.outline.points;
const at = (i: number, o: Partial<OutlinePoint>): CurvesBoard =>
  outline(P.map((p, k) => (k === i ? { ...p, ...o } : p)));
/** Deck lines that fall this far half way along the board and hardly at the ends. */
const drops = (...lines: readonly (readonly [share: number, most: number])[]) =>
  lines.map(([share, most]) => ({
    share,
    points: [
      [0, 0.1],
      [0.5, most],
      [1, 0.1],
    ] as CurvePoints,
  }));
const rail = (o: Partial<CurvesBoard['rail']>): CurvesBoard => ({
  ...shortboard,
  rail: { ...shortboard.rail, ...o },
});

/** What is wrong, the board, what kind of refusal it is, words its message has, and where it points, cm. */
const BROKEN: [string, CurvesBoard, CurvesRefusal, string, number?][] = [
  ['no length', { ...shortboard, length: 0 }, 'points', 'no length'],
  ['a curve of one point', { ...shortboard, deck: [[0, 8]] }, 'points', 'deck needs at least two'],
  [
    'a point that is not a number',
    {
      ...shortboard,
      rocker: [
        [0, 5],
        [0.5, NaN],
        [1, 12],
      ],
    },
    'points',
    'rocker has a point that is not a number',
  ],
  [
    'a curve that stops short of the nose',
    {
      ...shortboard,
      rocker: [
        [0, 5],
        [0.9, 8],
      ],
    },
    'points',
    'rocker must run from the tail to the nose',
  ],
  [
    'points out of order',
    {
      ...shortboard,
      deck: [
        [0, 8],
        [0.6, 6],
        [0.4, 6],
        [1, 14],
      ],
    },
    'points',
    'out of order 75.2 cm from the tail',
    0.4 * L,
  ],
  [
    'two points on top of each other',
    {
      ...shortboard,
      deck: [
        [0, 8],
        [0.5, 6],
        [0.5002, 6],
        [1, 14],
      ],
    },
    'points',
    'too close together',
    0.5002 * L,
  ],
  ['no lines beside the centre', { ...shortboard, deckLines: [] }, 'points', 'at least one line'],
  [
    'two lines at one place',
    { ...shortboard, bottomLines: [0.5, 0.5].map((share) => ({ share, points: flat(0) })) },
    'points',
    'Line 2 of the bottom',
  ],
  ['an outline off the stringer', at(0, { out: 1 }), 'outline', 'start and end on the stringer'],
  ['an outline that stops short', at(P.length - 1, { at: 0.98 }), 'outline', 'reach from the tail'],
  ['a corner with no radius', at(1, { corner: 0 }), 'outline', 'has no radius', 0],
  ['a radius with no room', at(1, { corner: 60 }), 'outline', 'no room for a radius of 60.0', 0],
  ['a piece without a name', outline(P, ['tail']), 'outline', '2 smooth pieces'],
  ['no rail', outline(P, ['tail', 'nose']), 'outline', 'no rail'],
  ['an outline over the stringer', at(5, { out: -4 }), 'outline', 'crosses the stringer'],
  ['a hardness over its range', rail({ hardness: flat(1.2) }), 'rail', 'hardness runs over 0.95'],
  [
    'a tuck that dips between its points',
    rail({
      tuck: [
        [0, 0.2],
        [0.1, 0.05],
        [0.2, 0.2],
        [0.5, 2],
        [1, 1.4],
      ],
    }),
    'rail',
    'tuck runs under 0.05',
  ],
  [
    'a deck under the bottom on the stringer',
    {
      ...shortboard,
      deck: [
        [0, 7.8],
        [0.45, -0.5],
        [1, 13.6],
      ],
    },
    'heights',
    'meets the bottom on the stringer',
  ],
  [
    'a deck that falls through the bottom at the rail',
    { ...shortboard, deckLines: drops([0.5, 0.6], [0.75, 3], [0.9, 7]) },
    'heights',
    'meet at the rail',
  ],
  [
    'a deck that falls through it beside the stringer',
    { ...shortboard, deckLines: drops([0.5, 6.5], [0.75, 2], [0.9, 1.5]) },
    'heights',
    'cm out from the stringer',
  ],
  ['a corner too sharp for its rail', at(1, { corner: 0.1 }), 'folded', 'deck folds over itself'],
  ['a nose too sharp for its rail', at(7, { corner: 0.1 }), 'folded', 'to a point at the nose'],
];

describe('a board that breaks a rule is refused, with the reason and the place', () => {
  it.each(BROKEN)('%s', (_, board, code, words, x) => {
    const r = buildCurves(board);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe(code);
    expect(r.message).toContain(words);
    if (x !== undefined) expect(r.at).toBeCloseTo(x, 6);
  });
});

it('good boards pass', () => {
  for (const board of [shortboard, swallow, plank()]) expect(buildCurves(board).ok).toBe(true);
});
