// SPDX-License-Identifier: GPL-3.0-or-later
/** Edits of the outline of the board of curves, as pure functions like those of `edits.ts`. */
import type {
  CurvePoint,
  CurvesBoard,
  OutlineCurve,
  OutlinePart,
  OutlinePoint,
} from '@openshaper/board2/core';
import type { OutlineSpot } from '@openshaper/board2/core/outline-reader';
import {
  END_WIDTH,
  END_WIDTH_RANGE,
  FROM_END,
  LENGTH_RANGE,
  SAME_WIDTH,
  WIDTH_CHOICES,
  WIDTH_RANGE,
  type WidthPresetId,
} from './outline-numbers';
import type { BoardEnd } from '../rocker-numbers';
import { APART, hold, type CurveReader } from './edits';
import { findValue, FOUND } from './find';
import { evenRail } from './rail-bends';
import { keepCut } from './tail-edits';
import { readWings, setWing } from './wing-edits';

const withPoints = (board: CurvesBoard, points: readonly OutlinePoint[]): CurvesBoard => ({
  ...board,
  outline: { ...board.outline, points },
});

/** What the piece between points `k` and `k + 1` is. */
const partAfter = ({ points, parts }: OutlineCurve, k: number): OutlinePart =>
  parts[points.slice(1, k + 1).filter((p) => p.corner !== undefined).length]!;

/**
 * Where point `i` may go, as [least, most] shares of the length and cm out. A point stays between its neighbours, a
 * finger's room from each or as near as it is already: along the board on the rail, and in how far out it is on the cut
 * edge of a tail or a nose, which may run either way along the board.
 */
function reachOf(outline: OutlineCurve, i: number, length: number) {
  const { points } = outline;
  const last = points.length - 1;
  const p = points[i]!;
  let [from, to] = [i === last ? 0.5 : 0, i === 0 ? 0.5 : 1];
  let [least, most] = [Math.min(APART, p.out), Infinity];
  for (const k of i === 0 || i === last ? [] : [i - 1, i + 1]) {
    const q = points[k]!;
    if (partAfter(outline, Math.min(i, k)) === 'rail') {
      const room = Math.min(APART / length, Math.abs(q.at - p.at));
      if (k < i) from = Math.max(from, q.at + room);
      else to = Math.min(to, q.at - room);
    } else {
      const room = Math.min(APART, Math.abs(q.out - p.out));
      if (q.out < p.out) least = Math.max(least, q.out + room);
      else most = Math.min(most, q.out - room);
    }
  }
  // the board is as long as it is: a point that alone reaches an end of it stays there
  for (const end of [0, 1])
    if (p.at === end && points.every((q, k) => k === i || q.at !== end)) [from, to] = [end, end];
  // two neighbours that leave no room, or are out of order: it stays where it is
  if (!(from <= to)) [from, to] = [p.at, p.at];
  if (!(least <= most)) [least, most] = [p.out, p.out];
  return { at: { min: from, max: to }, out: { min: least, max: most } };
}

/**
 * The board with point `i` of the outline at `[at, out]`, or as near as it may go. The two ends stay on the stringer: the
 * crotch of a notch slides along it. With `r`, a corner of a wing takes the whole wing along: along the board it is its
 * place, and out it is its depth.
 */
export function moveOutlinePoint(
  board: CurvesBoard,
  i: number,
  [at, out]: CurvePoint,
  r?: CurveReader,
): CurvesBoard {
  const { points } = board.outline;
  const was = points[i];
  if (!was || !Number.isFinite(at) || !Number.isFinite(out)) return board;
  const wings = r ? readWings(board) : [];
  const k = wings.findIndex((w) => i === w.point || i === w.point + 1);
  if (k >= 0) {
    const wing = wings[k]!;
    const deeper = i === wing.point ? was.out - out : out - was.out;
    const to = { at: wing.at + (at - was.at) * board.length, depth: wing.depth + deeper };
    return setWing(board, k, to, r!);
  }
  const reach = reachOf(board.outline, i, board.length);
  const onStringer = i === 0 || i === points.length - 1;
  const to = { ...was, at: hold(at, reach.at), out: onStringer ? 0 : hold(out, reach.out) };
  if (to.at === was.at && to.out === was.out) return board;
  return withPoints(
    board,
    points.map((p, k) => (k === i ? to : p)),
  );
}

