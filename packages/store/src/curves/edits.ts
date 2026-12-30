// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Edits of the board of curves (`CurvesBoard`), as pure functions: a board in, a board out, the same object where
 * nothing changes. What a curve is between its points is the engine's to say, so whoever edits hands its reader in.
 */
import type { planFins } from '@openshaper/board2/core/fin-plan';
import type { ChannelLine, Channels, ChannelSet } from '@openshaper/board2/core/channels';
import type {
  CurvePoint,
  CurvePoints,
  CurvesBoard,
  OutlineCurve,
  Side,
} from '@openshaper/board2/core';
import type { OutlineReader } from '@openshaper/board2/core/outline-reader';
import { findValue, FOUND } from './find';
import { ROCKER_LEAST, ROCKER_SHARE, THICKNESS_RANGE, type BoardEnd } from '../rocker-numbers';

/** The curve through `points` on a board of this length: its value at a place along the board, 0 to 1. */
export type ReadCurve = (points: CurvePoints, length: number) => (at: number) => number;

/** What an edit asks of the engine. */
export interface CurveReader {
  readonly read: ReadCurve;
  /** The lowest place of a curve and its height there. */
  readonly lowest: (points: CurvePoints, length: number) => CurvePoint;
  /** How far a board's contours lift its bottom off the rocker on the stringer, cm, at a place along it, 0 to 1. */
  readonly lift: (board: CurvesBoard) => (at: number) => number;
  /** The width that the lines of the bottom and of channels are shares of, `x` cm from the tail. */
  readonly width: (outline: OutlineCurve, length: number) => (x: number) => number;
  /** One side of a set of channels in plan: `channelsOf`, which refuses one whose widths do not do. */
  readonly channels: (set: ChannelSet, outline: OutlineCurve, length: number) => Channels;
  /** A line of those `x` cm from the tail: how far out from the stringer. */
  readonly outAt: (line: ChannelLine, x: number) => number;
  /** What a set of channels keeps to: the most to a side, and the least of its widths, cm, and of a wall. */
  readonly channelLimits: {
    readonly each: number;
    readonly stringer: number;
    readonly wide: number;
    readonly flat: number;
    readonly face: number;
  };
  /** The fins and their boxes in plan: the sizes of the boxes are the engine's. */
  readonly planFins: typeof planFins;
  /** The outline of a board of this length. */
  readonly outline: (outline: OutlineCurve, length: number) => OutlineReader;
  /** The plain board whose both sides are this one. */
  readonly sideOf: (board: CurvesBoard, side: Side) => CurvesBoard;
}

/** The least room a dragged point leaves its neighbours, cm. The engine needs far less; a finger does not. */
export const APART = 1;

/** The point of `points` that is at the same place as another curve's point, or -1. */
const indexAt = (points: CurvePoints, at: number): number => points.findIndex((p) => p[0] === at);

/** Where point `i` may go when dragged to `at`: the ends stay at the ends, the others between their neighbours. */
export function placeFor(points: CurvePoints, i: number, at: number, length: number): number {
  const own = points[i]![0];
  if (i === 0 || i === points.length - 1) return own;
  const room = APART / length;
  const [from, to] = [points[i - 1]![0] + room, points[i + 1]![0] - room];
  // two neighbours that leave no room: it stays where it is
  return from > to ? own : Math.min(to, Math.max(from, at));
}

export const withPoint = (points: CurvePoints, i: number, p: CurvePoint): CurvePoints =>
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

export const hold = (
  v: number,
  { min, max }: { readonly min: number; readonly max: number },
): number => Math.min(max, Math.max(min, v));

/** The height of an end of the board over its lowest point, cm. */
export function rockerRise({ rocker, length }: CurvesBoard, end: BoardEnd, r: CurveReader): number {
  return rocker.at(end === 'nose' ? -1 : 0)![1] - r.lowest(rocker, length)[1];
}

/**
 * The board with point `i` of the rocker `rise` cm over the board's lowest point, where it stands along the board. The
 * lowest point may move with it, so its height is put right until the two are that far apart.
 */
export function setPointRise(
  board: CurvesBoard,
  i: number,
  rise: number,
  r: CurveReader,
): CurvesBoard {
  const was = board.rocker[i];
  if (!was || !Number.isFinite(rise)) return board;
  const { length } = board;
  const off = (height: number): number =>
    Math.max(0, rise) - height + r.lowest(withPoint(board.rocker, i, [was[0], height]), length)[1];
  const height = findValue(off, was[1], 1);
  return moveRockerPoint(board, i, [was[0], height], r.read);
}

/**
 * The board with an end `rise` cm over its lowest point, held to the dial's range, and the deck carried along: each
 * point between the lowest place and that end goes up by a share of its height, which grows from none at the lowest
 * place to all of it at the end. So the middle of the board, its lowest place and the other end stay, and the end keeps
 * its own curve. The curve through the moved points gives a little beside the lowest place (under 0.05 mm on the
 * starting boards' usual rockers), so the amount is put right until the height is the one asked for. The board itself where the end is flat: there is no curve to scale.
 */
