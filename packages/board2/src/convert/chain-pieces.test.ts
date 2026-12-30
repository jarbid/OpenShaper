// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest';
import type { ChainKnot } from '../types';
import { onceEach, piecesOf, toStringer } from './chain-pieces';
import type { XY } from './old-board';

/** A knot with its handles on it. */
const sharp = (...p: XY): ChainKnot => ({ p, in: p, out: p, smooth: false });

it('takes a point that is written twice for one, and still finds its corner', () => {
  const outline = { knots: [[0, 0], [0, 0], [0, 9], [0, 9], [180, 0]].map(([x, y]) => sharp(x!, y!)) }; // prettier-ignore
  const once = onceEach(outline);
  expect(once.knots.map((k) => k.p)).toEqual([[0, 0], [0, 9], [180, 0]]); // prettier-ignore
  expect(piecesOf(once)).toHaveLength(2);
});

it('leaves a piece out that has no room for two points, wherever it is', () => {
  const ends = (...points: XY[]) =>
    piecesOf({ knots: points.map((p) => sharp(...p)) }).map((p) => [p[0], p.at(-1)]);
  expect(ends([0, 0], [0, 9], [0.05, 9.05], [180, 0])).toEqual([[[0, 0], [0.05, 9.05]], [[0.05, 9.05], [180, 0]]]); // prettier-ignore
  expect(ends([0, 0], [0, 0.06], [90, 25], [180, 0.06], [180, 0])).toEqual([[[0, 0], [90, 25]], [[90, 25], [180, 0]]]); // prettier-ignore
});

it('ends an outline that turns out again at its very end where it was nearest to the stringer', () => {
  const [side, across] = toStringer([[100, 25], [179.4, 1.5], [179.8, 0.9], [180, 0.95]]); // prettier-ignore
  expect(side).toHaveLength(3);
  expect(side![1]![0]).toBeCloseTo(179.52);
  expect([side![0], side![2]]).toEqual([[100, 25], [180, 0.9]]); // prettier-ignore
  expect(across).toEqual([[180, 0.9], [180, 0]]); // prettier-ignore
});

it('runs an outline that ends beside the stringer on to it', () => {
  const ends = (...end: XY[]) => toStringer([[100, 25], ...end]).map((p) => p.slice(1));
  // cut across where that turns a corner, and straight on where it hardly turns
  expect(ends([179, 1.5], [180, 0.5])).toEqual([[[179, 1.5], [180, 0.5]], [[180, 0]]]); // prettier-ignore
  expect(ends([179.95, 1.5], [180, 0.5])).toEqual([[[179.95, 1.5], [180, 0.5], [180, 0]]]); // prettier-ignore
  // too narrow to be cut: its last centimetre comes in, and all before that stays
  const [[a, b, c]] = ends([178, 2.02], [179.5, 0.52], [180, 0.02]) as [XY[]];
  expect([a, c]).toEqual([[178, 2.02], [180, 0]]); // prettier-ignore
  expect(b![1]).toBeCloseTo(0.51);
});
