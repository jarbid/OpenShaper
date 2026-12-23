// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the new screen's page has of the engine itself: how a stored curve runs between its points, so that a line on
 * the drawing is the engine's own and not a second one like it, and the boards to start from. The surface is made in
 * the worker (`../workers/nurbs-curves.ts`). This and what imports it are loaded only with the new screen.
 */
import { alongBoard, rangeOf, readerOf } from '@openshaper/board2/core/curve';
import type { CurvePoints } from '@openshaper/board2/core';
import type { ReadCurve } from '@openshaper/store/curves';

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

/** The lowest height of a stored curve, wherever along the board it is. */
export const lowestOf = (points: CurvePoints, length: number): number =>
  rangeOf(alongBoard(points, length)).least[1];
