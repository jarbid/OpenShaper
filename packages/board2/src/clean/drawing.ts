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
import type { BoardSurface } from './finish';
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
  /** The cut is behind a notch: it goes round one tip and does not reach the stringer. */
  readonly tip: boolean;
}

export interface BoardDrawing {
  /** The half outline from above, `[x, y, …]` cm: from the tail's end on the stringer, round, to the nose's. */
  readonly outline: readonly number[];
  /** The stringer from the side, `[x, z, …]` cm, tail to nose: the deck's line and the bottom's. */
  readonly deck: readonly number[];
  readonly bottom: readonly number[];
  /**
   * What the bottom of a blank is cut to before a concave is planed into it, `[x, z, …]` cm: the rocker line, square at
   * the ends, where it goes straight up to the deck's line.
   */
  readonly rocker: readonly number[];
  /** The widest place of the outline. */
  readonly widest: { readonly x: number; readonly y: number };
  readonly cuts: readonly DrawnCut[];
  /** Places that have no cut: the board is in more than one piece across there. */
  readonly missed: readonly { readonly x: number; readonly name: string }[];
}

/** A curve's points and the parameter of each, `[x, y, z]` a point. */
interface Line {
  readonly points: number[];
  readonly at: number[];
}

/**
 * A cubic from `from` to `to` (either way) as straight lines within `chord` of it. Between two knots its second
 * derivative is linear, so it is greatest at an end, and a step h leaves the line at most h² / 8 times that away.
 */
function follow(curve: NurbsCurve, from: number, to: number, chord: number, out: Line): void {
  if (curve.rational) throw new Error('follow: polynomial curves only');
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  const d = new Float64Array(9);
  const [lo, hi] = [Math.min(from, to), Math.max(from, to)];
  const ends = [...new Set([lo, hi, ...curve.basis.knots.filter((k) => k > lo && k < hi)])];
  ends.sort((a, b) => (from < to ? a - b : b - a));
  const second = (t: number): number[] => {
    curveEvalInto(curve, t, 2, d, 0, sc);
    return [d[6]!, d[7]!, d[8]!];
  };
  const put = (t: number): void => {
    curveEvalInto(curve, t, 0, d, 0, sc);
    out.points.push(d[0]!, d[1]!, d[2]!);
    out.at.push(t);
  };
  if (out.at.length === 0) put(from);
  for (let k = 1; k < ends.length; k++) {
    const [a, b] = [ends[k - 1]!, ends[k]!];
    const [p, q] = [second(a + (b - a) / 4), second(b - (b - a) / 4)];
    const bend = Math.max(
      Math.hypot(...p.map((v, i) => 1.5 * v - 0.5 * q[i]!)),
      Math.hypot(...q.map((v, i) => 1.5 * v - 0.5 * p[i]!)),
    );
    const steps = Math.max(1, Math.ceil(Math.abs(b - a) * Math.sqrt(bend / (8 * chord))));
    for (let j = 1; j <= steps; j++) put(j === steps ? b : a + ((b - a) * j) / steps);
  }
}

/**
 * A height over x as straight lines within `chord` of it, `[x, z, …]` from `a` to `b`: halved until it is near at the
 * quarters and the middle. A cubic is off by a tenth more than that at most.
 */
function lineOf(height: (x: number) => number, a: number, b: number, chord: number): number[] {
  const out = [a, height(a)];
  const go = (from: number, to: number, halve: boolean): void => {
    const [z, rise] = [height(from), height(to) - height(from)];
    const off = (t: number) => Math.abs(height(from + t * (to - from)) - z - t * rise);
    if (halve || Math.max(off(0.25), off(0.5), off(0.75)) > chord / 2) {
      const middle = (from + to) / 2;
      go(from, middle, false);
      go(middle, to, false);
    } else out.push(to, height(to));
  };
  // halved once whatever it reads, so that no line of points decides alone
  go(a, b, true);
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

/** The drawing of `c`; `every`: cuts that far apart, cm, in place of the usual ones. */
export function drawBoard(c: BoardSurface, every?: number): BoardDrawing {
  const { ring, deck, bottom } = c.parts;
  // the ring's s runs from the nose to the tail; its row 2 is the rail's widest line
  const apex = isoCurve(ring.band, 'v', 2);
  const round: Line = { points: [], at: [] };
  follow(apex, 1, 0, DRAWING.chord, round);
  const widest = widestOf(apex, round);
  // the stringer: round the tail's end, along the panel's middle row, round the nose's end
  const side = (panel: typeof deck, edge: 1 | 3): number[] => {
    const line: Line = { points: [], at: [] };
    follow(isoCurve(ring.band, 'u', 1), 2, edge, DRAWING.chord, line);
    const along = isoCurve(panel.surface, 'v', 0.5);
    const [a, b] = curveDomain(along);
    const rest: Line = { points: [], at: [] };
    follow(along, b, a, DRAWING.chord, rest);
    follow(isoCurve(ring.band, 'u', 0), edge, 2, DRAWING.chord, rest);
    line.points.push(...rest.points);
    return flat(line, 2);
  };
  const sides = { deck: side(deck, 1), bottom: side(bottom, 3) };
  const ends = [sides.deck.slice(0, 2), sides.deck.slice(-2)] as const;
  const rocker = lineOf(c.rocker, ends[0][0]!, ends[1][0]!, DRAWING.chord);
  const cuts: DrawnCut[] = [];
  const missed: { x: number; name: string }[] = [];
  for (const { x, name } of placesOf(c.length, widest.x, every)) {
    try {
      const line = traceClean(c, x, DRAWING.chord);
      const tip = line[0]! > DRAWING.chord;
      const base = tip
        ? Math.min(...line.filter((_, i) => i % 2 === 1))
        : heightAt(sides.bottom, x);
      cuts.push({ x, name, base, line, tip });
    } catch {
      missed.push({ x, name });
    }
  }
  return {
    outline: flat(round, 1),
    ...sides,
    rocker: [...ends[0], ...rocker, ...ends[1]],
    widest,
    cuts,
    missed,
  };
}
