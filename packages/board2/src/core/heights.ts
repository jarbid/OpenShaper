// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck and the bottom as the stored curves give them (docs/design/core-design.md, 2.1, rule 5): at a place in
 * plan, the centre line's height there, less a share of the board's thickness (deck) or plus a rise (bottom), as the
 * lines beside it say.
 *
 * Across the board each line acts through a fixed shape: the curve that is 1 on that line, 0 on the centre and
 * on the other lines, and level at the centre. What the lines say is the sum of these shapes, each times its
 * line's own value at that x. So the height is exact everywhere, and changes in proportion to a stored number.
 *
 * The contours of the bottom (rule 9) are added to it, each a depth along the board times a shape across it.
 */
import { makeCurve } from '@openshaper/geom';
import { CURVES } from '../clean/budget';
import { alongBoard, curvesThrough, readerOf } from './curve';
import type { LineWidth } from './line-width';
import { placeOf, Refused } from './refuse';
import { amountAt, runOf } from './run';
import type { Contour, CrossLine, CurvesBoard } from './types';

export type PanelName = 'deck' | 'bottom';

/** Reads a panel at (x, y), on either side, into `out`: its height, its slope along x and its slope along y. */
export type HeightAt = (x: number, y: number, out: Float64Array) => void;

/** Reads a value at x and at the share g of the line width into `out`, with its slopes in x and in g. */
export type Across = (x: number, g: number, out: Float64Array) => void;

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

/** A contour's shape across the board, at the share g of the line width: its value and its slope in g. */
type Profile = (g: number) => readonly [value: number, slope: number];

/** 1 at t = 0 and 0 from t = 1 on, with continuous curvature, and its slope. */
function bell(t: number): readonly [value: number, slope: number] {
  if (t >= 1) return [0, 0];
  if (t <= 0.5) return [1 - 6 * t * t * (1 - t), 6 * t * (3 * t - 2)];
  const rest = 1 - t;
  return [2 * rest ** 3, -6 * rest * rest];
}

/** A contour that is a term of the bottom's height. Channels have faces of their own (channels.ts). */
type Term = Exclude<Contour, { readonly kind: 'channels' }>;

function profileOf(c: Term): Profile {
  if (c.kind === 'vee') {
    // the bend of the keel has continuous curvature, and starts from the stringer's own height; 1 at the line width
    const { keel } = c;
    const most = 1 - keel / 3;
    return (g) => {
      const t = g / keel;
      const [value, slope] = t < 1 ? [t * t * (1 - t / 3), t * (2 - t)] : [t - 1 / 3, 1];
      return [(keel * value) / most, slope / most];
    };
  }
  const [middle, half] =
    c.kind === 'concave' ? [0, c.out] : [0.5 * (c.from + c.to), 0.5 * (c.to - c.from)];
  return (g) => {
    const [value, slope] = bell(Math.abs(g - middle) / half);
    return [value, (Math.sign(g - middle) * slope) / half];
  };
}

/**
 * What the contours add to the bottom's height, but for its channels: the rail stands on the bottom without them. It is
 * read at the share g of the line width out, which is less than 0 on the right.
 */
export function contoursOf(contours: readonly Contour[], length: number): Across {
  const parts = contours
    .filter((c): c is Term => c.kind !== 'channels')
    .map((c) => ({
      side: c.kind === 'double' ? c.side : undefined,
      depth: readerOf(alongBoard(c.depth, length)),
      run: runOf(c.places, length),
      profile: profileOf(c),
    }));
  const d = new Float64Array(3);
  return (x, g, out) => {
    out.fill(0, 0, 3);
    for (const { side, depth, run, profile } of parts) {
      if (side === (g < 0 ? 'left' : 'right')) continue;
      const [there, coming] = amountAt(run, x);
      if (there === 0) continue;
      depth(x, d);
      const [p, across] = profile(Math.abs(g));
      out[0] = out[0]! + d[0]! * there * p;
      out[1] = out[1]! + (d[1]! * there + d[0]! * coming) * p;
      out[2] = out[2]! + d[0]! * there * across;
    }
  };
}

/** How far they lift the bottom's centre line off the rocker, cm, at a place along the board, 0 to 1. */
export function liftOf({
  contours,
  length,
}: Pick<CurvesBoard, 'contours' | 'length'>): (at: number) => number {
  const read = contoursOf(contours ?? [], length);
  const out = new Float64Array(3);
  return (at) => (read(at * length, 0, out), out[0]!);
}

/** The deck and the bottom of a board whose line width is `width`. */
export function heightsOf(
  board: CurvesBoard,
  width: LineWidth,
): Readonly<Record<PanelName, HeightAt>> {
  const [foot, top] = [board.rocker, board.deck].map((c) => readerOf(alongBoard(c, board.length)));
  const contours = contoursOf(board.contours ?? [], board.length);
  const panel = (which: PanelName): HeightAt => {
    const deck = which === 'deck';
    const across = acrossOf(deck ? board.deckLines : board.bottomLines, board.length);
    const w = new Float64Array(2);
    const r = new Float64Array(3);
    const d = new Float64Array(3);
    const f = new Float64Array(3);
    const c = new Float64Array(3);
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
      if (!deck) {
        contours(x, y < 0 ? -g : g, c);
        for (let i = 0; i < 3; i++) f[i] = f[i]! + c[i]!;
      }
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
