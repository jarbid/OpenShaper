// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The set of channels of a board of curves, as pure functions like those of `edits.ts`. A set is one of the board's
 * contours: its depth, its ends and whether it runs off the tail are edited as every contour's are (`bottom-edits.ts`).
 * Here is what only channels have: how many, their two lines in plan, their shape across and the flat between them. A
 * hand is held to what the engine takes (core-channels.md 8). A board may hold a set for each side: an edit is of the
 * contour it names, and keeps its side.
 */
import type { Channels } from '@openshaper/board2/core/channels';
import type { Contour, CurvesBoard } from '@openshaper/board2/core';
import { CHANNEL_SETS, evenDepth, USUAL_CHANNELS, type ChannelPresetId } from './bottom-numbers';
import { contoursIn, sameContour } from './bottom-edits';
import { hold, type CurveReader } from './edits';

export type ChannelSet = Extract<Contour, { readonly kind: 'channels' }>;
export type ChannelProfile = ChannelSet['profile'];
/** An end of the set's two lines: where it starts, or the other one, at the tail where it runs off. */
export type ChannelEnd = 'front' | 'back';
export type ChannelSide = 'inner' | 'outer';

export interface ChannelChoice {
  readonly id: ChannelPresetId;
  readonly label: string;
  readonly note: string;
}

export const CHANNEL_CHOICES: readonly ChannelChoice[] = [
  { id: 'none', label: 'None', note: 'No channels.' },
  {
    id: 'four',
    label: 'Four',
    note: 'Two straight grooves each side, out through the tail. Drive and hold.',
  },
  { id: 'six', label: 'Six', note: 'Three narrower grooves each side.' },
  { id: 'eight', label: 'Eight', note: 'Four grooves each side, over most of a wide tail.' },
];

const isSet = (c: Contour | undefined): c is ChannelSet => c?.kind === 'channels';

/** The board's first set and its number in the list of contours, or null. */
export function channelsIn(
  board: CurvesBoard,
): { readonly i: number; readonly set: ChannelSet } | null {
  const i = contoursIn(board).findIndex(isSet);
  return i < 0 ? null : { i, set: contoursIn(board)[i] as ChannelSet };
}

/** The line width where the set starts, which the shares of its lines are of, cm. */
const widthOf = (board: CurvesBoard, set: ChannelSet, r: Pick<CurveReader, 'width'>): number =>
  r.width(board.outline, board.length)(set.places[3] * board.length);

/** The channels and the flats between two lines, in channels. */
const roomOf = (each: number, land: number): number => each + (each - 1) * land;

type Limits = CurveReader['channelLimits'];
/** What a usual set is made from, beside the board. */
type Usual = Pick<CurveReader, 'width' | 'outline' | 'channelLimits' | 'planFins'>;

/** How far out a usual set begins to clear the boxes of the centre fin, cm: nothing where there is none. */
function offBoxes({ fins, length }: CurvesBoard, r: Usual): number {
  if (!fins) return 0;
  // the centre fin stands on the stringer, whatever the outline
  const boxes = r.planFins(fins, length, () => 0).flatMap((f) => (f.side === 0 ? f.boxes : []));
  return Math.max(0, ...boxes.map((b) => b.layers[0]!.figure.width / 2 + USUAL_CHANNELS.box));
}

/** How far apart the two lines are at least, cm: every channel and flat wide enough between them. */
function leastSpan(each: number, land: number, LEAST: Limits): number {
  const flat = each > 1 && land > 0 ? LEAST.flat / land : 0;
  return roomOf(each, land) * Math.max(LEAST.wide, flat);
}

/**
 * The usual set of so many, its lines turned in to leave inside the tail's corners, and all of them far enough out to
 * leave the box of a centre fin whole.
 */
