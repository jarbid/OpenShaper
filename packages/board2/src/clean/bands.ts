// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rail bands (docs/design/rail-bands.md, "On the new engine"): the flats a shaper planes into the squared blank before
 * blending the rail, at places along the board.
 *
 * All in one cross-section, `[y, z]` cm: y out from the stringer, z up. A flat at `angle` off the deck has the outward
 * normal (sin, cos), one off the bottom (sin, -cos), and it lies on the section's outermost point that way. So it is
 * the tangent where the section is round, goes through a hard edge, bridges a hollow, and never cuts into the board.
 */
import { BANDS, DRAWING } from './budget';
import { placesOf } from './drawing';
import type { BoardSurface } from './finish';
import { shapeNumbers } from './numbers';
import { traceClean } from './section';

const MOST_BANDS = 6;

/** The shaper's own marks, cm, as they read at the widest place; elsewhere they go with the thickness there. */
export interface HandMarks {
  /** Band 1's mark on the rail, as a share of the blank's thickness up from its bottom corner. */
  readonly rail: number;
  /** In from the deck corner, a mark a band, each further in than the one before. */
  readonly deck: readonly number[];
  /** The tuck: up from and in from the bottom corner. */
  readonly tuckUp: number;
  readonly tuckIn: number;
}

export interface BandsAsk {
  /** How many flats on the deck side. */
  readonly bands: number;
  /**
   * The deck side's angles: those that leave the least foam, or each half the one before (45, 22.5, 11.25); or the
   * shaper's own marks, tuck and all.
   */
  readonly by: 'least' | 'ladder' | HandMarks;
  /** The tuck's angle off the bottom, degrees; not read with marks by hand. */
  readonly tuck: number;
  /** Places so far apart, cm; without it, those a shaper usually reads. */
  readonly every?: number;
  /** Nothing is set out nearer to an end than this, cm. */
  readonly ends: number;
}

export type Spot = readonly [y: number, z: number];

export interface Flat {
  /** Degrees off the deck, or for the tuck off the bottom. */
  readonly angle: number;
  /** The line of the cut, from its rail's end to its other. */
  readonly from: Spot;
  readonly to: Spot;
  /** Band 1 and the tuck: the mark on the rail, up from the blank's bottom corner. */
  readonly up?: number;
  /** A later band: its rail's end, measured along the flat before it from that one's mark on the deck. */
  readonly along?: number;
  /** The other mark, in from the corner: of the deck, or for the tuck of the bottom. */
  readonly in: number;
  /** By marks by hand only: how far the cut goes into the finished board, cm. */
  readonly into?: number;
}

export interface BandPlace {
  /** cm from the tail. */
  readonly x: number;
  /** What a shaper calls it; empty for one of the evenly spaced. */
  readonly name: string;
  /** The squared blank there: its side, its deck and its bottom. */
  readonly side: number;
  readonly top: number;
  readonly bottom: number;
  /** The finished half section, `[y, z, …]`, from the bottom's stringer point round the rail to the deck's. */
  readonly line: readonly number[];
  /** The deck side's flats, in the order they are cut. */
  readonly flats: readonly Flat[];
  /** The tuck, cut last; absent where the edge is left square. */
  readonly tuck?: Flat;
}

export interface BandPlan {
  readonly places: readonly BandPlace[];
  /** Places with no marks, and why. */
  readonly skipped: readonly { readonly x: number; readonly name: string; readonly why: string }[];
  /** The widest place: that of the picture, and where marks by hand are as typed. */
  readonly widest: BandPlace | null;
}

/** A half section ready to be asked where a flat of any direction lies on it. */
export interface Blank {
  readonly line: readonly number[];
  readonly side: number;
  readonly top: number;
  readonly bottom: number;
}

export function blankOf(line: readonly number[]): Blank {
  let side = -Infinity;
  let top = -Infinity;
  for (let i = 0; i < line.length; i += 2) {
    side = Math.max(side, line[i]!);
    top = Math.max(top, line[i + 1]!);
  }
  let bottom = Infinity;
  for (let i = 0; i < line.length; i += 2)
    if (line[i]! >= (1 - BANDS.railPart) * side) bottom = Math.min(bottom, line[i + 1]!);
  return { line, side, top, bottom };
}

/** A line `ny·y + nz·z = h`, the outward side being that of (ny, nz). */
interface Plane {
  readonly ny: number;
  readonly nz: number;
  readonly h: number;
}

const RADIANS = Math.PI / 180;

/** The flat of the direction (ny, nz) on the section, and the index of the point it lies on. */
function lay({ line }: Blank, ny: number, nz: number): Plane & { readonly at: number } {
  let h = -Infinity;
  let at = 0;
  for (let i = 0; i < line.length; i += 2) {
    const d = ny * line[i]! + nz * line[i + 1]!;
    if (d > h) [h, at] = [d, i / 2];
  }
  return { ny, nz, h, at };
}
const deckFlat = (b: Blank, angle: number) =>
  lay(b, Math.sin(angle * RADIANS), Math.cos(angle * RADIANS));

