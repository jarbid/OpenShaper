// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Edits of the curves that shape the board across, as pure functions like those of `edits.ts`: the lines of the deck and
 * the bottom, and the rail's five numbers. Each says one thing all along the board, and is taken hold of where the board
 * is cut.
 */
import type { CurvePoint, CurvePoints, CurvesBoard, RailCurves } from '@openshaper/board2/core';
import { hold, withOneMore, type CurveReader, type ReadCurve } from './edits';

export type RailNumber = keyof RailCurves;
export const RAIL_NUMBERS: readonly RailNumber[] = [
  'band',
  'hardness',
  'tuck',
  'tuckShape',
  'apex',
];

/** What a cut shows a part of. */
export type SectionPart = 'deck' | 'bottom' | 'rail';

/** One of a part's curves: a line, the first beside the centre, or a number of the rail. */
export type SectionCurve =
  | { readonly part: 'deck' | 'bottom'; readonly line: number }
  | { readonly part: 'rail'; readonly name: RailNumber };

/**
 * What a curve may be set to. The deck's fall is a share of the thickness, a minus one a deck that rises towards the rail;
 * the bottom's rise is in cm, and so are the rail's two widths. The engine takes more; no board needs it.
 */
const LINE_RANGE = { deck: { min: -0.1, max: 0.8 }, bottom: { min: -3, max: 3 } } as const;
export const RAIL_RANGE: Readonly<
  Record<RailNumber, { readonly min: number; readonly max: number }>
> = {
  band: { min: 0.2, max: 10 },
  hardness: { min: 0.15, max: 0.9 },
  tuck: { min: 0.1, max: 10 },
  tuckShape: { min: 0.15, max: 0.9 },
  apex: { min: 0.05, max: 0.9 },
};
const rangeOf = (c: SectionCurve) => (c.part === 'rail' ? RAIL_RANGE[c.name] : LINE_RANGE[c.part]);

const linesOf = (board: CurvesBoard, part: 'deck' | 'bottom') =>
  part === 'deck' ? board.deckLines : board.bottomLines;

const curvesOf = (board: CurvesBoard, part: SectionPart): readonly SectionCurve[] =>
  part === 'rail'
    ? RAIL_NUMBERS.map((name) => ({ part, name }))
    : linesOf(board, part).map((_, line) => ({ part, line }));

const pointsOf = (board: CurvesBoard, c: SectionCurve): CurvePoints =>
  c.part === 'rail' ? board.rail[c.name] : linesOf(board, c.part)[c.line]!.points;

function withPoints(board: CurvesBoard, c: SectionCurve, points: CurvePoints): CurvesBoard {
  if (points === pointsOf(board, c)) return board;
  if (c.part === 'rail') return { ...board, rail: { ...board.rail, [c.name]: points } };
  const lines = linesOf(board, c.part).map((l, k) => (k === c.line ? { ...l, points } : l));
  return { ...board, [c.part === 'deck' ? 'deckLines' : 'bottomLines']: lines };
}

/** What a curve says at a place along the board, 0 to 1. */
export const sectionValue = (
  board: CurvesBoard,
  c: SectionCurve,
  at: number,
  { read }: Pick<CurveReader, 'read'>,
): number => read(pointsOf(board, c), board.length)(at);

/**
 * `points` with their curve at `to` where it is `was` now, at `at`. On a stored point that one alone moves. Between two they
 * share the change by how much each has to say there, so it is exact and neither moves further than it must: a curve that
 * says the same from tail to nose goes up as a whole when it is taken in the middle. Where one of the two would pass its
 * range the other takes the rest.
 */
function through(
  points: CurvePoints,
  length: number,
  at: number,
  [was, to]: readonly [was: number, to: number],
  range: { readonly min: number; readonly max: number },
  read: ReadCurve,
): CurvePoints {
  if (points.some((p) => p[0] === at)) return points.map((p) => (p[0] === at ? [at, to] : p));
  const next = points.findIndex((p) => p[0] > at);
  const pair = [next - 1, next].map((i) => ({
    i,
    from: points[i]![1],
    value: points[i]![1],
    says: read(
      points.map((p, k) => [p[0], k === i ? 1 : 0] as const),
      length,
    )(at),
  }));
  const [a, b] = pair as [(typeof pair)[number], (typeof pair)[number]];
  const put = (p: typeof a, value: number): void => {
    // a point that is past the range already may stay where it is
    p.value = hold(value, { min: Math.min(p.from, range.min), max: Math.max(p.from, range.max) });
  };
  const by = to - was;
  const all = a.says ** 2 + b.says ** 2;
  for (const p of pair) put(p, p.from + (by * p.says) / all);
  // each in turn takes what the other left
  for (const [p, other] of [
    [a, b],
    [b, a],
  ] as const)
    put(p, p.from + (by - other.says * (other.value - other.from)) / p.says);
  return points.map((p, k): CurvePoint => {
    const moved = pair.find((q) => q.i === k);
    return moved ? [p[0], moved.value] : p;
  });
}

/** The board with one of its curves at `value` where it is cut, held to what it may be. */
export function setSectionValue(
  board: CurvesBoard,
  c: SectionCurve,
  at: number,
  value: number,
  { read }: Pick<CurveReader, 'read'>,
): CurvesBoard {
  if (!Number.isFinite(value) || !(at >= 0 && at <= 1)) return board;
  const points = pointsOf(board, c);
  const was = read(points, board.length)(at);
  const range = rangeOf(c);
  const to = hold(value, { min: Math.min(was, range.min), max: Math.max(was, range.max) });
  if (to === was) return board;
  return withPoints(board, c, through(points, board.length, at, [was, to], range, read));
}

/** The places between the two ends where a part has points of its own, tail to nose. */
export function placesOf(board: CurvesBoard, part: SectionPart): readonly number[] {
  const all = curvesOf(board, part).flatMap((c) => pointsOf(board, c).map((p) => p[0]));
  return [...new Set(all)].filter((at) => at > 0 && at < 1).sort((a, b) => a - b);
}

/**
 * The board with a place of its own at `at` for a part: a point on each of its curves, which stay as they are, so that the
 * part can be shaped there and leave the rest of the board alone. The board itself where there is one that near already.
 */
export function addPlace(
  board: CurvesBoard,
  part: SectionPart,
  at: number,
  { read }: Pick<CurveReader, 'read'>,
): CurvesBoard {
  if (!(at > 0 && at < 1)) return board;
  return curvesOf(board, part).reduce(
    (b, c) => withPoints(b, c, withOneMore(pointsOf(b, c), at, b.length, read)),
    board,
  );
}

/** The board without a part's points at a place. The two ends stay. */
export function removePlace(board: CurvesBoard, part: SectionPart, at: number): CurvesBoard {
  if (!(at > 0 && at < 1)) return board;
  return curvesOf(board, part).reduce((b, c) => {
    const points = pointsOf(b, c);
    const left = points.filter((p) => p[0] !== at);
    return left.length === points.length ? b : withPoints(b, c, left);
  }, board);
}
