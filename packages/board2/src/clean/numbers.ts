// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board's numbers as a shaper says them, read off its surface and nothing else: the widest line is the rail ring's
 * apex line, the thickness stands between the deck's and the bottom's line on the stringer. A width is that of both sides.
 *
 * Two kinds. {@link shapeNumbers} is quick and reads a step of a drag too; {@link measuredNumbers} reads a checked board
 * and integrates it.
 */
import { createScratch, curveEvalInto, isoCurve } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { DISPLAY, GUARD } from './budget';
import type { Detail } from './budget';
import type { BoardSurface, DrawnSurface, HalfOfRing, PanelOnRing } from './finish';
import { measureClean } from './measure';
import { halfNet, undersideOf } from './mesh';

/**
 * Lengths in cm; places along the board from the tail, x = 0, which the rounded tips of a swallow stop a few mm short of:
 * a board is as long as it is called.
 */
export interface ShapeNumbers {
  readonly length: number;
  /** The greatest width, and where. */
  readonly width: number;
  readonly widestAt: number;
  /** On the stringer, half way along. */
  readonly middleThickness: number;
  /** The greatest on the stringer, and where. */
  readonly thickness: number;
  readonly thickestAt: number;
  /** A foot in from the ends. */
  readonly noseWidth: number;
  readonly tailWidth: number;
}

export interface MeasuredNumbers {
  /**
   * How far the stored rocker line at each tip stands above its lowest place, as the rocker is typed: a concave does not
   * move it.
   */
  readonly noseRocker: number;
  readonly tailRocker: number;
  /** The same over a flat table under the finished underside, which a concave's edges or a rail may touch first. */
  readonly noseOnTable: number;
  readonly tailOnTable: number;
  /** cm³. */
  readonly volume: number;
  readonly centreAt: number;
  /** cm². */
  readonly planArea: number;
  readonly surfaceArea: number;
}

const FOOT = 30.48;
/** Places at which a line is looked at before the best is closed in on, and the steps of closing in. */
const PLACES = 48;
const STEPS = 32;

type Point = readonly [x: number, y: number, z: number];
type Line = (t: number) => Point;

/** The surface's line at one v, read at u; or at one u, read at v. */
function lineOf(surface: NurbsSurface, at: number, fixed: 'u' | 'v' = 'v') {
  const curve = isoCurve(surface, fixed, at);
  const scratch = createScratch({ maxDegree: 3, maxDerivs: 0 });
  const p = new Float64Array(3);
  const read: Line = (t) => {
    curveEvalInto(curve, t, 0, p, 0, scratch);
    return [p[0]!, p[1]!, p[2]!];
  };
  return { at: read, domain: curve.basis.domain };
}

/** Where `f` is greatest from `a` to `b`: looked at in {@link PLACES} places, then closed in on by golden section. */
function greatest(f: (t: number) => number, a: number, b: number): number {
  const h = (b - a) / PLACES;
  let best = a;
  let most = f(a);
  for (let i = 1; i <= PLACES; i++) {
    const v = f(a + i * h);
    if (v > most) [best, most] = [a + i * h, v];
  }
  let lo = Math.max(a, best - h);
  let hi = Math.min(b, best + h);
  const ratio = (Math.sqrt(5) - 1) / 2;
  let l = hi - ratio * (hi - lo);
  let r = lo + ratio * (hi - lo);
  let [atL, atR] = [f(l), f(r)];
  for (let i = 0; i < STEPS; i++)
    if (atL < atR) {
      [lo, l, atL] = [l, r, atR];
      r = lo + ratio * (hi - lo);
      atR = f(r);
    } else {
      [hi, r, atR] = [r, l, atL];
      l = hi - ratio * (hi - lo);
      atL = f(l);
    }
  return (lo + hi) / 2;
}

/**
 * The u between `from` and `to` at which the line is at `x`, or its y where `axis` is 1; its ends lie on two sides of it.
 * Each guess is where the chord between the two sides is at x, until none lies between them any more: along the stringer,
 * where a panel runs evenly, that is the first. A side that stays twice counts half (the Illinois rule), so that both
 * close in.
 */
function placeAt(at: Line, x: number, from: number, to: number, axis: 0 | 1 = 0): number {
  let [a, b] = [from, to];
  let [p, q] = [at(a)[axis] - x, at(b)[axis] - x];
  let stayed = 0;
  let m = a;
  for (let i = 0; i < STEPS; i++) {
    m = a + (p / (p - q)) * (b - a);
    if (!(m > a && m < b)) break;
    const off = at(m)[axis] - x;
    if (off === 0) break;
    if (off > 0 === p > 0) {
      [a, p] = [m, off];
      if (stayed === 1) q /= 2;
      stayed = 1;
    } else {
      [b, q] = [m, off];
      if (stayed === -1) p /= 2;
      stayed = -1;
    }
  }
  return Math.min(to, Math.max(from, m));
}

/** A panel's point on the stringer at a u: half way across, but beside the ends of a board whose sides differ. */
export function middleOf({ surface, right }: PanelOnRing) {
  const { at: middle, domain } = lineOf(surface, 0.5);
  const at = (u: number): Point => {
    const p = middle(u);
    if (!right || Math.abs(p[1]) < GUARD.onPlane) return p;
    const row = lineOf(surface, u, 'u').at;
    return row(placeAt(row, 0, 0, 1, 1));
  };
  return { at, domain };
}

/** A panel's line on the stringer, its height read at x. */
export function stringerOf(panel: PanelOnRing) {
  const { at, domain } = middleOf(panel);
  const [a, b] = domain;
  const [from, to] = [at(a)[0], at(b)[0]].sort((p, q) => p - q) as [number, number];
  return { from, to, height: (x: number) => at(placeAt(at, x, a, b))[2] };
}