function usualSet(board: CurvesBoard, id: Exclude<ChannelPresetId, 'none'>, r: Usual): ChannelSet {
  const { each, wide } = CHANNEL_SETS[id];
  const { flat, depth, places, profile, wall, inside, cornersAt, narrow } = USUAL_CHANNELS;
  const { length, outline } = board;
  const off = offBoxes(board, r);
  const inner = Math.max(USUAL_CHANNELS.inner, off);
  const outer = inner + each * wide + (each - 1) * flat;
  const corners = r.outline(outline, length).outAt(cornersAt / length);
  // off a box, the first line stays where it is all the way and the rest turns in toward it
  const span = outer - off;
  const turn = hold((corners - inside - off) / span, { min: narrow / wide, max: 1 });
  const W = r.width(outline, length)(places[3] * length);
  const first = off > 0 ? inner : Math.max(r.channelLimits.stringer, turn * inner);
  return {
    kind: 'channels',
    each,
    front: [inner / W, outer / W],
    // a tail with no corners has nothing to turn in to: its lines run straight back and out through its curve
    back:
      board.outline.parts[0] === 'rail'
        ? [inner / W, outer / W]
        : [first / W, (off + turn * span) / W],
    land: flat / wide,
    profile,
    wall,
    places,
    depth: evenDepth(depth),
  };
}

export interface ChannelRead {
  /** The choice with as many as the board has, or null where the list has none such. */
  readonly id: ChannelPresetId | null;
  /** They are that choice's own set. */
  readonly usual: boolean;
}

/** A tenth of a millimetre of depth, and a thousandth of the length or the width. */
const SAME = { depth: 0.01, share: 0.001 } as const;

export function readChannels(board: CurvesBoard, r: Usual): ChannelRead {
  const found = channelsIn(board);
  if (!found) return { id: 'none', usual: true };
  const choice = (['four', 'six', 'eight'] as const).find(
    (id) => CHANNEL_SETS[id].each === found.set.each,
  );
  if (!choice) return { id: null, usual: false };
  return { id: choice, usual: sameContour(found.set, usualSet(board, choice, r), SAME) };
}

/** The board with a usual set in the place of each it has, which keeps its side, or with none. */
export function setChannels(board: CurvesBoard, id: ChannelPresetId, r: Usual): CurvesBoard {
  const all = contoursIn(board);
  if (id === 'none') {
    if (!all.some(isSet)) return board;
    const others = all.filter((c) => !isSet(c));
    if (others.length > 0) return { ...board, contours: others };
    const { contours: _, ...rest } = board;
    return rest;
  }
  const usual = usualSet(board, id, r);
  if (!all.some(isSet)) return { ...board, contours: [...all, usual] };
  const contours = all.map((c) => {
    if (!isSet(c)) return c;
    const next = c.side ? { ...usual, side: c.side } : usual;
    return sameContour(c, next, { depth: 0, share: 0 }) ? c : next;
  });
  return contours.every((c, k) => c === all[k]) ? board : { ...board, contours };
}

/**
 * `next`, which is `was` with another tail, other fins or another size, with a usual set laid anew as that board has it.
 * A set that was changed by hand stays as it is.
 */
export function followBoard(was: CurvesBoard, next: CurvesBoard, r: Usual): CurvesBoard {
  const { id, usual } = readChannels(was, r);
  return next === was || !usual || !id || id === 'none' ? next : setChannels(next, id, r);
}

/** The board with the set that is contour `i` as `make` gives it. */
function change(board: CurvesBoard, i: number, make: (set: ChannelSet) => ChannelSet): CurvesBoard {
  const set = contoursIn(board)[i];
  if (!isSet(set)) return board;
  const next = make(set);
  if (next === set) return board;
  return { ...board, contours: contoursIn(board).map((c, k) => (k === i ? next : c)) };
}

/** One side's lines as the engine reads them, or why it cannot: its own sentence. */
export function readSet(
  board: CurvesBoard,
  set: ChannelSet,
  r: Pick<CurveReader, 'channels' | 'outAt'>,
):
  | { readonly lines: Channels; readonly refused: null }
  | { readonly lines: null; readonly refused: string } {
  try {
    return { lines: r.channels(set, board.outline, board.length), refused: null };
  } catch (e) {
    return { lines: null, refused: e instanceof Error ? e.message : String(e) };
  }
}

