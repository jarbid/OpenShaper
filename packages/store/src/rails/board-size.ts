// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's length and width, each set by one dial. The whole board goes with them (`scaleRails`): a longer board has its
 * stations, its rails and its contours at the same share of the length, a wider one its rails in the same proportion. The
 * thickness and the rocker's heights are numbers of their own and stay (`board-dials.ts`).
 *
 * **The usual choices stay the usual ones.** The size is the first thing a shaper settles, and the fins, the tail or the rocker
 * that are usual on one length are not the ones of another board stretched: a fin is as big as it is, and a rocker is so much
 * for each foot. So a feature that is exactly one of its choices (`presets/`) is that choice again on the new size, as on a
 * new board; anything changed by hand goes with the board in proportion.
 */
import type { RailsBoard } from '@openshaper/board2';
import type { BoardDial } from './board-dials';
import { scaleRails } from './edits';
import { chainWidest } from './measure';
import { keepingPresets } from './presets';
import { lengthOf } from './presets/preset';

const FOOT = 30.48;
const INCH = 2.54;

/** The shortest and the longest a dial makes a board, cm: 4 ft to 14 ft. A child's soft board to a race paddle board. */
export const LENGTH_RANGE = { min: 4 * FOOT, max: 14 * FOOT } as const;

/** The narrowest and the widest, cm: 12 in to 36 in. */
export const WIDTH_RANGE = { min: 12 * INCH, max: 36 * INCH } as const;

type Range = { readonly min: number; readonly max: number };

const dialOf = (value: number, range: Range): BoardDial => ({
  value,
  min: Math.min(value, range.min),
  max: Math.max(value, range.max),
});

/** The board's length, tail to nose: the tail is at 0. */
export const boardLength = (doc: RailsBoard): BoardDial => dialOf(lengthOf(doc), LENGTH_RANGE);

/** The board's width at its widest, as the specs give it: twice the plus side's. */
export const boardWidth = (doc: RailsBoard): BoardDial =>
  dialOf(2 * chainWidest(doc.outline.plus).half, WIDTH_RANGE);

/** What `asked` makes of a number of the board, held to its dial's range: 1 when it changes nothing. */
function factor(dial: BoardDial, asked: number): number {
  if (!Number.isFinite(asked) || !(dial.value > 0)) return 1;
  const to = Math.min(dial.max, Math.max(dial.min, asked));
  return to === dial.value ? 1 : to / dial.value;
}

function resized(doc: RailsBoard, fL: number, fW: number): RailsBoard {
  const next = scaleRails(doc, fL, fW, 1);
  return next === doc ? doc : keepingPresets(doc, next);
}

/** `doc` made `length` cm long, held to the dial's range. */
export const setBoardLength = (doc: RailsBoard, length: number): RailsBoard =>
  resized(doc, factor(boardLength(doc), length), 1);

/** `doc` made `width` cm wide at its widest, held to the dial's range. */
export const setBoardWidth = (doc: RailsBoard, width: number): RailsBoard =>
  resized(doc, 1, factor(boardWidth(doc), width));