/**
 * The point of a rail's row v on the stringer, at the nose (`end` 0) or the tail (1) of a board whose sides differ. Where
 * the outline crosses the stringer at a slant the two sides' rails meet beside it, and one of them goes over it.
 */
export const rimOf =
  (left: HalfOfRing, right: HalfOfRing, end: 0 | 1) =>
  (v: number): Point => {
    const [own, other] = [left, right].map(({ band }) => lineOf(band, v).at) as [Line, Line];
    const p = own(end);
    if (Math.abs(p[1]) < GUARD.onPlane) return p;
    const over = p[1] < 0 ? own : other;
    return over(end === 0 ? placeAt(over, 0, 0, 0.5, 1) : placeAt(over, 0, 0.5, 1, 1));
  };

/** The widest line of one side's rail: its widest point, and how far out it is at a place along the board. */
function reachOf({ band }: HalfOfRing) {
  const apex = lineOf(band, 2);
  const [a, b] = apex.domain;
  const [widestAt, widest] = apex.at(greatest((s) => apex.at(s)[1], a, b));
  // a notch or a wing may cross a place more than once: the outer crossing is the board's width there
  const line = Array.from({ length: PLACES + 1 }, (_, i) => a + ((b - a) * i) / PLACES);
  const xs = line.map((s) => apex.at(s)[0]);
  const reachAt = (x: number): number => {
    let most = 0;
    for (let i = 0; i < PLACES; i++)
      if (xs[i]! > x !== xs[i + 1]! > x)
        most = Math.max(most, apex.at(placeAt(apex.at, x, line[i]!, line[i + 1]!))[1]);
    return most;
  };
  return { widest, widestAt, reachAt };
}

/** The board's width at a place, both sides together, the greatest and where. */
export function widthsOf({ parts, start, length }: DrawnSurface) {
  const left = reachOf(parts.ring);
  if (!parts.right)
    return {
      width: 2 * left.widest,
      widestAt: left.widestAt,
      widthAt: (x: number): number => 2 * left.reachAt(x),
    };
  const right = reachOf(parts.right);
  const widthAt = (x: number): number => left.reachAt(x) + right.reachAt(x);
  const widestAt = greatest(widthAt, start, length);
  return { width: widthAt(widestAt), widestAt, widthAt };
}

/** The lowest place of the stored rocker line, what a rocker is measured up from. */
const lowestRocker = (c: BoardSurface): number =>
  c.rocker(greatest((x) => -c.rocker(x), 0, c.length));

/** What a shaper reads at a place along the board. */
export interface PlaceNumbers {
  /** Absent at the very ends, where the board is rounded off. */
  readonly width?: number;
  /** On the stringer; absent where there is none, at the ends and behind a notch. */
  readonly thickness?: number;
  /** How far the stored rocker line stands above its lowest place. */
  readonly rocker: number;
}

/** The numbers at places `xs`, cm from the tail, read as the board's own are. */
export function numbersAt(c: BoardSurface, xs: readonly number[]): PlaceNumbers[] {
  const { widthAt } = widthsOf(c);
  const deck = stringerOf(c.parts.deck);
  const bottom = stringerOf(c.parts.bottom);
  const lowest = lowestRocker(c);
  return xs.map((x) => {
    const inside = x > 0 && x < c.length;
    const onStringer = x >= Math.max(deck.from, bottom.from) && x <= Math.min(deck.to, bottom.to);
    return {
      ...(inside && { width: widthAt(x) }),
      ...(inside && onStringer && { thickness: deck.height(x) - bottom.height(x) }),
      rocker: c.rocker(x) - lowest,
    };
  });
}

export function shapeNumbers(c: DrawnSurface): ShapeNumbers {
  const { widthAt, ...widest } = widthsOf(c);
  const deck = stringerOf(c.parts.deck);
  const bottom = stringerOf(c.parts.bottom);
  const thick = (x: number): number => deck.height(x) - bottom.height(x);
  const thickest = greatest(thick, Math.max(deck.from, bottom.from), Math.min(deck.to, bottom.to));
  return {
    length: c.length,
    ...widest,
    middleThickness: thick(c.length / 2),
    thickness: thick(thickest),
    thickestAt: thickest,
    noseWidth: widthAt(c.length - FOOT),
    tailWidth: widthAt(FOOT),
  };
}

/** The lowest point of the underside's rails and panel, as closely as a drawing of `detail` is sampled. */
function lowestOf(c: BoardSurface, detail: Detail): number {
  const net = halfNet(c, detail);
  let least = Infinity;
  for (const { pos } of [net.ring, ...(net.right ? [net.right] : []), ...undersideOf(net)])
    for (let i = 2; i < pos.length; i += 3) least = Math.min(least, pos[i]!);
  return least;
}

/** `detail`: that of the drawing already made of `c`, whose points are then used again. */
export function measuredNumbers(c: BoardSurface, detail: Detail = DISPLAY): MeasuredNumbers {
  const bottom = stringerOf(c.parts.bottom);
  const stringer = bottom.height(greatest((x) => -bottom.height(x), bottom.from, bottom.to));
  const lowest = lowestRocker(c);
  // to the very tips: the surface ends a few mm short, where they are rounded
  const [nose, tail] = [c.rocker(c.length), c.rocker(0)];
  // the stringer is part of the underside, and read exactly
  const table = Math.min(stringer, lowestOf(c, detail));
  const { volume, centreX, planArea, surfaceArea } = measureClean(c);
  return {
    noseRocker: nose - lowest,
    tailRocker: tail - lowest,
    noseOnTable: nose - table,
    tailOnTable: tail - table,
    volume,
    centreAt: centreX,
    planArea,
    surfaceArea,
  };
}