/** How close to where a line leaves the board its handle is put, cm. */
const LEAVES = 1e-3;

/**
 * The four points in plan of the set that is contour `i`, cm: its two lines at both ends. A line that leaves the board
 * before the tail's end has its point there, where it is seen to; `stored` is what `moveChannelPoint` then takes to
 * bring the line `out` cm there.
 */
export function channelPoints(
  board: CurvesBoard,
  i: number,
  r: Pick<CurveReader, 'channels' | 'outAt' | 'outline'>,
): readonly {
  readonly end: ChannelEnd;
  readonly side: ChannelSide;
  readonly x: number;
  readonly out: number;
  readonly stored: (out: number) => number;
}[] {
  const set = contoursIn(board)[i];
  if (!isSet(set)) return [];
  const { lines } = readSet(board, set, r);
  if (!lines) return [];
  const own = (set.side === 'right' && board.right?.outline) || board.outline;
  const outline = r.outline(own, board.length);
  const x = { front: lines.start, back: lines.end ?? 0 };
  return (['front', 'back'] as const).flatMap((end) =>
    (['inner', 'outer'] as const).map((side) => {
      const line = lines.lines.at(side === 'inner' ? 0 : -1)!;
      let at = x[end];
      if (end === 'back' && at === 0) {
        const off = (p: number): boolean => r.outAt(line, p) > outline.outAt(p / board.length);
        if (off(0)) {
          let [out, on] = [0, x.front];
          while (on - out > LEAVES) {
            const mid = (out + on) / 2;
            if (off(mid)) out = mid;
            else on = mid;
          }
          at = on;
        }
      }
      // the line is straight from its front point: what is asked for at `at` is carried on to the stored place
      const front = r.outAt(line, x.front);
      const further = at === x[end] ? 1 : (x.front - x[end]) / (x.front - at);
      return {
        end,
        side,
        x: at,
        out: r.outAt(line, at),
        stored: (out: number) => front + (out - front) * further,
      };
    }),
  );
}

/**
 * The board with one of the four points `out` cm from the stringer, held so that the lines stay in order, off the
 * stringer and far enough apart for what is between them. A line that is closer already may stay so.
 */
export function moveChannelPoint(
  board: CurvesBoard,
  i: number,
  end: ChannelEnd,
  side: ChannelSide,
  out: number,
  r: Pick<CurveReader, 'width' | 'channelLimits'>,
): CurvesBoard {
  if (!Number.isFinite(out)) return board;
  return change(board, i, (set) => {
    const LEAST = r.channelLimits;
    const W = widthOf(board, set, r);
    const [inner, outer] = set[end].map((share) => share * W) as [number, number];
    const span = Math.min(outer - inner, leastSpan(set.each, set.land, LEAST));
    const [was, range] =
      side === 'inner'
        ? [inner, { min: Math.min(inner, LEAST.stringer), max: outer - span }]
        : [outer, { min: inner + span, max: Math.max(outer, W) }];
    const to = hold(out, range);
    if (to === was) return set;
    const pair = side === 'inner' ? [to / W, set[end][1]] : [set[end][0], to / W];
    return { ...set, [end]: pair as unknown as ChannelSet['front'] };
  });
}

/** Both ends' outer lines moved out as far as `each` channels with flats of `land` need. */
function spread(
  set: ChannelSet,
  each: number,
  land: number,
  W: number,
  limits: Limits,
): ChannelSet {
  const least = leastSpan(each, land, limits) / W;
  const apart = ([inner, outer]: ChannelSet['front']): ChannelSet['front'] => [
    inner,
    Math.max(outer, inner + least),
  ];
  return { ...set, each, land, front: apart(set.front), back: apart(set.back) };
}

