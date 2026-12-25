// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The points a drawing gives to take hold of: of the side view's two curves, of the outline, and of the board cut across, in
 * one set of terms.
 */
import type { CurvesBoard, NotchHold } from '@openshaper/board2/core';
import {
  canRemoveOutlinePoint,
  finsOf,
  sectionValue,
  type CurvesState,
  type NotchEnd,
  type SectionCurve,
} from '@openshaper/store/curves';
import { outlineOf, READER } from './engine';
import { isInner, rockerIndex, type SidePoint } from './side-view';

/** A point of a cut. It moves one way there, in proportion to what its curve says at the cut. */
export interface CutPoint {
  readonly curve: 'cut';
  readonly of: SectionCurve;
  /** Where the board is cut, 0 to 1. */
  readonly at: number;
  /** The way it moves: out from the stringer, or up. */
  readonly way: 'out' | 'up';
  /** Where it is on that way at a value of 0, cm, and how far a value of 1 takes it. */
  readonly from: number;
  readonly per: number;
  /** Where it is on the other way. */
  readonly beside: number;
}

/** A fin, held at the back of its base; `side` is -1 where the right one of a pair is held. */
export interface FinPoint {
  readonly curve: 'fin';
  readonly i: number;
  readonly side: 1 | -1;
}

/** A handle of the line where the slope into a notch starts. It moves square to the cut. */
export interface NotchPoint extends NotchHold {
  readonly curve: 'notch';
  readonly end: NotchEnd;
}

/** A point of a curve, the first at the tail, or of a cut, or a fin, or of a notch's slope. */
export type BoardPoint =
  | SidePoint
  | CutPoint
  | FinPoint
  | NotchPoint
  | { readonly curve: 'outline'; readonly i: number };

/** The stored width of the slope into a notch, cm. */
export const slopeWidth = ({ notch }: CurvesBoard, end: NotchEnd): number =>
  notch?.reach[end === 'tips' ? 0 : 1] ?? 0;

/** How far out the fin's side of the board is at x, cm. */
const railOut = (board: CurvesBoard, x: number): number =>
  // a hand may pull past an end, where there is no rail to measure from
  outlineOf(board).outAt(Math.min(1, Math.max(0, x / board.length)));

/** The point where it is one of the side view's, else null. */
export const onSide = (point: BoardPoint | null): SidePoint | null =>
  point?.curve === 'rocker' || point?.curve === 'deck' ? point : null;

/** A point is known by its number, so it is the same one only while its curve has as many. */
export function countOf(board: CurvesBoard, { curve }: BoardPoint): number {
  if (curve === 'cut') return 1;
  if (curve === 'notch') return board.notch ? 1 : 0;
  if (curve === 'fin') return finsOf(board).length;
  return curve === 'outline' ? board.outline.points.length : board[curve].length;
}

/** Whether two are the same point; of a cut, wherever the board is cut. */
export function samePoint(a: BoardPoint | null, b: BoardPoint | null): boolean {
  if (!a || !b || a.curve !== b.curve) return a === b;
  if (a.curve === 'notch') return b.curve === 'notch' && a.end === b.end;
  if (a.curve !== 'cut' || b.curve !== 'cut') return 'i' in a && 'i' in b && a.i === b.i;
  if (a.of.part === 'rail' || b.of.part === 'rail')
    return a.of.part === 'rail' && b.of.part === 'rail' && a.of.name === b.of.name;
  return a.of.part === b.of.part && a.of.line === b.of.line;
}

/** Where it is on its drawing, cm: along the board, or out from the stringer on a cut, and up or out. */
export function placeOf(
  board: CurvesBoard,
  point: BoardPoint,
): { readonly x: number; readonly y: number } {
  if (point.curve === 'cut') {
    const { of, at, way, from, per, beside } = point;
    const on = from + per * sectionValue(board, of, at, READER);
    return way === 'out' ? { x: on, y: beside } : { x: beside, y: on };
  }
  if (point.curve === 'notch') {
    const { x, y, nx, ny, from, per } = point;
    const width = from + per * slopeWidth(board, point.end);
    return { x: x + width * nx, y: y + width * ny };
  }
  if (point.curve === 'fin') {
    const { where, at, inset } = finsOf(board)[point.i]!;
    const x = at * board.length;
    return { x, y: where === 'centre' ? 0 : point.side * (railOut(board, x) - inset) };
  }
  if (point.curve === 'outline') {
    const { at, out } = board.outline.points[point.i]!;
    return { x: at * board.length, y: out };
  }
  const [at, y] = board[point.curve][point.i]!;
  return { x: at * board.length, y };
}

export function movePoint(s: CurvesState, point: BoardPoint, x: number, y: number): void {
  if (point.curve === 'cut') {
    const { of, at, way, from, per } = point;
    s.setSection(of, at, ((way === 'out' ? x : y) - from) / per);
  } else if (point.curve === 'notch') {
    const { end, nx, ny, from, per } = point;
    s.setNotchWidth(end, ((x - point.x) * nx + (y - point.y) * ny - from) / per);
  } else if (point.curve === 'fin') s.moveFin(point.i, x, railOut(s.board, x) - point.side * y);
  else if (point.curve === 'rocker') s.moveRocker(point.i, [x / s.board.length, y]);
  else if (point.curve === 'deck') s.moveDeck(point.i, y);
  else s.moveOutline(point.i, [x / s.board.length, y]);
}

export function canRemove(board: CurvesBoard, point: BoardPoint): boolean {
  if (point.curve === 'cut' || point.curve === 'fin' || point.curve === 'notch') return false;
  return point.curve === 'outline' ? canRemoveOutlinePoint(board, point.i) : isInner(board, point);
}

export function removePoint(s: CurvesState, point: BoardPoint): void {
  if (point.curve === 'cut' || point.curve === 'fin' || point.curve === 'notch') return;
  if (point.curve === 'outline') s.removeOutlinePoint(point.i);
  else s.removePoint(rockerIndex(s.board, point)!);
}
