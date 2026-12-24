// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual nose and tail widths as small pictures: that end of the starting shortboard from above, pointing up. */
import {
  END_WIDTH,
  FROM_END,
  setEndWidth,
  WIDTH_CHOICES,
  type BoardEnd,
  type WidthPresetId,
} from '@openshaper/store/curves';
import type { Picture } from '../components/picture';
import { outlineOf, READER, STARTERS } from './engine';

/** The middle of the box, its top, how much of the board is in it, and how large, px and cm. */
const [MIDDLE, TOP, SHOWN] = [20, 2, 62];
const SCALE = 26 / SHOWN;
/** The line is drawn through places this far apart, cm. */
const EVERY = 4;

const from = (end: BoardEnd, id: WidthPresetId): Picture => {
  const { board } = STARTERS[0]!;
  const next = setEndWidth(board, end, END_WIDTH[id], READER);
  const read = outlineOf(next);
  const near = (x: number): number => (end === 'nose' ? board.length - x : x);
  const half = read
    .line(EVERY)
    .map(({ x, y }) => ({ x: near(x), y }))
    .filter(({ x }) => x <= SHOWN)
    .sort((a, b) => (end === 'nose' ? 1 : -1) * (a.x - b.x));
  // walked from the tip to the cut: the engine's line goes from the nose to the tail
  const tipFirst = end === 'nose' ? half : [...half].reverse();
  const at = (x: number, y: number): string =>
    `${(MIDDLE + y * SCALE).toFixed(1)} ${(TOP + x * SCALE).toFixed(1)}`;
  const right = tipFirst.map(({ x, y }) => at(x, y));
  const left = tipFirst.map(({ x, y }) => at(x, -y)).reverse();
  const foot = read.outAt(end === 'nose' ? 1 - FROM_END / board.length : FROM_END / board.length);
  return {
    line: `M${[...left, ...right].join('L')}`,
    faint: `M${at(FROM_END, -foot)}L${at(FROM_END, foot)}`,
  };
};

const of = (end: BoardEnd): Readonly<Record<WidthPresetId, Picture>> =>
  Object.fromEntries(WIDTH_CHOICES[end].map(({ id }) => [id, from(end, id)])) as Record<
    WidthPresetId,
    Picture
  >;

export const WIDTH_PICTURES: Readonly<Record<BoardEnd, Readonly<Record<WidthPresetId, Picture>>>> =
  { nose: of('nose'), tail: of('tail') };