function meet(a: Plane, b: Plane): Spot {
  const det = a.ny * b.nz - a.nz * b.ny;
  return [(a.h * b.nz - a.nz * b.h) / det, (a.ny * b.h - a.h * b.ny) / det];
}
const beyond = (p: Plane, [y, z]: Spot): number => p.ny * y + p.nz * z - p.h;
const apart = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Each angle half the one before. */
const ladder = (bands: number): number[] => Array.from({ length: bands }, (_, i) => 45 / 2 ** i);

/**
 * The `bands` angles, rail inward, that leave the least foam on this section: the shortest way over a half-degree grid
 * from the side of the blank to its deck. The foam left between two flats depends on those two alone, so this is solved
 * whole, not climbed to.
 */
export function leastFoam(blank: Blank, bands: number): number[] {
  const { least, most, step } = BANDS.angles;
  const count = Math.round((most - least) / step);
  const angles = Array.from({ length: count + 1 }, (_, i) => most - i * step);
  const { line } = blank;
  // twice the area from the origin to the section's run, up to each point
  const swept = new Float64Array(line.length / 2);
  for (let i = 1; i < swept.length; i++)
    swept[i] =
      swept[i - 1]! + line[2 * i - 2]! * line[2 * i + 1]! - line[2 * i - 1]! * line[2 * i]!;
  type Laid = ReturnType<typeof lay>;
  /** Twice the foam between the section and two flats that follow each other. */
  const foam = (a: Laid, b: Laid): number => {
    const [y, z] = meet(a, b);
    const cross = (i: number): number => line[2 * i]! * z - line[2 * i + 1]! * y;
    return cross(a.at) - cross(b.at) - (swept[b.at]! - swept[a.at]!);
  };
  const laid = angles.map((a) => deckFlat(blank, a));
  const [side, deck] = [lay(blank, 1, 0), lay(blank, 0, 1)];
  const gap = Math.round(BANDS.apart / step);
  let cost = laid.map((p) => foam(side, p));
  const before: number[][] = [];
  for (let k = 1; k < bands; k++) {
    const from = new Array<number>(laid.length).fill(-1);
    cost = laid.map((p, j) => {
      let best = Infinity;
      for (let i = 0; i <= j - gap; i++) {
        const c = cost[i]! + foam(laid[i]!, p);
        if (c < best) [best, from[j]] = [c, i];
      }
      return best;
    });
    before.push(from);
  }
  let end = 0;
  let best = Infinity;
  laid.forEach((p, j) => {
    const c = cost[j]! + foam(p, deck);
    if (c < best) [best, end] = [c, j];
  });
  const chosen = [end];
  for (let k = before.length - 1; k >= 0; k--) chosen.unshift(before[k]![chosen[0]!]!);
  return chosen.map((i) => angles[i]!);
}

/** The deck side's flats at `angles`; one that would take next to nothing is left out. */
function deckFlats(blank: Blank, angles: readonly number[]): Flat[] {
  const { side, top, bottom } = blank;
  const rail: Plane = { ny: 1, nz: 0, h: side };
  const deck: Plane = { ny: 0, nz: 1, h: top };
  const flats: Flat[] = [];
  let last: Plane = rail;
  let corner: Spot = [side, top];
  for (const angle of angles) {
    const plane = deckFlat(blank, angle);
    if (beyond(plane, corner) < BANDS.nothing) continue;
    const from = meet(last, plane);
    const to = meet(plane, deck);
    const first = last === rail;
    flats.push({
      angle,
      from,
      to,
      in: side - to[0],
      ...(first ? { up: from[1] - bottom } : { along: apart(corner, from) }),
    });
    last = plane;
    corner = to;
  }
  return flats;
}

function tuckFlat(blank: Blank, angle: number): Flat | undefined {
  const { side, bottom } = blank;
  const plane = lay(blank, Math.sin(angle * RADIANS), -Math.cos(angle * RADIANS));
  if (beyond(plane, [side, bottom]) < BANDS.nothing) return undefined;
  const from = meet({ ny: 1, nz: 0, h: side }, plane);
  const to = meet(plane, { ny: 0, nz: -1, h: -bottom });
  return { angle, from, to, up: from[1] - bottom, in: side - to[0] };
}

/** The flat through two marks, and how far it goes into the board. */
function throughMarks(
  blank: Blank,
  from: Spot,
  to: Spot,
  tuck: boolean,
): Pick<Flat, 'angle' | 'into'> {
  // from the rail's end to the other, the outward side is to the right for the deck and to the left for the tuck
  const [dy, dz] = [to[0] - from[0], to[1] - from[1]];
  const sign = tuck ? -1 : 1;
  const long = Math.hypot(dy, dz);
  const [ny, nz] = [(sign * dz) / long, (-sign * dy) / long];
  const into = lay(blank, ny, nz).h - (ny * from[0] + nz * from[1]);
  return {
    angle: Math.atan2(Math.abs(dz), Math.abs(dy)) / RADIANS,
    ...(into > BANDS.damage && { into }),
  };
}

