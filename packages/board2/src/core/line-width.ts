// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The line width: what the deck's and the bottom's lines take their shares of (docs/design/core-design.md, 2.1,
 * rule 4). It follows the means of the rail's half width over stretches of its reach, and not the half width
 * at places, so that a wing or a corner dragged past a place does not make the deck jump.
 *
 * The means are exact: `y dx` is a polynomial between a piece's knots, the places where its x turns and the
 * places where it crosses from one stretch into the next.
 */
import { createScratch, curveEvalInto, gaussLegendre } from '@openshaper/geom';
import type { ClampedCurve } from '@openshaper/geom';
import { CURVES } from '../clean/budget';
import { breaksOf, curveThrough, readerOf, turnsOf } from './curve';
import { Refused } from './refuse';

/** `y x'` of a cubic has degree 5, which three points integrate exactly. */
const GAUSS = gaussLegendre(3);
/** Halvings of a bracket: past rounding. */
const BISECTIONS = 60;

/** Reads the line width at x and its slope along the board into `out`. */
export type LineWidth = (x: number, out: Float64Array) => void;

/** The area under each stretch of the reach `edges`, by the rail's pieces. The first and the last run on without end. */
function areasOf(rails: readonly ClampedCurve<2>[], edges: readonly number[]): number[] {
  const inner = edges.slice(1, -1);
  const area = Array<number>(edges.length - 1).fill(0);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(4);
  for (const c of rails) {
    const x = (t: number): number => {
      curveEvalInto(c, t, 0, d, 0, sc);
      return d[0]!;
    };
    const ts = [...breaksOf(c.basis), ...turnsOf(c, 0)].sort((a, b) => a - b);
    for (let i = 0; i + 1 < ts.length; i++) {
      // x only rises or only falls here, so it crosses an edge once
      const [a, b] = [ts[i]!, ts[i + 1]!];
      const [xa, xb] = [x(a), x(b)];
      const cuts = inner
        .filter((e) => (e - xa) * (e - xb) < 0)
        .map((e) => {
          let [lo, hi] = [a, b];
          for (let n = 0; n < BISECTIONS; n++) {
            const m = 0.5 * (lo + hi);
            if ((x(m) - e) * (xa - e) > 0) lo = m;
            else hi = m;
          }
          return 0.5 * (lo + hi);
        })
        .sort((p, q) => p - q);
      const at = [a, ...cuts, b];
      for (let k = 0; k + 1 < at.length; k++) {
        const mid = 0.5 * (at[k]! + at[k + 1]!);
        const half = 0.5 * (at[k + 1]! - at[k]!);
        const xm = x(mid);
        const j = inner.filter((e) => e < xm).length;
        for (let q = 0; q < GAUSS.nodes.length; q++) {
          curveEvalInto(c, mid + half * GAUSS.nodes[q]!, 1, d, 0, sc);
          // the pieces run nose to tail, so x falls where the outline runs on, and rises where it doubles back
          area[j] = area[j]! - half * GAUSS.weights[q]! * d[1]! * d[2]!;
        }
      }
    }
  }
  return area;
}

/** The line width of a board from its rail's pieces as they are stored, nose to tail. */
export function lineWidthOf(rails: readonly ClampedCurve<2>[]): LineWidth {
  const { stretches, least, power } = CURVES.lineWidth;
  const end = (c: ClampedCurve<2>, t: number): number => {
    const d = new Float64Array(2);
    curveEvalInto(c, t, 0, d, 0, createScratch({ maxDegree: 3, maxDerivs: 0 }));
    return d[0]!;
  };
  const [head, tail] = [rails[0]!, rails[rails.length - 1]!];
  const nose = end(head, head.basis.domain[0]);
  const from = end(tail, tail.basis.domain[1]);
  const reach = nose - from;
  if (!(reach > 0))
    throw new Refused('outline', 'The rail does not run from the tail to the nose.');
  const edges = stretches.map((q) => from + q * reach);
  const area = areasOf(rails, edges);
  const mids = area.map((_, j) => 0.5 * (edges[j]! + edges[j + 1]!));
  const means = area.map((a, j) => a / (edges[j + 1]! - edges[j]!));
  const mean = area.reduce((sum, a) => sum + a, 0) / reach;
  if (!(mean > 0)) throw new Refused('outline', 'The rail has no width.');
  // straight at both ends, so that it runs straight on past them with continuous curvature
  const read = readerOf(curveThrough(mids, means, ['straight', 'straight']));
  const [first, last] = [mids[0]!, mids[mids.length - 1]!];
  const floor = (least * mean) ** power;
  const d = new Float64Array(3);
  return (x, out) => {
    const at = Math.min(last, Math.max(first, x));
    read(at, d);
    const w = d[0]! + (x - at) * d[1]!;
    const W = (w ** power + floor) ** (1 / power);
    out[0] = W;
    out[1] = (w / W) ** (power - 1) * d[1]!;
  };
}

/**
 * The line width of two different sides. Where they are nearly as wide it is their mean. Where one has come to its end
 * and the other has not, as a round tail beside half a fish, it is nearly the wider one's: the lines of the deck run down
 * past the line width, and by the mean the tip of the fish would lie where they have met the bottom.
 */
export function widthOfTwo(left: LineWidth, right: LineWidth): LineWidth {
  const { power } = CURVES.sides;
  const d = new Float64Array(2);
  return (x, out) => {
    left(x, out);
    right(x, d);
    const [a, da, b, db] = [out[0]!, out[1]!, d[0]!, d[1]!];
    const w = (0.5 * (a ** power + b ** power)) ** (1 / power);
    out[0] = w;
    out[1] = 0.5 * ((a / w) ** (power - 1) * da + (b / w) ** (power - 1) * db);
  };
}