/** The greatest width, cm. */
export const boardWidth = ({ outline, length }: CurvesBoard, r: CurveReader): number =>
  2 * r.outline(outline, length).widest[1];

/** A greatest width of two outlines is looked for in so many places, then as many times over between those beside it. */
const LOOKS = 200;
const CLOSER = 3;

/**
 * The board's width, both sides together, where it is greatest, and each side's part of it there. The two widest places
 * need not be across from each other.
 */
export function totalWidth(
  board: CurvesBoard,
  r: CurveReader,
): { readonly width: number; readonly left: number; readonly right: number } {
  const other = board.right?.outline;
  if (!other) {
    const width = boardWidth(board, r);
    return { width, left: width / 2, right: width / 2 };
  }
  const [left, right] = [board.outline, other].map((o) => r.outline(o, board.length));
  const wide = (at: number): number => left!.outAt(at) + right!.outAt(at);
  let [from, to, best] = [0, 1, 0.5];
  for (let pass = 0; pass < CLOSER; pass++) {
    const step = (to - from) / LOOKS;
    for (let i = 0; i <= LOOKS; i++) if (wide(from + i * step) > wide(best)) best = from + i * step;
    [from, to] = [Math.max(0, best - step), Math.min(1, best + step)];
  }
  return { width: wide(best), left: left!.outAt(best), right: right!.outAt(best) };
}

const scaled = (board: CurvesBoard, by: number): CurvesBoard =>
  withPoints(
    board,
    board.outline.points.map((p) => ({ ...p, out: p.out * by })),
  );

/** The board at a greatest width, every other width by the same share. */
export function atWidth(board: CurvesBoard, width: number, r: CurveReader): CurvesBoard {
  // the curve through points twice as far out is not quite twice as wide: its points are spaced by their chords
  const by = findValue((k) => width - boardWidth(scaled(board, k), r), 1, 1 / boardWidth(board, r));
  return by === 1 ? board : scaled(board, by);
}

const within = (v: number, was: number, { min, max }: { min: number; max: number }): number =>
  hold(v, { min: Math.min(was, min), max: Math.max(was, max) });

/** The board `width` cm at its widest, held to the dial's range. */
export function setWidth(board: CurvesBoard, width: number, r: CurveReader): CurvesBoard {
  const was = boardWidth(board, r);
  if (!Number.isFinite(width) || !(was > 0)) return board;
  return keepCut(board, atWidth(board, within(width, was, WIDTH_RANGE), r));
}

/**
 * The board `length` cm long, held to the dial's range: as thick and as high at its ends as it was, and as wide at its
 * widest and a foot from each end. A foot is another share of another length, so stretching alone would change the ends.
 */
export function setLength(board: CurvesBoard, length: number, r: CurveReader): CurvesBoard {
  if (!Number.isFinite(length)) return board;
  const to = within(length, board.length, LENGTH_RANGE);
  if (to === board.length) return board;
  let next = atWidth({ ...board, length: to }, boardWidth(board, r), r);
  // the second end moves the widest place a little, and with it the first: once more puts that right
  for (const end of ['nose', 'tail', 'nose', 'tail'] as const)
    next = withEnd(next, end, endWidth(board, end, r), r);
  return keepCut(board, next);
}

/** The width a foot from an end, as a share of the greatest. */
export function endWidth({ outline, length }: CurvesBoard, end: BoardEnd, r: CurveReader): number {
  const read = r.outline(outline, length);
  const from = FROM_END / length;
  return read.outAt(end === 'nose' ? 1 - from : from) / read.widest[1];
}

/**
 * The board with its width a foot from an end at `share` of the greatest. Every width on that half of the board grows by
 * a power of one number: none in the middle, all of it at the end, and between them by the square of the way there. So the
 * change begins in the middle with no step and no turn, the points stay where they are along the board, the greatest width
 * and the other end's share stay as they were, and one choice after another is the same as the last alone.
 */
export function setEndWidth(
  board: CurvesBoard,
  end: BoardEnd,
  share: number,
  r: CurveReader,
): CurvesBoard {
  let next = withEnd(board, end, share, r);
  if (next === board) return board;
  // the line between the points gives a little at the other end too: that one is as wide as it was
  const other = end === 'nose' ? 'tail' : 'nose';
  const was = endWidth(board, other, r);
  const now = endWidth(next, end, r);
  for (let i = 0; i < 2; i++) next = withEnd(withEnd(next, other, was, r), end, now, r);
  return keepCut(board, next);
}

