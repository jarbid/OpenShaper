// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Straight channels in the bottom (docs/design/core-channels.md, and rule 11 of core-design.md, 2.1): where the lines of
 * a set run, and how deep it is between them. A closed form, like the contours of heights.ts. It stands beside the
 * bottom's height and not in it, for the rail, the deck and the bottom in front of a set are those of the board without.
 */
import { CURVES_LIMITS } from '../clean/budget';
import { alongBoard, rangeOf, readerOf } from './curve';
import type { HeightAt } from './heights';
import type { LineWidth } from './line-width';
import { atLeast, mm, placeOf, Refused } from './refuse';
import { amountAt, runOf } from './run';
import type { Contour, CurvesBoard } from './types';

/** The stored set. */
export type ChannelSet = Extract<Contour, { readonly kind: 'channels' }>;

/** A line of a set, straight in plan. */
export interface ChannelLine {
  /** How far out from the stringer it is at the tail, cm, and how much further for each cm along the board. */
  readonly out: number;
  readonly slope: number;
  /** An edge of a channel. The others are where a wall turns into the floor. */
  readonly lip: boolean;
}

export const outAt = ({ out, slope }: ChannelLine, x: number): number => out + slope * x;

/** One face of a channel, between two of the set's lines. */
export interface ChannelFace {
  /** Which channel it is of, from the stringer out: 0 is the first. */
  readonly channel: number;
  readonly name: 'inner wall' | 'floor' | 'outer wall';
  /** The number of its inner line. Its outer one is the next. */
  readonly inner: number;
  /** Reads how much higher than the bottom it is at (x, y), and its two slopes. Past its lines it goes on as it is. */
  readonly depth: HeightAt;
}

/** The channels on one side of the stringer. The other side has their mirror. */
export interface Channels {
  /** Where they start, cm from the tail, and where they end. `null`: they run off the tail. */
  readonly start: number;
  readonly end: number | null;
  /** From the stringer out. */
  readonly lines: readonly ChannelLine[];
  readonly faces: readonly ChannelFace[];
  /** Reads the same as a face's `depth` where they are deepest, for any y: along every line that is not a lip. */
  readonly deepest: HeightAt;
}

/** How a set is made up: its lines from the stringer out, with the faces between them, and whether it runs off the tail. */
export const madeUp = ({ lines, faces, end }: Channels): string =>
  lines.map((_, i) => faces.find((f) => f.inner === i)?.name ?? '').join('|') +
  (end === null ? ' off' : '');

/** The heights of a channel's face in the bottom that it is cut from. */
export function faceIn(bottom: HeightAt, { depth }: Pick<ChannelFace, 'depth'>): HeightAt {
  const d = new Float64Array(3);
  return (x, y, out) => {
    bottom(x, y, out);
    depth(x, y, d);
    for (let k = 0; k < 3; k++) out[k] = out[k]! + d[k]!;
  };
}

/** Reads how deep a set is at (x, y), and its two slopes: nothing beside its channels. */
export function depthOf({ lines, faces }: Channels): HeightAt {
  return (x, y, out) => {
    const across = Math.abs(y);
    const face = faces.find(
      ({ inner }) => outAt(lines[inner]!, x) <= across && across <= outAt(lines[inner + 1]!, x),
    );
    if (!face) {
      out.fill(0);
      return;
    }
    face.depth(x, across, out);
    out[2] = out[2]! * Math.sign(y);
  };
}

/** One face across a channel, from its inner edge (0) to its outer one (1): where it ends, and how deep it is, as a share. */
interface Across {
  readonly name: ChannelFace['name'];
  readonly to: number;
  readonly at: (t: number) => readonly [depth: number, slope: number];
}

function acrossOf({ profile, wall }: ChannelSet): readonly Across[] {
  const outer: Across = { name: 'outer wall', to: 1, at: (t) => [(1 - t) / wall, -1 / wall] };
  if (profile === 'round')
    return [{ name: 'floor', to: 1, at: (t) => [4 * t * (1 - t), 4 - 8 * t] }];
  const rest = 1 - wall;
  if (profile === 'wedge')
    return [{ name: 'floor', to: rest, at: (t) => [t / rest, 1 / rest] }, outer];
  return [
    { name: 'inner wall', to: wall, at: (t) => [t / wall, 1 / wall] },
    { name: 'floor', to: rest, at: () => [1, 0] },
    outer,
  ];
}

/** Two of its places: where a set starts and where it ends, cm from the tail. */
const endsOf = ({ places }: ChannelSet, length: number): readonly [start: number, end: number] => [
  places[3] * length,
  places[0] * length,
];

/** The lines of a set, from the stringer out. `width`: the line width where it starts, cm. */
function linesOf(set: ChannelSet, length: number, width: number): ChannelLine[] {
  const { each, land, front, back } = set;
  const [start, end] = endsOf(set, length);
  /** All the channels and flats, in channels. */
  const room = each + (each - 1) * land;
  /** The line this far across the room. */
  const line = (across: number, lip: boolean): ChannelLine => {
    const [f, b] = [front, back].map(([i, o]) => width * (i + (across / room) * (o - i))) as [
      number,
      number,
    ];
    const slope = (f - b) / (start - end);
    return { out: b - slope * end, slope, lip };
  };
  const cuts = [0, ...acrossOf(set).map((q) => q.to)];
  const channel = (k: number): ChannelLine[] =>
    cuts.map((t, i) => line(k * (1 + land) + t, i === 0 || i === cuts.length - 1));
  // with no flat between them two channels share an edge
  return Array.from({ length: each }, (_, k) =>
    channel(k).slice(k > 0 && land === 0 ? 1 : 0),
  ).flat();
}

