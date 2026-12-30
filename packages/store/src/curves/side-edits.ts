// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The two sides of a board (docs/design/core-two-sides.md, 6). The board says what goes for both, and in `right` and on a
 * record's `side` what differs. An edit of one side is today's edit of the plain board that side is (`sideOf`), with its
 * outline, rail and hard edges put back as that side's: so no edit is written twice.
 */
import type { Contour, CurvesBoard, OtherSide, OutlineCurve, Side } from '@openshaper/board2/core';
import type { CurveReader } from './edits';
import { isCut } from './notch-edits';
import type { TailPresetId } from './tail-choices';
import { readTail, readTailBeside, setTail, type TailRead } from './tail-edits';
import { railStart } from './wing-edits';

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
 * Beside a side that is not cut, the arc in the middle of a cut turns less, and the usual radius is refused: cm, the least a
 * cut gets there. A fish's width of tail asks for 1.5 before the engine builds it.
 */
const RADIUS_BESIDE_UNCUT = 1.5;

/** A tail with its tips behind the point on the stringer where the outline begins: a swallow, a fish, a bat. */
const inward = ({ points }: OutlineCurve): boolean => points.some((p) => p.at < points[0]!.at);

/** A cut that goes as far as `start` on the stringer: every point of it as much deeper or shallower as that one. */
function cutTo(outline: OutlineCurve, start: number): OutlineCurve {
  const { points } = outline;
  const tip = railStart({ outline });
  const from = points[tip]!.at;
  const by = (start - from) / (points[0]!.at - from);
  return {
    ...outline,
    points: points.map((p, i) => (i < tip ? { ...p, at: from + (p.at - from) * by } : p)),
  };
}

/**
 * A side beside a cut that goes as far as the share `start` of the length, which is where both begin. A side that is not
 * cut is cut off there, its tail's corner coming forward by as much; one with a cut of its own keeps its kind of cut.
 */
function begun(outline: OutlineCurve, start: number, length: number, r: CurveReader): OutlineCurve {
  const [first, ...rest] = outline.points;
  const by = start - first!.at;
  if (by === 0) return outline;
  // alone it is as it stands
  if (inward(outline)) return start === 0 ? outline : cutTo(outline, start);
  const last = rest.pop()!;
  // what is cut across the tail is the pieces before the rail, up to the corner where the rail begins
  const corners = rest.filter((p) => p.corner !== undefined);
  const corner = corners[outline.parts.filter((part) => part === 'tail').length - 1];
  let between = rest.filter((p) => p.at > start);
  if (corner) {
    const k = rest.indexOf(corner);
    const at = corner.at + by;
    const out = by > 0 ? r.outline(outline, length).outAt(at) : corner.out;
    between = [
      ...rest.slice(0, k).map((p) => ({ ...p, at: p.at + by })),
      { ...corner, at, out },
      ...rest.slice(k + 1).filter((p) => p.at > at),
    ];
  }
  // back at the tail there is no cut, and no arc of one on the stringer
  const { corner: arc, ...point } = first!;
  const middle = start === 0 || arc === undefined ? point : { ...point, corner: arc };
  return { ...outline, points: [{ ...middle, at: start }, ...between, last] };
}

/** `outline` with the first and the last point of `of`: the two sides have those in common. */
function ending(outline: OutlineCurve, of: OutlineCurve): OutlineCurve {
  const points = [of.points[0]!, ...outline.points.slice(1, -1), of.points.at(-1)!];
  return alike(points, outline.points) ? outline : { ...outline, points };
}

/**
 * The plain board one side is, as it would be alone: beside a cut its outline begins at the notch, and here at the tail.
 * An edit of the side is made to this, so what the side has and could have is read from this too.
 */
export function sideAlone(board: CurvesBoard, side: Side, r: CurveReader): CurvesBoard {
  const half = r.sideOf(board, side);
  const outline = begun(half.outline, 0, half.length, r);
  return outline === half.outline ? half : { ...half, outline };
}

/** `change` made to one side, as it would be alone. */
function oneSide(board: CurvesBoard, side: Side, change: Change, r: CurveReader): CurvesBoard {
  const half = r.sideOf(board, side);
  const alone = sideAlone(board, side, r);
  const next = change(alone);
  if (next === alone) return board;
  const sideAcross = r.sideOf(board, across(side));
  let [mine, other] = [half.outline, sideAcross.outline];
  if (next.outline !== alone.outline) {
    mine = next.outline;
    if (inward(mine)) other = ending(begun(other, mine.points[0]!.at, half.length, r), mine);
    else if (inward(other)) mine = ending(begun(mine, other.points[0]!.at, half.length, r), other);
    else other = ending(begun(other, 0, half.length, r), mine);
    const corner = mine.points[0]!.corner;
    if (inward(mine) !== inward(other) && corner !== undefined && corner < RADIUS_BESIDE_UNCUT) {
      const points = [{ ...mine.points[0]!, corner: RADIUS_BESIDE_UNCUT }, ...mine.points.slice(1)];
      mine = { ...mine, points };
      other = ending(other, mine);
    }
  }
  const edited = { ...half, outline: mine, rail: next.rail, edges: next.edges };
  const rest = { ...sideAcross, outline: other };
  const sided = side === 'left' ? withSides(board, edited, rest) : withSides(board, rest, edited);
  // the edge of a cut is written once, and a side that is not cut says nothing about it
  if (next.notch === alone.notch) return sided;
  if (next.notch) return { ...sided, notch: next.notch };
  const { notch: _, ...without } = sided;
  return isCut(rest) ? sided : without;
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
      ? { ...half, outline: begun(source.outline, 0, source.length, r) }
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

/** What the tail of a side is, and whether it is the usual one: beside another tail, as usual as it can be there. */
export function readSideTail(board: CurvesBoard, side: Sided, r: CurveReader): TailRead {
  if (side === 'both' || !board.right?.outline) return readTail(r.sideOf(board, 'left'), r);
  const uncut =
    !inward(r.sideOf(board, side).outline) && inward(r.sideOf(board, across(side)).outline);
  const choose = (id: TailPresetId): CurvesBoard =>
    sideAlone(
      oneSide(board, side, (alone) => setTail(alone, id, r), r),
      side,
      r,
    );
  return readTailBeside(sideAlone(board, side, r), uncut, choose, r);
}
