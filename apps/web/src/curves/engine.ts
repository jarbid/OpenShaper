// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the new screen's page has of the engine itself: how a stored curve runs between its points, so that a line on
 * the drawing is the engine's own and not a second one like it, and the boards to start from. The surface is made in
 * the worker (`../workers/nurbs-curves.ts`). This and what imports it are loaded only with the new screen.
 */
import { alongBoard, rangeOf, readerOf } from '@openshaper/board2/core/curve';
import { contoursOf, liftOf } from '@openshaper/board2/core/heights';
import { sideOf } from '@openshaper/board2/core/sides';
import { readOutline, type OutlineReader } from '@openshaper/board2/core/outline-reader';
import type { CurvePoints, CurvesBoard, OutlineCurve, Side } from '@openshaper/board2/core';
import type { CurveReader, ReadCurve } from '@openshaper/store/curves';

export {
  BOARD_FILE_LIMITS,
  OLDER_EDITOR,
  readBoardFile,
  TOO_BIG,
  writeBoardFile,
} from '@openshaper/board2/core/board-file';
export { planFins } from '@openshaper/board2/core/fin-plan';
export { STARTERS } from '@openshaper/board2/starters';

/** The value of a stored curve at a place along the board, 0 to 1. */
export const readCurve: ReadCurve = (points, length) => {
  const read = readerOf(alongBoard(points, length));
  const d = new Float64Array(3);
  return (at) => {
    read(at * length, d);
    return d[0]!;
  };
};

/** An outline is read by its drawing, its panel and a pointer over it: once each is enough. */
const outlines = new WeakMap<
  OutlineCurve,
  { readonly length: number; readonly read: OutlineReader }
>();
const outline = (o: OutlineCurve, length: number): OutlineReader => {
  let known = outlines.get(o);
  if (known?.length !== length) outlines.set(o, (known = { length, read: readOutline(o, length) }));
  return known.read;
};
export const outlineOf = (board: CurvesBoard, side: Side = 'left'): OutlineReader =>
  outline((side === 'right' && board.right?.outline) || board.outline, board.length);

/** What a board's contours add to its bottom, cm: `x` cm from the tail, at the share `g` of the line width from the stringer. */
export function readContours(board: CurvesBoard): (x: number, g: number) => number {
  const read = contoursOf(board.contours ?? [], board.length);
  const out = new Float64Array(3);
  return (x, g) => (read(x, g, out), out[0]!);
}

/** What the store's edits ask of the engine. */
export const READER: CurveReader = {
  read: readCurve,
  lowest: (points, length) => {
    const { least } = rangeOf(alongBoard(points, length));
    return [least[0] / length, least[1]];
  },
  lift: liftOf,
  outline,
  sideOf,
};

/** The lowest height of a stored curve, wherever along the board it is. */
export const lowestOf = (points: CurvePoints, length: number): number =>
  READER.lowest(points, length)[1];

/** The slope of a stored curve and its curvature (1/cm, up is plus) at a place along the board, 0 to 1. */
export const bendCurve = (points: CurvePoints, length: number) => {
  const read = readerOf(alongBoard(points, length));
  const d = new Float64Array(3);
  return (at: number): { readonly slope: number; readonly curvature: number } => {
    read(at * length, d);
    const slope = d[1]!;
    return { slope, curvature: d[2]! / Math.hypot(1, slope) ** 3 };
  };
};
