// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The lines of a board for paper and for a cutter (docs/design/curves-exports.md), read off its finished surface: the
 * outline from above, the deck and the bottom along the stringer, and cuts across. Every point is a point of the
 * surface, and the straight line between two of them is within `DRAWING.chord` of it. The rocker a blank is cut to is
 * the board's own line, as near.
 */
import {
  createScratch,
  curveDomain,
  curveEvalInto,
  isoCurve,
  type NurbsCurve,
} from '@openshaper/geom';
import { DRAWING } from './budget';
import type { BoardSurface, HalfOfRing, RingAndPanels } from './finish';
import { middleOf, rimOf, widthsOf } from './numbers';
import { placesOn } from './places';
import { traceClean } from './section';

const INCH = 2.54;
/** The places a shaper usually reads, in from the tail and from the nose, inches. */
const USUAL = [6, 12, 24] as const;
/** Halvings of a bracket when the widest point is looked for: the parameter is then exact to rounding. */
const BISECTIONS = 50;

export interface DrawnCut {
  /** cm from the tail. */
  readonly x: number;
  /** What a shaper calls the place; empty for one of the evenly spaced. */
  readonly name: string;
  /** The bottom's height on the stringer there, cm. Behind a notch, where there is none: the cut's lowest point. */
  readonly base: number;
  /**
   * Half of the cut, `[y, z, …]` cm: from the bottom's stringer point round the rail to the deck's. Behind a notch it
   * is the loop round one tip of the tail.
   */
  readonly line: readonly number[];
  /** The right half where the sides differ, y outward too. Where only one side reaches there the other's is empty. */
  readonly right?: readonly number[];
  /** The cut is behind a notch: it goes round one tip and does not reach the stringer. */
  readonly tip: boolean;
}

export interface BoardDrawing {
  /** The half outline from above, `[x, y, …]` cm: from the tail's end on the stringer, round, to the nose's. */
  readonly outline: readonly number[];
  /** The right side's, where it differs, y outward too. */
  readonly right?: readonly number[];
  /** The edges of the channels on the left half from above, `[x, y, x, y]` cm. The right half has their mirrors. */
  readonly lips?: readonly (readonly number[])[];
  /** The stringer from the side, `[x, z, …]` cm, tail to nose: the deck's line and the bottom's. */
  readonly deck: readonly number[];
  readonly bottom: readonly number[];
  /**
   * What the bottom of a blank is cut to before a concave is planed into it, `[x, z, …]` cm: the rocker line, square at
   * the ends, where it goes straight up to the deck's line.
   */
  readonly rocker: readonly number[];
  /** The widest place, and half the width there. */
  readonly widest: { readonly x: number; readonly y: number };
  readonly cuts: readonly DrawnCut[];
  /** Places that have no cut: the board is in more than one piece across there. */
  readonly missed: readonly { readonly x: number; readonly name: string }[];
}

/** Where the pieces of a basis meet. */
const knotsOf = (basis: { readonly knots: ArrayLike<number> }): number[] => [
  ...new Set(Array.from(basis.knots)),
];

/** A curve's points and the parameter of each, `[x, y, z]` a point. */
interface Line {
  readonly points: number[];
  readonly at: number[];
}

/** A cubic from `from` to `to` (either way) as straight lines within `chord` of it. */
function follow(curve: NurbsCurve, from: number, to: number, chord: number, out: Line): void {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 0 });
  const d = new Float64Array(3);
  const [lo, hi] = [Math.min(from, to), Math.max(from, to)];
  const inner = curve.basis.knots.filter((k) => k > lo && k < hi);
  const places = placesOn([...new Set([lo, ...inner, hi])], [curve], chord);
  if (from > to) places.reverse();
  // a line that goes on has its first point already
  for (const t of out.at.length === 0 ? places : places.slice(1)) {
    curveEvalInto(curve, t, 0, d, 0, sc);
    out.points.push(d[0]!, d[1]!, d[2]!);
    out.at.push(t);
  }
}

/**
 * What `point` draws from the side through `places`, one after the other, as straight lines within `chord` of it,
 * `[x, z, …]`: halved until it is near at the quarters and the middle. A cubic is off by a tenth more than that at most.
 */
function lineOf(
  point: (t: number) => readonly [x: number, y: number, z: number],
  places: readonly number[],
  chord: number,
): number[] {
  const [x0, , z0] = point(places[0]!);
  const out = [x0, z0];
  const go = (from: number, to: number): void => {
    const [[x, , z], [nextX, , nextZ]] = [point(from), point(to)];
    const off = (t: number): number => {
      const p = point(from + t * (to - from));
      return Math.hypot(p[0] - x - t * (nextX - x), p[2] - z - t * (nextZ - z));
    };
    if (Math.max(off(0.25), off(0.5), off(0.75)) > chord / 2) {
      const middle = (from + to) / 2;
      go(from, middle);
      go(middle, to);
    } else out.push(nextX, nextZ);
  };
  places.slice(1).forEach((to, i) => go(places[i]!, to));
  return out;
}

/** Two of a point's three numbers, a point after the other, leaving out one that repeats the one before. */
function flat({ points }: Line, second: 1 | 2): number[] {
  const out: number[] = [];
  for (let i = 0; i < points.length; i += 3) {
    const [a, b] = [points[i]!, points[i + second]!];
    if (a !== out[out.length - 2] || b !== out[out.length - 1]) out.push(a, b);
  }
  return out;
}

