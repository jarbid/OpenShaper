// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The two sides of a board (docs/design/core-two-sides.md, 6). The board says what goes for both, and in `right` and on a
 * record's `side` what differs. An edit of one side is today's edit of the plain board that side is (`sideOf`), with its
 * outline, rail and hard edges put back as that side's: so no edit is written twice.
 */
import type { Contour, CurvesBoard, OtherSide, OutlineCurve, Side } from '@openshaper/board2/core';
import type { CurveReader } from './edits';
import { isCut } from './notch-edits';

/** Which side an edit is for. */
export type Sided = Side | 'both';
export type SidedPart = 'outline' | 'rail';

type Change = (board: CurvesBoard) => CurvesBoard;
type Records = readonly { readonly side?: Side }[];

const alike = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const across = (side: Side): Side => (side === 'left' ? 'right' : 'left');

/** The records that are on a side, without the word that says so. */
const on = <T extends { readonly side?: Side }>(side: Side, records: readonly T[]): T[] =>
  records.flatMap((record) => {
    const { side: its = side, ...rest } = record;
    return its === side ? [rest as T] : [];
  });

/** The records of the two sides in one list: what both have once, and the rest with its side. */
function joined<T extends { readonly side?: Side }>(left: readonly T[], right: readonly T[]): T[] {
  const rest = [...right];
  const list = left.map((record): T => {
    const k = rest.findIndex((other) => alike(other, record));
    if (k < 0) return { ...record, side: 'left' };
    rest.splice(k, 1);
    return record;
  });
  return [...list, ...rest.map((record): T => ({ ...record, side: 'right' }))];
}

/** Whether anything of the outline, the rail or the edges is written for one side only. */
const split = ({ right, edges }: CurvesBoard): boolean =>
  Boolean(right) || (edges as Records).some((e) => e.side);

/** The board with these as its two sides. What is the same on both is written once. */
function withSides(board: CurvesBoard, left: CurvesBoard, right: CurvesBoard): CurvesBoard {
  const other: OtherSide = {
    ...(!alike(left.outline, right.outline) && { outline: right.outline }),
    ...(!alike(left.rail, right.rail) && { rail: right.rail }),
  };
  const { right: _, ...rest } = board;
  return {
    ...rest,
    outline: left.outline,
    rail: left.rail,
    edges: joined(left.edges, right.edges),
    ...((other.outline || other.rail) && { right: other }),
  };
}

/**
 * `other` from the same point on the stringer to the same point as `own`: the two have those in common. A side that is not
 * cut begins where the other's cut is deepest, so it is cut off there: its tail's corner comes forward by as much.
 */
function meeting(other: OutlineCurve, own: CurvesBoard, r: CurveReader): OutlineCurve {
  const [first, last] = [own.outline.points[0]!, own.outline.points.at(-1)!];
  let between = other.points.slice(1, -1);
  if (!isCut({ ...own, outline: other })) {
    const by = first.at - other.points[0]!.at;
    const corner = other.parts[0] === 'tail' ? between.find((p) => p.corner !== undefined) : null;
    let start = first.at;
    if (corner && by !== 0) {
      start = corner.at + by;
      const out = by > 0 ? r.outline(other, own.length).outAt(start) : corner.out;
      between = [{ ...corner, at: start, out }, ...between.slice(between.indexOf(corner) + 1)];
      between = between.filter((p, k) => k === 0 || p.at > start);
    } else between = between.filter((p) => p.at > start);
  }
  return { ...other, points: [first, ...between, last] };
}

const endsOf = ({ points }: OutlineCurve): unknown => [points[0], points.at(-1)];

/** `change` made to one side. */
function oneSide(board: CurvesBoard, side: Side, change: Change, r: CurveReader): CurvesBoard {
  const half = r.sideOf(board, side);
  const next = change(half);
  if (next === half) return board;
  let other = r.sideOf(board, across(side));
  if (!alike(endsOf(next.outline), endsOf(half.outline)))
    other = { ...other, outline: meeting(other.outline, { ...next, length: half.length }, r) };
  const mine = { ...half, outline: next.outline, rail: next.rail, edges: next.edges };
  const sided = side === 'left' ? withSides(board, mine, other) : withSides(board, other, mine);
  // the edge of a cut is written once, and a side that is not cut says nothing about it
  if (next.notch === half.notch) return sided;
  if (next.notch) return { ...sided, notch: next.notch };
  const { notch: _, ...without } = sided;
  return isCut(other) ? sided : without;
}