/** The board with so many channels to a side between the same two lines, which spread where that is too tight. */
export function setChannelCount(
  board: CurvesBoard,
  i: number,
  each: number,
  r: Pick<CurveReader, 'width' | 'channelLimits'>,
): CurvesBoard {
  if (!Number.isFinite(each)) return board;
  const to = hold(Math.round(each), { min: 1, max: r.channelLimits.each });
  return change(board, i, (set) =>
    to === set.each ? set : spread(set, to, set.land, widthOf(board, set, r), r.channelLimits),
  );
}

/** The narrowest and widest a wall may be in a profile, as a share of the channel. */
const wallRange = (
  profile: ChannelProfile,
  { face }: Limits,
): { readonly min: number; readonly max: number } => ({
  min: face,
  // a flat floor has two walls, and the floor its share
  max: (1 - face) / (profile === 'flat' ? 2 : 1),
});

export function setChannelProfile(
  board: CurvesBoard,
  i: number,
  profile: ChannelProfile,
  r: Pick<CurveReader, 'channelLimits'>,
): CurvesBoard {
  return change(board, i, (set) => {
    if (set.profile === profile) return set;
    const wall =
      profile === 'round' ? set.wall : hold(set.wall, wallRange(profile, r.channelLimits));
    return { ...set, profile, wall };
  });
}

/** An arc has no wall. */
export function setChannelWall(
  board: CurvesBoard,
  i: number,
  wall: number,
  r: Pick<CurveReader, 'channelLimits'>,
): CurvesBoard {
  if (!Number.isFinite(wall)) return board;
  return change(board, i, (set) => {
    if (set.profile === 'round') return set;
    const to = hold(wall, wallRange(set.profile, r.channelLimits));
    return to === set.wall ? set : { ...set, wall: to };
  });
}

/** How wide each channel of the set that is contour `i` is where it starts, cm, and the flat between two there. */
export function channelWidths(
  board: CurvesBoard,
  i: number,
  r: Pick<CurveReader, 'channels' | 'outAt'>,
): { readonly wide: number; readonly flat: number } | null {
  const set = contoursIn(board)[i];
  if (!isSet(set)) return null;
  const { lines } = readSet(board, set, r);
  if (!lines) return null;
  const { start, lines: all } = lines;
  // so many lines to a channel
  const n = all.length / set.each;
  const wide = r.outAt(all[n - 1]!, start) - r.outAt(all[0]!, start);
  return { wide, flat: set.each > 1 ? r.outAt(all[n]!, start) - r.outAt(all[n - 1]!, start) : 0 };
}

/**
 * The board with flats of `cm` between its channels where they start, the two lines staying where they are: the channels
 * give the room, down to their least at the narrower end. Under half the least flat there is none.
 */
export function setChannelFlat(
  board: CurvesBoard,
  i: number,
  cm: number,
  r: Pick<CurveReader, 'width' | 'channelLimits'>,
): CurvesBoard {
  if (!Number.isFinite(cm)) return board;
  return change(board, i, (set) => {
    const { each, front, back } = set;
    if (each < 2) return set;
    const LEAST = r.channelLimits;
    const W = widthOf(board, set, r);
    const span = (front[1] - front[0]) * W;
    if (cm < LEAST.flat / 2) return set.land === 0 ? set : { ...set, land: 0 };
    // every channel and flat stays wide enough at the narrower end; where no flat does that, nothing changes
    const narrow = Math.min(span, (back[1] - back[0]) * W);
    const most = (narrow / LEAST.wide - each) / (each - 1);
    const low = (LEAST.flat * each) / (narrow - LEAST.flat * (each - 1));
    if (!(low > 0 && low <= most)) return set;
    const flat = Math.min(cm, span / (each - 1) / 2);
    const land = hold((flat * each) / (span - flat * (each - 1)), { min: low, max: most });
    return land === set.land ? set : { ...set, land };
  });
}
