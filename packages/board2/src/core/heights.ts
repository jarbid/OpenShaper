// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck and the bottom as the stored curves give them (docs/design/core-design.md, 2.1, rule 5): at a place in
 * plan, the centre line's height there, less a share of the board's thickness (deck) or plus a rise (bottom), as the
 * lines beside it say.
 *
 * Across the board each line acts through a fixed shape: the curve that is 1 on that line, 0 on the centre and
 * on the other lines, and level at the centre. What the lines say is the sum of these shapes, each times its
 * line's own value at that x. So the height is exact everywhere, and changes in proportion to a stored number.
 */
import { makeCurve } from '@openshaper/geom';
import { CURVES } from '../clean/budget';
import { alongBoard, curvesThrough, readerOf } from './curve';
import type { LineWidth } from './line-width';
import { placeOf, Refused } from './refuse';
import type { CrossLine, CurvesBoard } from './types';

export type PanelName = 'deck' | 'bottom';

/** Reads a panel at (x, y), on either side, into `out`: its height, its slope along x and its slope along y. */
export type HeightAt = (x: number, y: number, out: Float64Array) => void;

/** What the lines say at x and at the share g of the line width, into `out`: the value and its slopes in x and in g. */
type Across = (x: number, g: number, out: Float64Array) => void;

function acrossOf(lines: readonly CrossLine[], length: number): Across {
  const it = curvesThrough([0, ...lines.map((q) => q.share)], ['level', 'free'], CURVES.reach);
  const parts = lines.map((line, k) => ({
    shape: readerOf(
      makeCurve({
        dim: 1,
        basis: it.basis,
        points: it.solve([0, ...lines.map((_, j) => (j === k ? 1 : 0))]),
      }),
    ),
    value: readerOf(alongBoard(line.points, length)),
  }));
  const v = new Float64Array(3);
  const c = new Float64Array(3);
  return (x, g, out) => {
    let [f, fx, fg] = [0, 0, 0];
    for (const { shape, value } of parts) {
      value(x, v);
      shape(g, c);
      f += v[0]! * c[0]!;
      fx += v[1]! * c[0]!;
      fg += v[0]! * c[1]!;
    }
    out[0] = f;
    out[1] = fx;
    out[2] = fg;
  };
}

/** The deck and the bottom of a board whose line width is `width`. */
export function heightsOf(
  board: CurvesBoard,
  width: LineWidth,
): Readonly<Record<PanelName, HeightAt>> {
  const [foot, top] = [board.rocker, board.deck].map((c) => readerOf(alongBoard(c, board.length)));
  const panel = (which: PanelName): HeightAt => {
    const deck = which === 'deck';
    const across = acrossOf(deck ? board.deckLines : board.bottomLines, board.length);
    const w = new Float64Array(2);
    const r = new Float64Array(3);
    const d = new Float64Array(3);
    const f = new Float64Array(3);
    return (x, y, out) => {
      width(x, w);
      const g = Math.abs(y) / w[0]!;
      if (!(g <= CURVES.reach))
        throw new Refused(
          'heights',
          `The board is much wider ${placeOf(x)} than near it, and the lines of the ${which} do not reach that far out. Make the step in the outline smaller.`,
          x,
        );
      foot!(x, r);
      across(x, g, f);
      // what the lines say at y cm out, and not at a share, changes along the board with the line width too
      const along = f[1]! - (f[2]! * g * w[1]!) / w[0]!;
      const out1 = (f[2]! * Math.sign(y)) / w[0]!;
      if (!deck) {
        out[0] = r[0]! + f[0]!;
        out[1] = r[1]! + along;
        out[2] = out1;
        return;
      }
      top!(x, d);
      const thick = d[0]! - r[0]!;
      out[0] = d[0]! - thick * f[0]!;
      out[1] = d[1]! - (d[1]! - r[1]!) * f[0]! - thick * along;
      out[2] = -thick * out1;
    };
  };
  return { deck: panel('deck'), bottom: panel('bottom') };
}
