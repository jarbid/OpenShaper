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
  type RailNumber,
  type SectionCurve,
} from '@openshaper/store/curves';
import type { LengthUnit } from '../lengths';
import { halfOf } from './half';
import { outlineOf, READER } from './engine';
import { nudgeStep, shareStep } from './panel-parts';
import { isWidth, stretchOf } from './rail-curve-view';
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

/** A point of one of the rail's numbers from tail to nose. */
export interface RailPoint {
  readonly curve: 'railNumber';
  readonly name: RailNumber;
  readonly i: number;
}

/** A point of a curve, the first at the tail, or of a cut, or a fin, or of a notch's slope. */
export type BoardPoint =
  | SidePoint
  | RailPoint
  | CutPoint
  | FinPoint
  | NotchPoint
  | { readonly curve: 'outline'; readonly i: number };

/** The stored width of the slope into a notch, cm. */
export const slopeWidth = ({ notch }: CurvesBoard, end: NotchEnd): number =>
  notch?.reach[end === 'tips' ? 0 : 1] ?? 0;

/** How far out the fin's side of the board is at x, cm. */
const railOut = (board: CurvesBoard, x: number, side: 1 | -1): number =>
  // a hand may pull past an end, where there is no rail to measure from
  outlineOf(board, side > 0 ? 'left' : 'right').outAt(Math.min(1, Math.max(0, x / board.length)));

/** The point where it is one of the side view's, else null. */
export const onSide = (point: BoardPoint | null): SidePoint | null =>
  point?.curve === 'rocker' || point?.curve === 'deck' ? point : null;

/** A point is known by its number, so it is the same one only while its curve, or its part on a cut, has as many. */
export function countOf(board: CurvesBoard, point: BoardPoint): number {
  if (point.curve === 'cut')
    return point.of.part === 'rail'
      ? 1
      : board[point.of.part === 'deck' ? 'deckLines' : 'bottomLines'].length;
  if (point.curve === 'notch') return board.notch ? 1 : 0;
  if (point.curve === 'railNumber') return board.rail[point.name].length;
  if (point.curve === 'fin') return finsOf(board).length;
  return point.curve === 'outline' ? board.outline.points.length : board[point.curve].length;
}

/** Whether two are the same point; of a cut, wherever the board is cut. */
export function samePoint(a: BoardPoint | null, b: BoardPoint | null): boolean {
  if (!a || !b || a.curve !== b.curve) return a === b;
  if (a.curve === 'notch') return b.curve === 'notch' && a.end === b.end;
  if (a.curve === 'railNumber' && b.curve === 'railNumber') return a.name === b.name && a.i === b.i;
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
    return { x, y: where === 'centre' ? 0 : point.side * (railOut(board, x, point.side) - inset) };
  }
  if (point.curve === 'railNumber') {
    const [at, value] = board.rail[point.name][point.i]!;
    return { x: at * board.length, y: value * stretchOf(board.length, point.name) };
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
  } else if (point.curve === 'railNumber') {
    const up = stretchOf(s.board.length, point.name);
    s.moveRailPoint(point.name, point.i, [x / s.board.length, y / up]);
  } else if (point.curve === 'fin')
    s.moveFin(point.i, x, railOut(s.board, x, point.side) - point.side * y);
  else if (point.curve === 'rocker') s.moveRocker(point.i, [x / s.board.length, y]);
  else if (point.curve === 'deck') s.moveDeck(point.i, y);
  else s.moveOutline(point.i, [x / s.board.length, y]);
}

/**
 * One arrow key's move: along the board by a length, and up by one too, but for a rail number, whose drawing is
 * stretched: it steps by its own value.
 */
export function nudgePoint(
  s: CurvesState,
  point: BoardPoint,
  [along, up]: readonly [number, number],
  units: LengthUnit,
  big: boolean,
): void {
  const by = nudgeStep(units, big);
  const half = halfOf(s.board, s.side);
  if (point.curve !== 'railNumber') {
    const { x, y } = placeOf(half, point);
    // the right side is drawn mirrored: under the stringer from above, right of it in a cut
    const right = s.side === 'right';
    const [wayX, wayY] = [
      right && point.curve === 'cut' ? -1 : 1,
      right && point.curve !== 'cut' ? -1 : 1,
    ];
    movePoint(s, point, x + wayX * along * by, y + wayY * up * by);
    return;
  }
  const [at, value] = half.rail[point.name][point.i]!;
  const step = isWidth(point.name) ? by : shareStep(1, big);
  s.moveRailPoint(point.name, point.i, [at + (along * by) / s.board.length, value + up * step]);
}

export function canRemove(board: CurvesBoard, point: BoardPoint): boolean {
  if (point.curve === 'cut' || point.curve === 'fin' || point.curve === 'notch') return false;
  if (point.curve === 'railNumber')
    return point.i > 0 && point.i < board.rail[point.name].length - 1;
  return point.curve === 'outline' ? canRemoveOutlinePoint(board, point.i) : isInner(board, point);
}

export function removePoint(s: CurvesState, point: BoardPoint): void {
  if (point.curve === 'cut' || point.curve === 'fin' || point.curve === 'notch') return;
  if (point.curve === 'railNumber') s.removeRailPoint(point.name, point.i);
  else if (point.curve === 'outline') s.removeOutlinePoint(point.i);
  else s.removePoint(rockerIndex(s.board, point)!);
}
