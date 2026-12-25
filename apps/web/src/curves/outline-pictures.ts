// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual nose and tail widths and tails as small pictures: that end of a starting board from above, pointing up. */
import {
  END_WIDTH,
  FROM_END,
  setEndWidth,
  setTail,
  setWings,
  usualWings,
  TAIL_CHOICES,
  WING_CHOICES,
  WIDTH_CHOICES,
  type BoardEnd,
  type TailPresetId,
  type WingPresetId,
  type WidthPresetId,
} from '@openshaper/store/curves';
import type { CurvesBoard } from '@openshaper/board2/core';
import type { Picture } from '../components/picture';
import { outlineOf, READER, STARTERS } from './engine';

/** The middle of the box, its top and its height, px. */
const [MIDDLE, TOP, HIGH] = [20, 2, 26];
/** How much of the board a width is shown with, and a tail, cm: a cut is small beside a board. */
const [WIDTH_SHOWN, TAIL_SHOWN, WING_SHOWN] = [62, 40, 48];
/** The line is drawn through about so many places. */
const PLACES = 16;

/** `shown` cm of one end of a board; `foot` marks the width a foot from it. */
const endOf = (board: CurvesBoard, end: BoardEnd, shown: number, foot: boolean): Picture => {
  const scale = HIGH / shown;
  const read = outlineOf(board);
  const near = (x: number): number => (end === 'nose' ? board.length - x : x);
  const line = read.line(shown / PLACES).map(({ x, y }) => ({ x: near(x), y }));
  // from the stringer out: the engine's line goes from the nose to the tail
  if (end === 'tail') line.reverse();
  const tipFirst = line.slice(
    0,
    line.findIndex(({ x }) => x > shown),
  );
  const at = (x: number, y: number): string =>
    `${(MIDDLE + y * scale).toFixed(1)} ${(TOP + x * scale).toFixed(1)}`;
  const right = tipFirst.map(({ x, y }) => at(x, y));
  const left = tipFirst.map(({ x, y }) => at(x, -y)).reverse();
  const out = read.outAt(end === 'nose' ? 1 - FROM_END / board.length : FROM_END / board.length);
  return {
    line: `M${[...left, ...right].join('L')}`,
    ...(foot && { faint: `M${at(FROM_END, -out)}L${at(FROM_END, out)}` }),
  };
};

const of = (end: BoardEnd): Readonly<Record<WidthPresetId, Picture>> =>
  Object.fromEntries(
    WIDTH_CHOICES[end].map(({ id }) => [
      id,
      endOf(setEndWidth(STARTERS[0]!.board, end, END_WIDTH[id], READER), end, WIDTH_SHOWN, true),
    ]),
  ) as Record<WidthPresetId, Picture>;

export const WIDTH_PICTURES: Readonly<Record<BoardEnd, Readonly<Record<WidthPresetId, Picture>>>> =
  { nose: of('nose'), tail: of('tail') };

/** Each on a board it is usual on: a fish's tips are wide, and a pin is a narrow tail. */
const under = (id: TailPresetId): CurvesBoard => {
  if (id === 'fish') return STARTERS.find((s) => s.name === 'Fish')!.board;
  const { board } = STARTERS[0]!;
  return id === 'pin' || id === 'rounded-pin'
    ? setEndWidth(board, 'tail', END_WIDTH.narrow, READER)
    : board;
};

/** A cut drawn by hand looks like none of the usual ones: a flat-bottomed one stands for it. */
const drawnByHand = (): CurvesBoard => {
  const cut = setTail(under('square'), 'own', READER);
  const { points } = cut.outline;
  const flat = points.map((p, i) => (i === 1 ? { ...p, at: points[0]!.at, out: p.out * 1.3 } : p));
  return { ...cut, outline: { ...cut.outline, points: flat } };
};

export const TAIL_PICTURES = Object.fromEntries(
  TAIL_CHOICES.map(({ id }) => [
    id,
    endOf(id === 'own' ? drawnByHand() : setTail(under(id), id, READER), 'tail', TAIL_SHOWN, false),
  ]),
) as Record<TailPresetId, Picture>;

/** Cut far deeper than they are, cm: at this size a real wing would not be seen. */
const DRAWN = 3;
const winged = (id: WingPresetId): CurvesBoard => {
  const { board } = STARTERS[0]!;
  const wings = usualWings(board, id, READER).map((w) => ({ ...w, depth: DRAWN }));
  return setWings(board, wings, READER)!;
};

export const WING_PICTURES = Object.fromEntries(
  WING_CHOICES.map(({ id }) => [id, endOf(winged(id), 'tail', WING_SHOWN, false)]),
) as Record<WingPresetId, Picture>;