/** The flats of the deck side at `angles`, rail inward, and the tuck's at `angle` off the bottom. */
export function flatsAt(blank: Blank, angles: readonly number[], angle: number) {
  const tuck = tuckFlat(blank, angle);
  return { flats: deckFlats(blank, angles), ...(tuck && { tuck }) };
}

/** The flats of marks by hand; `scale` is this place's thickness over the widest place's. */
function marked(blank: Blank, marks: HandMarks, bands: number, scale: number) {
  const { side, top, bottom } = blank;
  const up = marks.rail * (top - bottom);
  let from: Spot = [side, bottom + up];
  let corner: Spot = [side, top];
  const flats = marks.deck.slice(0, bands).map((mark, i): Flat => {
    const to: Spot = [side - mark * scale, top];
    const flat: Flat = {
      ...throughMarks(blank, from, to, false),
      from,
      to,
      in: mark * scale,
      ...(i === 0 ? { up } : { along: apart(corner, from) }),
    };
    // the next one starts half way along this cut
    from = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    corner = to;
    return flat;
  });
  const [tuckUp, tuckIn] = [marks.tuckUp * scale, marks.tuckIn * scale];
  if (!(tuckUp > 0 && tuckIn > 0)) return { flats };
  const a: Spot = [side, bottom + tuckUp];
  const b: Spot = [side - tuckIn, bottom];
  const tuck: Flat = { ...throughMarks(blank, a, b, true), from: a, to: b, up: tuckUp, in: tuckIn };
  return { flats, tuck };
}

/** What is wrong with what is asked, as a sentence; null where nothing is. */
function wrong({ bands, by, tuck }: BandsAsk): string | null {
  if (!Number.isInteger(bands) || bands < 1 || bands > MOST_BANDS)
    return `The rails take 1 to ${MOST_BANDS} bands.`;
  if (typeof by === 'string')
    return tuck > 0 && tuck < 90 ? null : 'The tuck is cut at more than 0° and less than 90°.';
  const marks = by.deck.slice(0, bands);
  if (marks.length < bands) return 'Every band needs a mark on the deck.';
  if (marks.some((mark, i) => !(mark > (marks[i - 1] ?? 0))))
    return 'Every mark on the deck is further in than the one before it.';
  return by.rail > 0 && by.rail < 1
    ? null
    : 'The mark on the rail is on the rail: 1 to 99 per cent.';
}

/** The blank and its finished section at x, on one side; a sentence where there is no one section round the rail. */
function blankAt(c: BoardSurface, x: number, right: boolean): Blank | string {
  let line: number[];
  try {
    line = traceClean(c, x, BANDS.chord, right);
  } catch {
    return 'the board is in more than one piece across there';
  }
  if (line.length === 0) return 'this side of the board does not reach there';
  return line[0]! > DRAWING.chord
    ? 'behind the notch, where each tip has two rails'
    : blankOf(line);
}

/** The flats of the left rail and of its mirror, or where the two sides differ of the one that is asked for. */
export function planBands(c: BoardSurface, ask: BandsAsk, right = false): BandPlan {
  const refusal = wrong(ask);
  if (refusal) throw new Error(refusal);
  const { widestAt } = shapeNumbers(c);
  const reference = blankAt(c, widestAt, right);
  const thickness = typeof reference === 'string' ? 0 : reference.top - reference.bottom;
  const { by, bands } = ask;
  /** Marks by hand that would cross the stringer at a place. */
  const past = (blank: Blank): string | null => {
    if (typeof by === 'string' || !(thickness > 0)) return null;
    const scale = (blank.top - blank.bottom) / thickness;
    return by.deck.slice(0, bands).every((mark) => mark * scale < blank.side)
      ? null
      : 'a mark on the deck would be past the stringer';
  };
  if (typeof reference !== 'string' && past(reference))
    throw new Error('A mark on the deck is past the stringer at the widest place.');
  const placed = (x: number, name: string, blank: Blank): BandPlace => {
    if (typeof by !== 'string') {
      const scale = thickness > 0 ? (blank.top - blank.bottom) / thickness : 1;
      return { x, name, ...blank, ...marked(blank, by, bands, scale) };
    }
    const angles = by === 'ladder' ? ladder(bands) : leastFoam(blank, bands);
    return { x, name, ...blank, ...flatsAt(blank, angles, ask.tuck) };
  };
  const places: BandPlace[] = [];
  const skipped: { x: number; name: string; why: string }[] = [];
  for (const { x, name } of placesOf(c.length, widestAt, ask.every)) {
    if (x < ask.ends || x > c.length - ask.ends) continue;
    const blank = blankAt(c, x, right);
    const why = typeof blank === 'string' ? blank : past(blank);
    if (typeof blank === 'string' || why) skipped.push({ x, name, why: why! });
    else places.push(placed(x, name, blank));
  }
  const widest = typeof reference === 'string' ? null : placed(widestAt, 'Widest', reference);
  return { places, skipped, widest };
}