/**
 * `change` made for `side`. For both it is made to the two together as long as they are the same in what it changes, and
 * is null where they are not.
 */
export function onSide(
  board: CurvesBoard,
  side: Sided,
  change: Change,
  r: CurveReader,
): CurvesBoard | null {
  if (side !== 'both') return oneSide(board, side, change, r);
  if (!split(board)) return change(board);
  const half = r.sideOf(board, 'left');
  const next = change(half);
  if (next === half) return board;
  const differs =
    (next.outline !== half.outline && board.right?.outline) ||
    (next.rail !== half.rail && board.right?.rail) ||
    (next.edges !== half.edges && (board.edges as Records).some((e) => e.side));
  if (differs) return null;
  const { outline, rail, edges, notch } = next;
  return {
    ...board,
    ...(outline !== half.outline && { outline }),
    ...(rail !== half.rail && { rail }),
    ...(edges !== half.edges && { edges }),
    ...(notch !== half.notch && { notch }),
  };
}

/**
 * `change` to the whole board, length or width or thickness, which the outline and the rail of each side go through by
 * themselves.
 */
export function bothSides(board: CurvesBoard, change: Change, r: CurveReader): CurvesBoard {
  const whole = change(board);
  if (whole === board || !split(board)) return whole;
  const [left, right] = (['left', 'right'] as const).map((side) => change(r.sideOf(board, side)));
  const notch = left!.notch ?? right!.notch;
  return { ...withSides(whole, left!, right!), ...(notch && { notch }) };
}

/** An outline that begins where the other side's cut was deepest, run out to the tail again. */
function fromTheTail(outline: OutlineCurve): OutlineCurve {
  const start = outline.points[0]!.at;
  // a cut of its own has its tips behind where it begins
  if (start === 0 || outline.points.some((p) => p.at < start)) return outline;
  const points = outline.points.map((p) => ({ ...p, at: (p.at - start) / (1 - start) }));
  return { ...outline, points };
}

/** One side's outline with its tail, or its rail with its hard edges, on the other side as well. */
export function copySide(
  board: CurvesBoard,
  part: SidedPart,
  from: Side,
  r: CurveReader,
): CurvesBoard {
  const source = r.sideOf(board, from);
  const [left, right] = [r.sideOf(board, 'left'), r.sideOf(board, 'right')];
  const take = (half: CurvesBoard): CurvesBoard =>
    part === 'outline'
      ? { ...half, outline: fromTheTail(source.outline) }
      : { ...half, rail: source.rail, edges: source.edges };
  const next = withSides(board, take(left), take(right));
  return alike(next, board) ? board : next;
}

/** The board with both sides as `keep` is: the outline, the rail, the edges and what is cut into the bottom. */
export function makeSame(board: CurvesBoard, keep: Side, r: CurveReader): CurvesBoard {
  const next = copySide(copySide(board, 'outline', keep, r), 'rail', keep, r);
  if (!next.contours?.some((c) => 'side' in c)) return next;
  // a concave across the stringer and a vee carry no word of a side, and stay
  return { ...next, contours: on(keep, next.contours as (Contour & { side?: Side })[]) };
}

/** The board with its contour `i`, a double concave or channels, on one side only, or on both. */
export function setContourSide(board: CurvesBoard, i: number, side: Side | undefined): CurvesBoard {
  const was = board.contours?.[i];
  if (!was || (was.kind !== 'double' && was.kind !== 'channels') || was.side === side) return board;
  const { side: _, ...both } = was;
  const next = side ? { ...both, side } : both;
  return { ...board, contours: board.contours!.map((c, k) => (k === i ? next : c)) };
}
