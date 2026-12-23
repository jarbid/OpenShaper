// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail's section at a place of the outline (docs/design/core-design.md, 2.1, rules 6 and 7).
 *
 * It stands square to the outline, so it is flat: a point of it is a distance in from the outline and a height.
 * Two quarters make it. The upper leaves the deck along the deck's own slope and comes down to the widest line,
 * where it is upright; the lower goes on from there to the bottom. Each is a cubic curve of three equal spans,
 * so six controls, written down in closed form from its ends, the corner where its two tangents meet and its
 * shape number. Both have the same curvature at the widest line, and neither can go hollow.
 */
import { clampedBasis } from '@openshaper/geom';
import type { ClampedBasis } from '@openshaper/geom';
import { CURVES } from '../clean/budget';
import { alongBoard, readerOf } from './curve';
import type { Reader } from './curve';
import type { HeightAt, PanelName } from './heights';
import { planPoint } from './outline';
import type { Plan } from './outline';
import { placeOf, Refused } from './refuse';
import { narrowed } from './room';
import type { RailCurves } from './types';

/**
 * Across the rail: v is 1 on the deck's edge, 2 on the widest line and 3 on the bottom's edge. The knot at the
 * widest line is triple, because the quarters are not the same size and run at different speeds there.
 */
export const ACROSS: ClampedBasis = clampedBasis(3, [
  1,
  1,
  1,
  1,
  4 / 3,
  5 / 3,
  2,
  2,
  2,
  7 / 3,
  8 / 3,
  3,
  3,
  3,
  3,
]);
/** The control on the widest line. */
const WIDEST = 5;

/** The rail's section at one place of the outline. */
export interface RailSection {
  /** The outline's own point, on the widest line. */
  readonly x: number;
  readonly y: number;
  /** The unit vector straight into the board there. */
  readonly nx: number;
  readonly ny: number;
  /** Its controls on {@link ACROSS}, two numbers each: the distance in from the outline, and the height. */
  readonly controls: Float64Array;
}

/** What the sections of a board are made from. */
export interface SectionSource {
  readonly plan: Plan;
  /** The room at a place along the outline, cm (room.ts). */
  readonly room: (l: number) => number;
  readonly heights: Readonly<Record<PanelName, HeightAt>>;
  readonly rail: Readonly<Record<keyof RailCurves, Reader>>;
}

/** The rail's five stored curves, read at x. */
export function railOf(rail: RailCurves, length: number): SectionSource['rail'] {
  const read = (name: keyof RailCurves): Reader => readerOf(alongBoard(rail[name], length));
  return {
    band: read('band'),
    hardness: read('hardness'),
    tuck: read('tuck'),
    tuckShape: read('tuckShape'),
    apex: read('apex'),
  };
}

/** The curvature at its ends of the conic of shape number rho in a square corner, 1 by 1. */
const flatness = (rho: number): number => 0.5 * ((1 - rho) / rho) ** 2;

/**
 * A quarter's controls, each as shares of the way from its corner to its panel's edge and to the widest line.
 *
 * With `ratio` 1 the curve has the curvature of the conic of the same shape number at both ends, and passes
 * where that conic does in the middle, `rho` of the way from the middle of its ends to its corner. At rho = 1/2
 * it is that conic, a parabola, and from there the numbers 4/9, 8/27 and 28/27 come. `ratio` is the curvature
 * wanted at the widest line over the conic's own. The more of it, the shorter the upright handle k:
 * `1 / k^2 = (1 - ratio) / handle^2 + ratio / h^2`, with h the handle at 1. For every shape number a rail may
 * have and every ratio from 1/2 up, the controls turn one way only, so the curve does too.
 */
function quarter(rho: number, ratio: number): readonly (readonly [number, number])[] {
  const h = (4 * rho) / 9;
  const k = 1 / Math.sqrt((1 - ratio) / CURVES.handle ** 2 + ratio / h ** 2);
  const q = (8 * (1 - rho) ** 2) / 27;
  const p = 3 * flatness(rho) * ratio * k * k;
  const n = 1 - (28 * rho) / 27;
  return [
    [1, 0],
    [1 - h, 0],
    [n - p, q],
    [p, n - q],
    [0, 1 - k],
    [0, 1],
  ];
}

/** The section at the share s of the half outline, from the nose. */
export function sectionsOf(src: SectionSource): (s: number) => RailSection {
  const p = planPoint();
  const d = new Float64Array(3);
  const at = (name: keyof RailCurves, x: number): number => {
    src.rail[name](x, d);
    return d[0]!;
  };
  /** A panel's side of the section, `width` in from the outline: its edge, and its slope carried on to the outline. */
  const side = (which: PanelName, width: number) => {
    src.heights[which](p.x - width * p.ty, p.y + width * p.tx, d);
    const edge = d[0]!;
    return { width, edge, corner: edge + width * (d[1]! * p.ty - d[2]! * p.tx) };
  };
  return (s) => {
    const l = s * src.plan.length;
    src.plan.at(l, p);
    const { x } = p;
    const room = src.room(l);
    const deck = side('deck', narrowed(at('band', x), room));
    const bottom = side('bottom', narrowed(at('tuck', x), room));
    if (!(deck.edge > bottom.edge && deck.corner > bottom.corner))
      throw new Refused(
        'heights',
        `The deck and the bottom meet at the rail ${placeOf(x)}. Make the board thicker there, or the rail narrower.`,
        x,
      );
    const widest = bottom.corner + at('apex', x) * (deck.corner - bottom.corner);
    const halves = [
      { ...deck, rho: at('hardness', x), drop: widest - deck.corner },
      { ...bottom, rho: at('tuckShape', x), drop: widest - bottom.corner },
    ] as const;
    // the curvature each quarter would have at the widest line by itself; both get the mean
    const own = halves.map((h) => (flatness(h.rho) * h.width) / h.drop ** 2);
    const shared = 0.5 * (own[0]! + own[1]!);
    const controls = new Float64Array(2 * ACROSS.count);
    halves.forEach((h, side) =>
      quarter(h.rho, shared / own[side]!).forEach(([a, b], i) => {
        const j = side === 0 ? i : 2 * WIDEST - i;
        controls[2 * j] = a * h.width;
        controls[2 * j + 1] = h.corner + a * (h.edge - h.corner) + b * h.drop;
      }),
    );
    return { x, y: p.y, nx: -p.ty, ny: p.tx, controls };
  };
}
