// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail's section at a place of the outline (docs/design/core-design.md, 2.1, rules 6 to 8).
 *
 * It stands square to the outline, so it is flat: a point of it is a distance in from the outline and a height.
 * Two quarters make it. The upper leaves the deck along the deck's own slope and comes down to the widest line,
 * where it is upright; the lower goes on from there to the bottom. Each is a cubic curve of three equal spans,
 * so six controls, written down in closed form from its ends, the corner where its two tangents meet and its
 * shape number. Both have the same curvature at the widest line, and neither can go hollow.
 *
 * With a hard edge a quarter starts at an angle to its panel, and its shape number goes over to the edge's own. What
 * that changes is kept beside the smooth section, so that the panels never see it (edges.ts).
 */
import { clampedBasis } from '@openshaper/geom';
import type { ClampedBasis } from '@openshaper/geom';
import { CURVES } from '../clean/budget';
import { alongBoard, readerOf } from './curve';
import type { HeightAt, PanelName } from './heights';
import type { PlanPoint } from './outline';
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
  /** What its hard edges add to them, or `null` where it has none. */
  readonly change: Float64Array | null;
}

/** A place of the outline, and the room a rail has there, cm (room.ts). */
export interface RailPlace extends Readonly<PlanPoint> {
  readonly room: number;
}

/** The rail's five numbers at one place, as they are asked for: before the room takes from the two widths. */
export type RailNumbers = Readonly<Record<keyof RailCurves, number>>;

/** What the rail is asked to be at one place. */
export interface RailAsked extends RailNumbers {
  /** The share of the room that its width on the deck side may take. */
  readonly share: number;
  /** How hard its join with each panel is, 0 to 1. */
  readonly hard: Readonly<Record<PanelName, number>>;
}

/** What the sections of a board are made from. */
export interface SectionSource {
  /** The outline at the share s of its length. */
  readonly place: (s: number) => RailPlace;
  readonly heights: Readonly<Record<PanelName, HeightAt>>;
  /** The rail there, x cm from the tail. */
  readonly rail: (s: number, x: number) => RailAsked;
}

/** The rail's five stored curves, read at x. */
export function railOf(rail: RailCurves, length: number): (x: number) => RailNumbers {
  const d = new Float64Array(3);
  const read = (name: keyof RailCurves): ((x: number) => number) => {
    const curve = readerOf(alongBoard(rail[name], length));
    return (x) => {
      curve(x, d);
      return d[0]!;
    };
  };
  const at = {
    band: read('band'),
    hardness: read('hardness'),
    tuck: read('tuck'),
    tuckShape: read('tuckShape'),
    apex: read('apex'),
  };
  return (x) => ({
    band: at.band(x),
    hardness: at.hardness(x),
    tuck: at.tuck(x),
    tuckShape: at.tuckShape(x),
    apex: at.apex(x),
  });
}

/** What a quarter of the section is drawn from: distances in from the outline, and heights. */
export interface Quarter {
  /** Its panel's edge. */
  readonly width: number;
  readonly edge: number;
  /** Where the slope it starts along meets the upright at the outline. */
  readonly corner: number;
  /** The widest line's height. */
  readonly widest: number;
  /** Its shape number. */
  readonly rho: number;
}

/** The curvature at its ends of the conic of shape number rho in a square corner, 1 by 1. */
const flatness = (rho: number): number => 0.5 * ((1 - rho) / rho) ** 2;
/** The curvature a quarter would have at the widest line by itself, 1/cm. */
const ownOf = (q: Quarter): number => (flatness(q.rho) * q.width) / (q.widest - q.corner) ** 2;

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
function sharesOf(rho: number, ratio: number): readonly (readonly [number, number])[] {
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

/** A quarter's controls from its panel's edge to the widest line, with this curvature there. */
const controlsOf = (q: Quarter, curvature: number): [inward: number, height: number][] =>
  sharesOf(q.rho, curvature / ownOf(q)).map(([a, b]) => [
    a * q.width,
    q.corner + a * (q.edge - q.corner) + b * (q.widest - q.corner),
  ]);

/** A quarter that starts at a hard edge of strength `h` in place of its panel's slope (rule 8). */
export function hardened(q: Quarter, h: number): Quarter {
  const { up, shape } = CURVES.edge;
  const height = up * (q.widest - q.corner);
  const angleTo = (z: number): number => Math.atan((z - q.edge) / q.width);
  const smooth = angleTo(q.corner);
  const angle = smooth + h * (angleTo(q.corner + height) - smooth);
  const corner = q.edge + q.width * Math.tan(angle);
  return { ...q, corner, rho: q.rho + ((corner - q.corner) / height) * (shape - q.rho) };
}

/** The section at the share s of the half outline, from the nose. */
export function sectionsOf(src: SectionSource): (s: number) => RailSection {
  const d = new Float64Array(3);
  /** A panel's side of the section, `width` in from the outline: its edge, and its slope carried on to the outline. */
  const side = (p: RailPlace, which: PanelName, width: number) => {
    src.heights[which](p.x - width * p.ty, p.y + width * p.tx, d);
    const edge = d[0]!;
    return { width, edge, corner: edge + width * (d[1]! * p.ty - d[2]! * p.tx) };
  };
  return (s) => {
    const p = src.place(s);
    const { x, room } = p;
    const rail = src.rail(s, x);
    const deck = side(p, 'deck', narrowed(rail.band, room, rail.share));
    const bottom = side(p, 'bottom', narrowed(rail.tuck, room));
    if (!(deck.edge > bottom.edge && deck.corner > bottom.corner))
      throw new Refused(
        'heights',
        `The deck and the bottom meet at the rail ${placeOf(x)}. Make the deck flatter there, or the board thicker.`,
        x,
      );
    const widest = bottom.corner + rail.apex * (deck.corner - bottom.corner);
    const upper: Quarter = { ...deck, widest, rho: rail.hardness };
    const lower: Quarter = { ...bottom, widest, rho: rail.tuckShape };
    // both get the mean of what each would have by itself, and keep it with a hard edge
    const curvature = 0.5 * (ownOf(upper) + ownOf(lower));
    const controls = new Float64Array(2 * ACROSS.count);
    const change = new Float64Array(2 * ACROSS.count);
    for (const [which, q] of [
      ['deck', upper],
      ['bottom', lower],
    ] as const) {
      const row = (i: number): number => 2 * (which === 'deck' ? i : 2 * WIDEST - i);
      const smooth = controlsOf(q, curvature);
      smooth.forEach((c, i) => controls.set(c, row(i)));
      if (rail.hard[which] === 0) continue;
      const edged = controlsOf(hardened(q, rail.hard[which]), curvature);
      // the first and the last are the panel's edge and the widest line: they stay
      for (let i = 1; i < WIDEST; i++)
        change.set([edged[i]![0] - smooth[i]![0], edged[i]![1] - smooth[i]![1]], row(i));
    }
    return {
      x,
      y: p.y,
      nx: -p.ty,
      ny: p.tx,
      controls,
      change: rail.hard.deck === 0 && rail.hard.bottom === 0 ? null : change,
    };
  };
}
