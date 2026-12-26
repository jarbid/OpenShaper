// SPDX-License-Identifier: GPL-3.0-or-later
/** An outline of Bezier curves as smooth pieces, each closely spaced points of the curves themselves. */
import { chainEval, compileChain } from '../chain';
import { CONVERSION } from '../clean/budget';
import type { Chain, ChainKnot } from '../types';
import type { XY } from './old-board';

/** Points on each Bezier curve: enough that a straight line from one to the next is the curve. */
const PER_CURVE = 400;

/** How much a line turns that goes the one way and then the other, radians. */
export const turnOf = ([ax, ay]: XY, [bx, by]: XY): number =>
  Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));

/**
 * The numbers of the knots it turns a corner at. What the file says of a knot does not count: a "smooth" one with its
 * handles on it is as sharp as any, and a corner may hardly turn.
 */
export function cornersOf({ knots }: Chain): number[] {
  /** The way from or to `p`, by the nearest of the points beside it that is not `p` itself. */
  const way = (p: XY, beside: readonly XY[]): XY => {
    const q = beside.find(([x, y]) => x !== p[0] || y !== p[1]) ?? p;
    return [q[0] - p[0], q[1] - p[1]];
  };
  return knots.flatMap(({ p, in: before, out: after }, i) => {
    const [prev, next] = [knots[i - 1], knots[i + 1]];
    if (!prev || !next) return [];
    const [x, y] = way(p, [before, prev.out, prev.p]);
    const turn = turnOf([-x, -y], way(p, [after, next.in, next.p]));
    return turn >= CONVERSION.corner.turn ? [i] : [];
  });
}

/** The chain without the knots that a file writes twice: from the one to the other there is no curve. */
export function onceEach({ knots }: Chain): Chain {
  const once: ChainKnot[] = [];
  for (const knot of knots) {
    const last = once.at(-1);
    const near = ([x, y]: XY): boolean =>
      Math.hypot(x - last!.p[0], y - last!.p[1]) < CONVERSION.same;
    if (last && [last.out, knot.in, knot.p].every(near))
      once[once.length - 1] = { ...knot, in: last.in };
    else once.push(knot);
  }
  return { knots: once };
}

/** Its pieces between those corners. */
export function piecesOf(chain: Chain): XY[][] {
  const c = compileChain(chain);
  const cuts = [0, ...cornersOf(chain), c.segments];
  const d = new Float64Array(2);
  return cuts.slice(1).map((to, k) => {
    const n = PER_CURVE * (to - cuts[k]!);
    return Array.from({ length: n + 1 }, (_, i): XY => {
      chainEval(c, cuts[k]! + (i / n) * (to - cuts[k]!), 0, d, 0);
      return [d[0]!, d[1]!];
    });
  });
}

/** The way a piece sets out from its start, and the way it comes in at its end. */
export const setsOut = ([a, b]: readonly XY[]): XY => [b![0] - a![0], b![1] - a![1]];
export const comesIn = (piece: readonly XY[]): XY => setsOut(piece.slice(-2));

/**
 * A piece whose end may be beside the stringer, run on to it: straight across, which is a piece of its own where it turns a
 * corner. Where there is no room for one, its end comes in to the stringer instead.
 */
export function toStringer(piece: readonly XY[]): (readonly XY[])[] {
  const [x, y] = piece.at(-1)!;
  const { turn: corner, least, arc } = CONVERSION.corner;
  const turn = turnOf(comesIn(piece), [0, -1]);
  if (y > CONVERSION.same && turn < corner) return [[...piece, [x, 0]]];
  if (y > Math.max(least, arc / turn) * Math.tan(turn / 2) + arc) return [piece, [[x, y], [x, 0]]]; // prettier-ignore
  const from = (px: number): number => Math.max(0, 1 - Math.abs(x - px) / CONVERSION.ends);
  return [piece.map(([px, py]) => [px, py - y * from(px)])];
}

/** Whether an outline that goes this way at the stringer crosses it squarely. */
export const isSquare = ([x, y]: XY): boolean => Math.abs(x) <= CONVERSION.square * Math.abs(y);