/** The outline's widest point: the vertex that is widest, moved to where the line runs along the board. */
function widestOf(apex: NurbsCurve, { points, at }: Line): { x: number; y: number } {
  let best = 0;
  for (let i = 1; i < at.length; i++) if (points[3 * i + 1]! > points[3 * best + 1]!) best = i;
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(6);
  const [a, b] = [at[Math.max(0, best - 1)]!, at[Math.min(at.length - 1, best + 1)]!];
  let [lo, hi] = [Math.min(a, b), Math.max(a, b)];
  for (let r = 0; r < BISECTIONS; r++) {
    const m = (lo + hi) / 2;
    curveEvalInto(apex, m, 1, d, 0, sc);
    if (d[4]! > 0) lo = m;
    else hi = m;
  }
  curveEvalInto(apex, lo, 0, d, 0, sc);
  return d[1]! >= points[3 * best + 1]!
    ? { x: d[0]!, y: d[1]! }
    : { x: points[3 * best]!, y: points[3 * best + 1]! };
}

/** The height of a line `[x, z, …]` that runs from tail to nose, at x; its end's beyond them. */
export function heightAt(line: readonly number[], x: number): number {
  let i = 0;
  while (i + 4 < line.length && line[i + 2]! < x) i += 2;
  const [a, za, b, zb] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!];
  const t = b > a ? Math.min(1, Math.max(0, (x - a) / (b - a))) : 0;
  return za + t * (zb - za);
}

/** The places to cut, tail to nose: the usual ones, or one every `every` cm from the tail. */
export function placesOf(length: number, widest: number, every: number | undefined) {
  const asked =
    every === undefined
      ? [
          ...USUAL.map((n) => ({ x: n * INCH, name: `Tail ${n} in` })),
          ...USUAL.map((n) => ({ x: length - n * INCH, name: `Nose ${n} in` })),
          { x: length / 2, name: 'Middle' },
          { x: widest, name: 'Widest' },
        ]
      : Array.from({ length: Math.floor(length / every) }, (_, i) => ({
          x: (i + 1) * every,
          name: '',
        }));
  const places: { x: number; name: string }[] = [];
  for (const p of asked
    .filter((q) => q.x > DRAWING.samePlace && q.x < length - DRAWING.samePlace)
    .sort((a, b) => a.x - b.x)) {
    const last = places[places.length - 1];
    if (last && p.x - last.x < DRAWING.samePlace)
      last.name = [last.name, p.name].filter(Boolean).join(', ');
    else places.push(p);
  }
  return places;
}

/** The stringer from the side: round the tail's end from the widest line, along a panel, round the nose's end. */
function sideLine({ ring, right, ...panels }: RingAndPanels, which: 'deck' | 'bottom'): number[] {
  const panel = panels[which];
  const edge = which === 'deck' ? 1 : 3;
  if (right) {
    const rows = knotsOf(ring.band.v).filter((v) => (v - 2) * (v - edge) <= 0);
    const inward = which === 'deck' ? rows.reverse() : rows;
    return [
      ...lineOf(rimOf(ring, right, 1), inward, DRAWING.chord),
      ...lineOf(middleOf(panel).at, knotsOf(panel.surface.u).reverse(), DRAWING.chord),
      ...lineOf(rimOf(ring, right, 0), inward.slice().reverse(), DRAWING.chord),
    ];
  }
  const line: Line = { points: [], at: [] };
  follow(isoCurve(ring.band, 'u', 1), 2, edge, DRAWING.chord, line);
  const along = isoCurve(panel.surface, 'v', 0.5);
  const [a, b] = curveDomain(along);
  const rest: Line = { points: [], at: [] };
  follow(along, b, a, DRAWING.chord, rest);
  follow(isoCurve(ring.band, 'u', 0), edge, 2, DRAWING.chord, rest);
  line.points.push(...rest.points);
  return flat(line, 2);
}

/** The drawing of `c`; `every`: cuts that far apart, cm, in place of the usual ones. */
export function drawBoard(c: BoardSurface, every?: number): BoardDrawing {
  const { ring, right, channels } = c.parts;
  /** One side's widest line from above, the ring's row 2: its s runs from the nose to the tail. */
  const roundOf = ({ band }: HalfOfRing) => {
    const apex = isoCurve(band, 'v', 2);
    const line: Line = { points: [], at: [] };
    follow(apex, 1, 0, DRAWING.chord, line);
    return { outline: flat(line, 1), widest: () => widestOf(apex, line) };
  };
  const left = roundOf(ring);
  const both = right && widthsOf(c);
  const widest = both ? { x: both.widestAt, y: both.width / 2 } : left.widest();
  const sides = { deck: sideLine(c.parts, 'deck'), bottom: sideLine(c.parts, 'bottom') };
  const ends = [sides.deck.slice(0, 2), sides.deck.slice(-2)] as const;
  const [from, to] = [ends[0][0]!, ends[1][0]!];
  // halved once whatever it reads, so that no line of points decides alone
  const rocker = lineOf((x) => [x, 0, c.rocker(x)], [from, (from + to) / 2, to], DRAWING.chord);
  const cuts: DrawnCut[] = [];
  const missed: { x: number; name: string }[] = [];
  for (const { x, name } of placesOf(c.length, widest.x, every)) {
    try {
      const line = traceClean(c, x, DRAWING.chord);
      const other = right && traceClean(c, x, DRAWING.chord, true);
      const drawn = [line, other ?? []].filter((half) => half.length > 0);
      const tip = drawn.every((half) => half[0]! > DRAWING.chord);
      const base = tip
        ? Math.min(...drawn.flat().filter((_, i) => i % 2 === 1))
        : heightAt(sides.bottom, x);
      cuts.push({ x, name, base, line, ...(other && { right: other }), tip });
    } catch {
      missed.push({ x, name });
    }
  }
  return {
    outline: left.outline,
    ...(right && { right: roundOf(right).outline }),
    ...(channels && { lips: channels.lips }),
    ...sides,
    rocker: [...ends[0], ...rocker, ...ends[1]],
    widest,
    cuts,
    missed,
  };
}