export function setEndRocker(
  board: CurvesBoard,
  end: BoardEnd,
  rise: number,
  r: CurveReader,
): CurvesBoard {
  const { rocker, deck, length } = board;
  const was = rockerRise(board, end, r);
  if (!Number.isFinite(rise) || !(was > ROCKER_LEAST)) return board;
  const share = ROCKER_SHARE[end];
  const to = hold(rise, {
    min: Math.min(was, share.min * length),
    max: Math.max(was, share.max * length),
  });
  if (Math.abs(to - was) <= FOUND) return board;
  const [low, base] = r.lowest(rocker, length);
  const run = (end === 'nose' ? 1 : 0) - low;
  const old = r.read(rocker, length);
  const lift = (at: number): number => {
    const way = (at - low) / run;
    return way > 0 ? (old(at) - base) * way : 0;
  };
  const lifted = (points: CurvePoints, amount: number): CurvePoints =>
    points.map(([at, value]) => [at, value + amount * lift(at)] as const);
  const off = (amount: number): number =>
    to - rockerRise({ ...board, rocker: lifted(rocker, amount) }, end, r);
  const amount = findValue(off, 0, 1 / was);
  const next = { ...board, rocker: lifted(rocker, amount) };
  // the deck stands over the new curve as it stood over the old one, at its own points too
  const bottom = r.read(next.rocker, length);
  return { ...next, deck: deck.map(([at, z]) => [at, bottom(at) + z - old(at)] as const) };
}

/** How thick the board is at its middle, cm: what a calliper reads there, less by the hollow of a concave. */
export function middleThickness(board: CurvesBoard, r: CurveReader): number {
  const { rocker, deck, length } = board;
  return r.read(deck, length)(0.5) - r.read(rocker, length)(0.5) - r.lift(board)(0.5);
}

/** The board `thickness` cm thick at its middle, held to the dial's range, and every other place by the same share. */
export function setThickness(board: CurvesBoard, thickness: number, r: CurveReader): CurvesBoard {
  const { rocker, deck, length } = board;
  const was = middleThickness(board, r);
  if (!Number.isFinite(thickness) || !(was > 0)) return board;
  const to = hold(thickness, {
    min: Math.min(was, THICKNESS_RANGE.min),
    max: Math.max(was, THICKNESS_RANGE.max),
  });
  if (to === was) return board;
  const bottom = r.read(rocker, length);
  // the deck stands over the rocker by the hollow more
  const hollow = r.lift(board)(0.5);
  const share = (to + hollow) / (was + hollow);
  return {
    ...board,
    deck: deck.map(([at, z]) => [at, bottom(at) + (z - bottom(at)) * share] as const),
  };
}

/** Whether there is room for one more point at `at`. */
const roomAt = (points: CurvePoints, at: number, length: number): boolean =>
  points.every((p) => Math.abs(p[0] - at) * length >= APART);

/** `points` with one more at `at`, on the curve, or as they are where one is that near already. */
export function withOneMore(
  points: CurvePoints,
  at: number,
  length: number,
  read: ReadCurve,
): CurvePoints {
  if (!roomAt(points, at, length)) return points;
  return [...points, [at, read(points, length)(at)] as const].sort((a, b) => a[0] - b[0]);
}

/**
 * The board with one more point at `at` on the rocker, and one on the deck over it, so that the two go on bending as
 * one. They lie on their curves, which stay as they are. The board itself where the rocker has no room for one.
 */
export function addPoint(board: CurvesBoard, at: number, { read }: CurveReader): CurvesBoard {
  const { rocker, deck, length } = board;
  if (!(at > 0 && at < 1) || !roomAt(rocker, at, length)) return board;
  return {
    ...board,
    rocker: withOneMore(rocker, at, length, read),
    deck: withOneMore(deck, at, length, read),
  };
}

/** Where along the board one more point goes: halfway to the next point from point `i`, or in the widest gap. */
export function placeForPoint({ rocker }: CurvesBoard, i: number | null): number {
  const gap = (k: number): number => rocker[k + 1]![0] - rocker[k]![0];
  const gaps = rocker.slice(1).map((_, k) => k);
  const k =
    i === null
      ? gaps.reduce((best, g) => (gap(g) > gap(best) ? g : best))
      : Math.min(i, rocker.length - 2);
  return rocker[k]![0] + gap(k) / 2;
}

/** The board without the rocker's point `i`, nor the deck's over it. The two ends stay. */
export function removePoint(board: CurvesBoard, i: number): CurvesBoard {
  const { rocker, deck } = board;
  if (!(i > 0 && i < rocker.length - 1)) return board;
  const at = rocker[i]![0];
  return {
    ...board,
    rocker: rocker.filter((_, k) => k !== i),
    deck: deck.filter((p) => p[0] !== at),
  };
}
