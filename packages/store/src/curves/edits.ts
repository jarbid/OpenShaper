// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Edits of the board of curves (`CurvesBoard`), as pure functions: a board in, a board out, the same object where
 * nothing changes. What a curve is between its points is the engine's to say, so whoever edits hands its reader in.
 */
import type { CurvePoint, CurvePoints, CurvesBoard } from '@openshaper/board2/core';

/** The curve through `points` on a board of this length: its value at a place along the board, 0 to 1. */
export type ReadCurve = (points: CurvePoints, length: number) => (at: number) => number;

/** The least room a dragged point leaves its neighbours, cm. The engine needs far less; a finger does not. */
export const APART = 1;

/** The point of `points` that is at the same place as another curve's point, or -1. */
const indexAt = (points: CurvePoints, at: number): number => points.findIndex((p) => p[0] === at);

/** Where point `i` may go when dragged to `at`: the ends stay at the ends, the others between their neighbours. */
function placeFor(points: CurvePoints, i: number, at: number, length: number): number {
  const own = points[i]![0];
  if (i === 0 || i === points.length - 1) return own;
  const room = APART / length;
  const [from, to] = [points[i - 1]![0] + room, points[i + 1]![0] - room];
  // two neighbours that leave no room: it stays where it is
  return from > to ? own : Math.min(to, Math.max(from, at));
}

const withPoint = (points: CurvePoints, i: number, p: CurvePoint): CurvePoints =>
  points.map((q, k) => (k === i ? p : q));

/**
 * The board with point `i` of the rocker at `[at, height]`, and the deck carried along: the board bends and keeps its
 * thickness. A deck point over the moved one goes with it, and every deck point stands as far over the new rocker as
 * the old deck stood over the old rocker there. With the deck's points over the rocker's, as the starting boards have
 * them, a point moved straight up or down leaves the thickness the same all along the board, not only at the points.
 */
export function moveRockerPoint(
  board: CurvesBoard,
  i: number,
  [at, height]: CurvePoint,
  read: ReadCurve,
): CurvesBoard {
  const { rocker, deck, length } = board;
  const was = rocker[i];
  if (!was) return board;
  const to = placeFor(rocker, i, at, length);
  if (to === was[0] && height === was[1]) return board;
  const next = withPoint(rocker, i, [to, height]);
  const over = indexAt(deck, was[0]);
  const [oldBottom, newBottom, oldDeck] = [rocker, next, deck].map((c) => read(c, length)) as [
    (at: number) => number,
    (at: number) => number,
    (at: number) => number,
  ];
  return {
    ...board,
    rocker: next,
    deck: deck.map(([place, value], k) => {
      const x = k === over ? to : place;
      // a point that stays put is itself: nothing is read off a curve that need not be
      const thick = x === place ? value - oldBottom(x) : oldDeck(x) - oldBottom(x);
      return [x, newBottom(x) + thick] as const;
    }),
  };
}

/** The board with point `i` of the deck at `height`: thicker or thinner there, and the rocker as it was. */
export function moveDeckPoint(board: CurvesBoard, i: number, height: number): CurvesBoard {
  const was = board.deck[i];
  if (!was || was[1] === height) return board;
  return { ...board, deck: withPoint(board.deck, i, [was[0], height]) };
}
