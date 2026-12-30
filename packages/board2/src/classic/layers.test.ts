// SPDX-License-Identifier: GPL-3.0-or-later
import { crossSection, knot, splineFromKnots, valueAt, vec2 } from '@openshaper/kernel';
import type { Spline } from '@openshaper/kernel';
import { expect, it } from 'vitest';
import { GOLDENS } from '../test-support/classic-samples';
import { namesOf, tailCutIn } from './layers';
import type { Layer } from './layers';

const board = GOLDENS[0]!.load();

/** Straight from point to point. */
const straight = (...points: readonly (readonly [number, number])[]): Spline =>
  splineFromKnots(points.map(([x, y]) => vec2(x, y)).map((p) => knot(p, p, p, false, false)));

/** On the stringer from one place to another, `up` over the curve it lies on. */
const on = (face: Layer['face'], from: number, to: number, up: number): Layer => ({
  face,
  sides: 'both',
  outer: straight([from, 5], [to, 0]),
  middle: straight(
    ...[0, 1, 2, 3, 4, 5].map((i) => {
      const x = from + (i / 5) * (to - from);
      return [x, valueAt(board[face], x) + up] as const;
    }),
  ),
  slices: [],
});

it('says of a layer what it is to a shaper, and counts those of a kind', () => {
  const pair: Layer = {
    face: 'bottom',
    sides: 'both',
    outer: straight([10, 8], [60, 9]),
    inner: straight([10, 4], [60, 5]),
    slices: [],
  };
  const names = namesOf(board, [
    on('deck', 0, 9, -9),
    on('bottom', 10, 60, 0.6),
    pair,
    on('bottom', 90, 120, 0.3),
    pair,
    { ...pair, face: 'deck', sides: 'left' },
    on('deck', 60, 90, 0.4),
    { face: 'deck', sides: 'both', slices: [] },
    on('bottom', 40, 60, 9),
  ]);
  expect(names).toEqual([
    'a cut through the tail',
    '2 hollows in the bottom',
    '4 channels in the bottom',
    'a channel in the deck',
    'a raised part on the deck',
    'a 3D layer on the deck',
    'a cut through the board',
  ]);
});

it('finds the cut through the tail, from the stringer out, if its wall is upright', () => {
  /** Under the board from the stringer out to `foot`, and from there up to 5 cm out over it. */
  const cut = (foot: number): Layer => ({
    ...on('deck', 0, 9, -9),
    slices: [crossSection(4, straight([0, -1], [foot, -1], [5, 9]))],
  });
  const hollow = on('bottom', 10, 60, 0.6);
  const upright = cut(4.95);
  const found = tailCutIn(board, [hollow, upright])!;
  expect(found.layer).toBe(upright);
  const edge = found.edge.flat();
  expect([edge[0], edge.at(-1)]).toEqual([[9, 0], [0, 5]]); // prettier-ignore
  expect(tailCutIn(board, [hollow, cut(3)])).toBeNull();
  expect(tailCutIn(board, [{ ...upright, sides: 'left' }])).toBeNull();
});