const refused = (message: string, at?: number): Refused => new Refused('contours', message, at);

/** What the numbers of a set must keep to by themselves. How wide its channels are, {@link channelsOf} sees. */
export function checkChannels(c: ChannelSet, length: number): void {
  const { each, front, back, land, profile, wall, places } = c;
  const { each: most, face } = CURVES_LIMITS.channels;
  if (![each, ...front, ...back, land, wall, ...places].every(Number.isFinite))
    throw refused('The channels have a number that is missing.');
  if (!(Number.isInteger(each) && each >= 1 && each <= most))
    throw refused(`There can be 1 to ${most} channels on each side of the stringer.`);
  if (!(land >= 0))
    throw refused('The channels lie over each other. Leave a flat between them, or none.');
  // a wedge has one wall and a flat floor two, and there is a floor beside them
  const walls = { round: 0, wedge: 1, flat: 2 }[profile];
  if (walls > 0 && !(atLeast(wall, face) && atLeast(1 - walls * wall, face)))
    throw refused(
      `The walls of the channels are too narrow or too wide. A wall and the floor each take at least ${face} of a channel.`,
    );
  const [begin, full, fade, end] = places;
  if (!(0 <= begin && begin <= full && full <= fade && fade <= end && end <= 1))
    throw refused(
      'The channels have their places out of order. From tail to nose: where they end, are fully deep, begin to fade and start.',
    );
  if (fade === 1) throw refused('Channels can run off the tail, not the nose.', length);
  const least = CURVES_LIMITS.contour.fade;
  if (!atLeast((end - fade) * length, least))
    throw refused(
      `The channels come in too suddenly ${placeOf(end * length)}. Give them at least ${mm(least)}.`,
      end * length,
    );
  if (full > 0 && !atLeast((full - begin) * length, least))
    throw refused(
      `The channels close too suddenly ${placeOf(begin * length)}. Give them at least ${mm(least)}.`,
      begin * length,
    );
  const [x, value] = rangeOf(alongBoard(c.depth, length)).least;
  if (value < 0) throw refused(`The channels' depth runs under 0 ${placeOf(x)}.`, x);
}

/** At both ends the lines are in order, and the channels and their flats are wide enough. */
function checkWidths(set: ChannelSet, length: number, width: number): void {
  const { stringer, wide, flat } = CURVES_LIMITS.channels;
  const { each, land, front, back } = set;
  const room = each + (each - 1) * land;
  const [start, end] = endsOf(set, length);
  const last = set.places[1] === 0 ? 'at the tail' : 'where they end';
  for (const [[inner, outer], x, there] of [
    [front, start, 'where they start'],
    [back, end, last],
  ] as const) {
    if (!(atLeast(inner * width, stringer) && inner < outer))
      throw refused(
        `The channels' lines are out of order ${there}. The inner one lies between the stringer and the outer one, at least ${mm(stringer)} out.`,
        x,
      );
    const one = ((outer - inner) * width) / room;
    if (!atLeast(one, wide))
      throw refused(
        `The channels are only ${mm(one)} wide ${there}. They need at least ${mm(wide)}. Take fewer of them, or spread their lines.`,
        x,
      );
    if (each > 1 && land > 0 && !atLeast(land * one, flat))
      throw refused(
        `The flats between the channels are only ${mm(land * one)} wide ${there}. They need at least ${mm(flat)}, or none at all.`,
        x,
      );
  }
}

/** The channels of a board whose line width is `lineWidth`. `null`: it has none. */
export function channelsOf(
  { contours, length }: Pick<CurvesBoard, 'contours' | 'length'>,
  lineWidth: LineWidth,
): Channels | null {
  const set = contours?.find((c): c is ChannelSet => c.kind === 'channels');
  if (!set) return null;
  const [start, end] = endsOf(set, length);
  const w = new Float64Array(2);
  lineWidth(start, w);
  const width = w[0]!;
  checkWidths(set, length, width);
  const lines = linesOf(set, length, width);
  const across = acrossOf(set);
  const depth = readerOf(alongBoard(set.depth, length));
  const run = runOf(set.places, length);
  const d = new Float64Array(3);
  /** How deep they are at x at their deepest, and how fast that changes along the board. */
  const deepAt = (x: number): readonly [number, number] => {
    const [there, coming] = amountAt(run, x);
    if (there === 0) return [0, 0];
    depth(x, d);
    return [d[0]! * there, d[1]! * there + d[0]! * coming];
  };
  const faces = Array.from({ length: set.each }, (_, channel) => {
    const first = channel * (across.length + (set.land === 0 ? 0 : 1));
    const [inner, outer] = [lines[first]!, lines[first + across.length]!];
    return across.map(
      ({ name, at }, i): ChannelFace => ({
        channel,
        name,
        inner: first + i,
        depth: (x, y, out) => {
          const [deep, deeper] = deepAt(x);
          // past the set's ends, where its lines may cross. Between them it is as wide as checkWidths asks
          if (deep === 0 && deeper === 0) {
            out.fill(0);
            return;
          }
          const wide = outAt(outer, x) - outAt(inner, x);
          const t = (y - outAt(inner, x)) / wide;
          const [p, slope] = at(t);
          out[0] = deep * p;
          out[1] =
            deeper * p - (deep * slope * (inner.slope + t * (outer.slope - inner.slope))) / wide;
          out[2] = (deep * slope) / wide;
        },
      }),
    );
  }).flat();
  const deepest: HeightAt = (x, _, out) => {
    [out[0], out[1], out[2]] = [...deepAt(x), 0];
  };
  return { start, end: set.places[1] === 0 ? null : end, lines, faces, deepest };
}
