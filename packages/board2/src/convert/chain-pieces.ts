// SPDX-License-Identifier: GPL-3.0-or-later
/** An outline of Bezier curves as smooth pieces, each closely spaced points of the curves themselves. */
import { chainEval, compileChain } from '../chain';
import { CONVERSION, CURVES_LIMITS } from '../clean/budget';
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

/** Whether a piece has no room for two points: its ends are nearer than the engine lets them be. */
const isTooShort = (piece: readonly XY[]): boolean => {
  const [dx, dy] = setsOut([piece[0]!, piece.at(-1)!]);
  return Math.hypot(dx, dy) < CURVES_LIMITS.spacing;
};

/** Its pieces between those corners. One that is too short is left out, and the one beside it goes on over it. */
export function piecesOf(chain: Chain): XY[][] {
  const c = compileChain(chain);
  const cuts = [0, ...cornersOf(chain), c.segments];
  const d = new Float64Array(2);
  const pieces = cuts.slice(1).map((to, k) => {
    const n = PER_CURVE * (to - cuts[k]!);
    return Array.from({ length: n + 1 }, (_, i): XY => {
      chainEval(c, cuts[k]! + (i / n) * (to - cuts[k]!), 0, d, 0);
      return [d[0]!, d[1]!];
    });
  });
  return pieces.reduce<XY[][]>((kept, piece) => {
    const before = kept.at(-1);
    if (!before || !(isTooShort(before) || isTooShort(piece))) return [...kept, piece];
    const over = isTooShort(piece)
      ? [...before.slice(0, -1), piece.at(-1)!]
      : [before[0]!, ...piece.slice(1)];
    return [...kept.slice(0, -1), over];
  }, []);
}

/** The way a piece sets out from its start, and the way it comes in at its end. */
export const setsOut = ([a, b]: readonly XY[]): XY => [b![0] - a![0], b![1] - a![1]];
export const comesIn = (piece: readonly XY[]): XY => setsOut(piece.slice(-2));

/**
 * A piece whose end turns out from the stringer again, by less than the engine lets two points be apart: without that bit, its
 * last centimetre moved along to end as far along as it did.
 */
function withoutCurl(piece: readonly XY[]): readonly XY[] {
  let i = piece.length - 1;
  while (i > 1 && piece[i - 1]![1] < piece[i]![1]) i--;
  const [along, out] = setsOut([piece[i]!, piece.at(-1)!]);
  if (out === 0 || out >= CURVES_LIMITS.spacing || Math.abs(along) >= CONVERSION.ends) return piece;
  const last = piece[i]![0];
  const from = (x: number): number => Math.max(0, 1 - Math.abs(last - x) / CONVERSION.ends);
  return piece.slice(0, i + 1).map(([x, y]) => [x + along * from(x), y]);
}

/**
 * A piece that is to end on the stringer, and may end beside it: run on straight across, which is a piece of its own where it
 * turns a corner. Where there is no room for one, its end comes in to the stringer instead.
 */
export function toStringer(drawn: readonly XY[]): (readonly XY[])[] {
  const piece = withoutCurl(drawn);
  const [x, y] = piece.at(-1)!;
  const { turn: corner, least, arc } = CONVERSION.corner;
  const turn = turnOf(comesIn(piece), [0, -1]);
  if (y > CONVERSION.same && turn < corner) return [[...piece, [x, 0]]];
  if (y > Math.max(least, arc / turn) * Math.tan(turn / 2) + arc) return [piece, [[x, y], [x, 0]]]; // prettier-ignore
  const from = (px: number): number => Math.max(0, 1 - Math.abs(x - px) / CONVERSION.ends);
  // a place that is nearer to the stringer than its end was comes in to it and not past it
  return [piece.map(([px, py]) => [px, py - Math.min(py, y) * from(px)])];
}

/** Whether an outline that goes this way at the stringer crosses it squarely. */
export const isSquare = ([x, y]: XY): boolean => Math.abs(x) <= CONVERSION.square * Math.abs(y);

/**
 * Half of what an outline turns by at the tail and at the nose, where it goes over the stringer from one side into the other,
 * whose pieces a mirror shows. Two sides that are the same turn by twice what one is off square.
 */
export function turnsOver(
  one: readonly (readonly XY[])[],
  other: readonly (readonly XY[])[],
): readonly [tail: number, nose: number] {
  const lean = ([x, y]: XY): number => Math.atan2(x, y);
  const [tail, nose] = [one, other]
    .map((pieces) => {
      const [x, y] = comesIn(pieces.at(-1)!);
      return [lean(setsOut(pieces[0]!)), lean([x, -y])] as const;
    })
    .reduce(([a, b], [c, d]) => [a + c, b + d] as const);
  return [Math.abs(tail) / 2, Math.abs(nose) / 2];
}
