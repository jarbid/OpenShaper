// SPDX-License-Identifier: GPL-3.0-or-later
/** An outline of Bezier curves as smooth pieces, each closely spaced points of the curves themselves. */
import { chainEval, compileChain } from '../chain';
import { CONVERSION } from '../clean/budget';
import type { Chain } from '../types';
import type { XY } from './old-board';

/** Points on each Bezier curve: enough that a straight line from one to the next is the curve. */
const PER_CURVE = 400;

/** The numbers of the knots it turns a corner at. */
export const cornersOf = ({ knots }: Chain): number[] =>
  knots.flatMap((k, i) => (i > 0 && i < knots.length - 1 && !k.smooth ? [i] : []));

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

/** Whether an outline that goes this way at the stringer crosses it squarely. */
export const isSquare = ([x, y]: XY): boolean => Math.abs(x) <= CONVERSION.square * Math.abs(y);
