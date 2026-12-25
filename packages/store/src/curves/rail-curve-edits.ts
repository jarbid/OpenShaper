// SPDX-License-Identifier: GPL-3.0-or-later
/** Edits of one of the rail's numbers along the board, point by point, as pure functions like those of `edits.ts`. */
import type { CurvePoint, CurvePoints, CurvesBoard } from '@openshaper/board2/core';
import { hold, placeFor, withOneMore, withPoint, type CurveReader } from './edits';
import { RAIL_RANGE, type RailNumber } from './section-edits';

/** A move along the board shorter than this, cm, is none: points of two numbers at one place stay at one. */
const SAME_PLACE = 1e-6;

const withCurve = (board: CurvesBoard, name: RailNumber, points: CurvePoints): CurvesBoard =>
  points === board.rail[name] ? board : { ...board, rail: { ...board.rail, [name]: points } };

/** The board with point `i` of one rail number at `[at, value]`, held between its neighbours and to what it may be. */
export function moveRailPoint(
  board: CurvesBoard,
  name: RailNumber,
  i: number,
  [at, value]: CurvePoint,
): CurvesBoard {
  const points = board.rail[name];
  const was = points[i];
  if (!was || !Number.isFinite(at) || !Number.isFinite(value)) return board;
  const held = placeFor(points, i, at, board.length);
  const to = Math.abs(held - was[0]) * board.length < SAME_PLACE ? was[0] : held;
  const { min, max } = RAIL_RANGE[name];
  // a point that is past the range already may stay where it is
  const next = hold(value, { min: Math.min(was[1], min), max: Math.max(was[1], max) });
  if (to === was[0] && next === was[1]) return board;
  return withCurve(board, name, withPoint(points, i, [to, next]));
}

/** The board with one more point of a rail number at `at`, on its curve, which stays as it is. */
export function addRailPoint(
  board: CurvesBoard,
  name: RailNumber,
  at: number,
  { read }: Pick<CurveReader, 'read'>,
): CurvesBoard {
  if (!(at > 0 && at < 1)) return board;
  return withCurve(board, name, withOneMore(board.rail[name], at, board.length, read));
}

/** The board without point `i` of a rail number. The two ends stay. */
export function removeRailPoint(board: CurvesBoard, name: RailNumber, i: number): CurvesBoard {
  const points = board.rail[name];
  if (!(i > 0 && i < points.length - 1)) return board;
  return withCurve(
    board,
    name,
    points.filter((_, k) => k !== i),
  );
}
