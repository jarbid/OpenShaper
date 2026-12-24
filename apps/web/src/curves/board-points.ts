// SPDX-License-Identifier: GPL-3.0-or-later
/** The points a drawing gives to take hold of: of the side view's two curves and of the outline, in one set of terms. */
import type { CurvesBoard } from '@openshaper/board2/core';
import { canRemoveOutlinePoint, type CurvesState } from '@openshaper/store/curves';
import { isInner, rockerIndex, type SidePoint } from './side-view';

/** A point of a curve, the first at the tail. */
export type BoardPoint = SidePoint | { readonly curve: 'outline'; readonly i: number };

/** The points of the curve a point is on. */
const curveOf = (board: CurvesBoard, { curve }: BoardPoint) =>
  curve === 'outline' ? board.outline.points : board[curve];

/** A point is known by its number, so it is the same one only while its curve has as many. */
export const countOf = (board: CurvesBoard, point: BoardPoint): number =>
  curveOf(board, point).length;

/** Where it is on its drawing, cm: along the board, and up or out. */
export function placeOf(
  board: CurvesBoard,
  point: BoardPoint,
): { readonly x: number; readonly y: number } {
  if (point.curve === 'outline') {
    const { at, out } = board.outline.points[point.i]!;
    return { x: at * board.length, y: out };
  }
  const [at, y] = board[point.curve][point.i]!;
  return { x: at * board.length, y };
}

export function movePoint(s: CurvesState, { curve, i }: BoardPoint, x: number, y: number): void {
  if (curve === 'rocker') s.moveRocker(i, [x / s.board.length, y]);
  else if (curve === 'deck') s.moveDeck(i, y);
  else s.moveOutline(i, [x / s.board.length, y]);
}

export const canRemove = (board: CurvesBoard, point: BoardPoint): boolean =>
  point.curve === 'outline' ? canRemoveOutlinePoint(board, point.i) : isInner(board, point);

export function removePoint(s: CurvesState, point: BoardPoint): void {
  if (point.curve === 'outline') s.removeOutlinePoint(point.i);
  else s.removePoint(rockerIndex(s.board, point)!);
}