/** The most an end grows or shrinks by, as a power: twenty times. */
const MOST_GROWN = 3;

/** One end that wide, and nothing said of the other; the board itself where it cannot be. */
function withEnd(board: CurvesBoard, end: BoardEnd, share: number, r: CurveReader): CurvesBoard {
  const was = endWidth(board, end, r);
  if (!Number.isFinite(share) || !(was > 0)) return board;
  const to = within(share, was, END_WIDTH_RANGE);
  if (Math.abs(to - was) <= FOUND) return board;
  const way = (at: number): number => Math.max(0, end === 'nose' ? 2 * at - 1 : 1 - 2 * at);
  const width = boardWidth(board, r);
  const grown = (power: number): CurvesBoard => {
    const points = board.outline.points.map((p) => ({
      ...p,
      out: p.out * Math.exp(power * way(p.at) ** 2),
    }));
    return atWidth(withPoints(board, points), width, r);
  };
  const near = way(end === 'nose' ? 1 - FROM_END / board.length : FROM_END / board.length);
  const off = (power: number): number => to - endWidth(grown(power), end, r);
  const next = grown(findValue(off, 0, 1 / (was * near * near), MOST_GROWN));
  // an outline that crosses the stringer, say, has no such board: it stays as it is
  return Math.abs(endWidth(next, end, r) - to) < SAME_WIDTH ? next : board;
}

/** The board with one more point on the outline. The board itself where one is that near already. */
export function addOutlinePoint(board: CurvesBoard, { after, at, out }: OutlineSpot): CurvesBoard {
  const { points } = board.outline;
  const near = (p: OutlinePoint): boolean =>
    Math.hypot((p.at - at) * board.length, p.out - out) < APART;
  if (after < 0 || after > points.length - 2 || points.some(near)) return board;
  return withPoints(board, [
    ...points.slice(0, after + 1),
    { at, out },
    ...points.slice(after + 1),
  ]);
}

/** Whether point `i` can go: it is no end, and no corner, which parts two pieces. */
export function canRemoveOutlinePoint({ outline: { points } }: CurvesBoard, i: number): boolean {
  return i > 0 && i < points.length - 1 && points[i]!.corner === undefined;
}

export function removeOutlinePoint(board: CurvesBoard, i: number): CurvesBoard {
  if (!canRemoveOutlinePoint(board, i)) return board;
  return withPoints(
    board,
    board.outline.points.filter((_, k) => k !== i),
  );
}

/** The board with the corner at point `i` rounded to `radius` cm. A point with no corner stays without one. */
export function setCorner(board: CurvesBoard, i: number, radius: number): CurvesBoard {
  const was = board.outline.points[i]?.corner;
  if (was === undefined || !(radius > 0) || radius === was) return board;
  return withPoints(
    board,
    board.outline.points.map((p, k) => (k === i ? { ...p, corner: radius } : p)),
  );
}

/** Where one more point goes: halfway to the next one from point `i`, or in the widest gap of the rail. */
export function placeForOutlinePoint(
  { outline, length }: CurvesBoard,
  i: number | null,
  r: CurveReader,
): OutlineSpot {
  const { points } = outline;
  const gap = (k: number): number =>
    Math.hypot((points[k + 1]!.at - points[k]!.at) * length, points[k + 1]!.out - points[k]!.out);
  const k =
    i === null
      ? points.slice(1).reduce((best, _, n) => (gap(n) > gap(best) ? n : best), 0)
      : Math.min(i, points.length - 2);
  return r.outline(outline, length).between(k, 0.5);
}

/** The usual widths of an end that would put a hollow or a lump in this outline: no board of its kind has them. */
export function spoiltWidths(
  board: CurvesBoard,
  end: BoardEnd,
  r: CurveReader,
): readonly WidthPresetId[] {
  // an outline that is uneven already, as one half beside another's cut can be, is not made so by a choice
  const even = evenRail(board, r);
  return WIDTH_CHOICES[end]
    .map(({ id }) => id)
    .filter((id) => {
      const next = setEndWidth(board, end, END_WIDTH[id], r);
      if (Math.abs(endWidth(next, end, r) - END_WIDTH[id]) > SAME_WIDTH) return true;
      return even && !evenRail(next, r);
    });
}
