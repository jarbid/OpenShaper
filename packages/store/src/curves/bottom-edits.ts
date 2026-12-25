// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual bottoms of a board of curves and its contours, as pure functions like those of `edits.ts`. A contour is known by
 * its number in the board's list. It either runs off the tail at its full depth or fades out before it: the shaper says which.
 */
import type { Contour, CurvesBoard, Places } from '@openshaper/board2/core';
import { BOTTOM_CHOICES, type BottomPresetId } from '../bottom-choices';
import { ADDED, evenDepth, FLAT_BASE, USUAL_BOTTOMS, type ContourKind } from './bottom-numbers';
import { hold, type CurveReader } from './edits';

export const contoursIn = ({ contours }: CurvesBoard): readonly Contour[] => contours ?? [];

function withContours(board: CurvesBoard, contours: readonly Contour[]): CurvesBoard {
  if (contours.length > 0) return { ...board, contours };
  const { contours: _, ...rest } = board;
  return rest;
}

/** The board with contour `i` as `change` makes it. The board itself where there is none, or `change` gives it back. */
function withContour(board: CurvesBoard, i: number, change: (c: Contour) => Contour): CurvesBoard {
  const all = contoursIn(board);
  const was = all[i];
  const next = was && change(was);
  return next === was
    ? board
    : withContours(
        board,
        all.map((c) => (c === was ? next! : c)),
      );
}

/** A hollow whose middle is past this share of the length is under the nose. */
const NOSE_FROM = 0.65;
const isUnderNose = ({ kind, places }: Contour): boolean =>
  kind === 'concave' && (places[1] + places[2]) / 2 > NOSE_FROM;

const NAMES: Readonly<Record<Contour['kind'], string>> = {
  concave: 'Concave',
  double: 'Double concave',
  vee: 'Vee',
  channels: 'Channels',
};
/** What a shaper calls it. */
export const contourName = (c: Contour): string =>
  isUnderNose(c) ? 'Nose concave' : NAMES[c.kind];

/** The one that is there at a place along the board, 0 to 1: of several the last, which is laid over the others. -1: none. */
export const contourAt = (board: CurvesBoard, at: number): number =>
  contoursIn(board).reduce(
    (on, { places }, i) => (at >= places[0] && at <= places[3] ? i : on),
    -1,
  );

/** It is there at its full depth to the very tail. */
export const runsOff = ({ places }: Contour): boolean => places[1] === 0;

/** The places along a contour's full stretch at which its depth is read. */
const LOOKS = 32;

/** How deep a contour is where it is deepest, cm. */
export function contourDepth(
  { depth, places }: Contour,
  length: number,
  { read }: Pick<CurveReader, 'read'>,
): number {
  const law = read(depth, length);
  const [, full, fade] = places;
  const stretch = Array.from({ length: LOOKS + 1 }, (_, k) => full + ((fade - full) * k) / LOOKS);
  return Math.max(...stretch.map(law));
}

/** The deepest a hand can make one, cm. The engine takes more; no board needs it. */
const DEEPEST = 2;

/** The board with contour `i` this deep where it is deepest, and shallower elsewhere by the same share. */
export function setContourDepth(
  board: CurvesBoard,
  i: number,
  depth: number,
  r: Pick<CurveReader, 'read'>,
): CurvesBoard {
  if (!Number.isFinite(depth)) return board;
  return withContour(board, i, (c) => {
    const was = contourDepth(c, board.length, r);
    const to = hold(depth, { min: 0, max: Math.max(was, DEEPEST) });
    if (to === was) return c;
    if (!(was > 0)) return { ...c, depth: evenDepth(to) };
    return { ...c, depth: c.depth.map(([at, d]) => [at, d === was ? to : (d * to) / was]) };
  });
}

/**
 * The shortest a hand can make a contour come in or fade, cm. The engine takes half of it, so that a board can be made
 * half as long and still be built.
 */
const LEAST_FADE = 10;
/** How long one comes in or fades that did not before, as a share of the board's length. */
const USUAL_FADE = 0.09;
/** Pulled this near to the tail, it runs off it, cm. */
const OFF_WITHIN = 4;

const moved = (c: Contour, places: Places): Contour =>
  places.every((p, k) => p === c.places[k]) ? c : { ...c, places };

/** The four places of a contour, tail to nose: where it begins, where it is fully there, where it starts to go and is gone. */
export type ContourPlace = 'start' | 'full' | 'fade' | 'end';
export const CONTOUR_PLACES: readonly ContourPlace[] = ['start', 'full', 'fade', 'end'];

/**
 * The board with one of the places of contour `i` `x` cm from the tail, or as near as the others let it. Where it runs off
 * the board it has no such places.
 */
export function moveContour(
  board: CurvesBoard,
  i: number,
  which: ContourPlace,
  x: number,
): CurvesBoard {
  if (!Number.isFinite(x)) return board;
  return withContour(board, i, (c) => {
    const [start, full, fade, end] = c.places;
    if (which === 'start' || which === 'full' ? full === 0 : fade === 1) return c;
    // one that is shorter already may stay so
    const room = (had: number): number => Math.min(had, LEAST_FADE / board.length);
    const [come, go] = [room(full - start), room(end - fade)];
    const range = {
      start: { min: 0, max: full - come },
      full: { min: start + come, max: fade },
      fade: { min: full, max: end - go },
      end: { min: fade + go, max: 1 },
    }[which];
    const to = hold(x / board.length, range);
    return moved(
      c,
      CONTOUR_PLACES.map((p, k) => (p === which ? to : c.places[k]!)) as unknown as Places,
    );
  });
}

/** The end of a contour nearer the tail, or the nose. */
export type ContourEnd = 'tail' | 'nose';

/**
 * The board with an end of contour `i` pulled to `x` cm from the tail. It comes in or fades over as long as it did, or over
 * less where the other end leaves no room. Pulled to the tail it runs off it, and pulled in again it fades out.
 */
export function moveContourEnd(
  board: CurvesBoard,
  i: number,
  which: ContourEnd,
  x: number,
): CurvesBoard {
  if (!Number.isFinite(x)) return board;
  const { length } = board;
  const least = LEAST_FADE / length;
  return withContour(board, i, (c) => {
    const [start, full, fade, end] = c.places;
    if (which === 'nose') {
      const to = hold(x / length, { min: Math.min(end, full + least), max: 1 });
      return moved(c, [start, full, Math.max(full, to - (end - fade || USUAL_FADE)), to]);
    }
    if (x < OFF_WITHIN) return moved(c, [0, 0, fade, end]);
    if (full === 0 && fade < least) return c;
    const to = Math.min(x / length, Math.max(start, fade - least));
    return moved(c, [to, Math.min(fade, to + (full - start || USUAL_FADE)), fade, end]);
  });
}

/** Where one that fades out before the tail begins, as a share of the length. */
const FADED_FROM = 0.03;

/** The board with contour `i` running off the tail, or fading out before it. */
export function setRunsOff(board: CurvesBoard, i: number, off: boolean): CurvesBoard {
  const least = LEAST_FADE / board.length;
  return withContour(board, i, (c) => {
    if (off === runsOff(c)) return c;
    const [, , fade, end] = c.places;
    if (off) return moved(c, [0, 0, fade, end]);
    const full = FADED_FROM + USUAL_FADE;
    const from = Math.max(full, fade);
    return moved(c, [FADED_FROM, full, from, fade === 1 ? 1 : Math.max(end, from + least)]);
  });
}

/** A width of a contour, as a share of the line width: see `Contour`. */
export type ContourSize = 'out' | 'from' | 'to' | 'keel';
/** The narrowest a smooth hollow is made, and the tightest bend of a keel. */
const [NARROWEST, TIGHTEST] = [0.25, 0.05];

/** The board with one of the widths of contour `i` at `value`. The board itself where that kind has none of the name. */
export function setContourSize(
  board: CurvesBoard,
  i: number,
  size: ContourSize,
  value: number,
): CurvesBoard {
  if (!Number.isFinite(value)) return board;
  return withContour(board, i, (c) => {
    const to = (was: number, min: number, max: number): number =>
      hold(value, { min: Math.min(was, min), max: Math.max(was, max) });
    const next: Contour =
      c.kind === 'concave' && size === 'out'
        ? { ...c, out: to(c.out, NARROWEST, 1) }
        : c.kind === 'double' && size === 'from'
          ? { ...c, from: to(c.from, 0, c.to - NARROWEST) }
          : c.kind === 'double' && size === 'to'
            ? { ...c, to: to(c.to, c.from + NARROWEST, 1) }
            : c.kind === 'vee' && size === 'keel'
              ? { ...c, keel: to(c.keel, TIGHTEST, 1) }
              : c;
    return Object.entries(next).every(([k, v]) => v === c[k as keyof Contour]) ? c : next;
  });
}

/** The board with one more contour, the usual one of its kind, or with one less. */
export const addContour = (board: CurvesBoard, kind: ContourKind): CurvesBoard =>
  withContours(board, [...contoursIn(board), ADDED[kind]]);
export function removeContour(board: CurvesBoard, i: number): CurvesBoard {
  const all = contoursIn(board);
  return all[i]
    ? withContours(
        board,
        all.filter((_, k) => k !== i),
      )
    : board;
}

/** How near two contours' numbers are for them to be the same: a depth, cm, and a place or a width, as a share. */
interface Within {
  readonly depth: number;
  readonly share: number;
}
/** To a shaper: a tenth of a millimetre, and a thousandth of the length. */
const SAME: Within = { depth: 0.01, share: 0.001 };
const JUST_THAT: Within = { depth: 0, share: 0 };

const near = (a: number, b: number, within: number): boolean => Math.abs(a - b) <= within;
const sameLaw = (a: Contour['depth'], b: Contour['depth'], within: number): boolean =>
  a.length === b.length && a.every(([at, d], k) => at === b[k]![0] && near(d, b[k]![1], within));

function sameContour(a: Contour, b: Contour, { depth, share }: Within): boolean {
  const sizes = (c: Contour): readonly number[] =>
    c.kind === 'concave'
      ? [c.out]
      : c.kind === 'double'
        ? [c.from, c.to]
        : c.kind === 'vee'
          ? [c.keel]
          : [c.each, ...c.front, ...c.back, c.land, c.wall];
  return (
    a.kind === b.kind &&
    sameLaw(a.depth, b.depth, depth) &&
    a.places.every((p, k) => near(p, b.places[k]!, share)) &&
    sizes(a).every((v, k) => near(v, sizes(b)[k]!, share))
  );
}

/** The bottom's own shape is flat from rail to rail, from the tail to the nose. */
const isFlat = ({ bottomLines }: CurvesBoard): boolean =>
  bottomLines.every((l) => l.points.every((p) => near(p[1], 0, SAME.depth)));

/** A contour's place in a choice: its kind, and for a hollow whether it is under the nose. No choice has two of one. */
const sortOf = (c: Contour): string => (isUnderNose(c) ? 'nose' : c.kind);

export interface BottomRead {
  /** The choice that has the contours the board has, whatever their numbers, or null where there is none. */
  readonly id: BottomPresetId | null;
  /** They are at that choice's own numbers, and the bottom is flat but for them. */
  readonly usual: boolean;
}

export function readBottom(board: CurvesBoard, r: Pick<CurveReader, 'read'>): BottomRead {
  const all = contoursIn(board).filter((c) => contourDepth(c, board.length, r) > 0);
  const found = BOTTOM_CHOICES.find(({ id }) => {
    const usual = USUAL_BOTTOMS[id];
    return (
      usual.length === all.length && usual.every((u) => all.some((c) => sortOf(c) === sortOf(u)))
    );
  });
  const flat = isFlat(board);
  // a bottom with no contour that bulges or is hollow itself is not a flat one
  if (!found || (all.length === 0 && !flat)) return { id: null, usual: false };
  return {
    id: found.id,
    usual:
      flat &&
      contoursIn(board).length === all.length &&
      USUAL_BOTTOMS[found.id].every((u) => all.some((c) => sameContour(c, u, SAME))),
  };
}

/** The board with a usual bottom: its contours on a flat one. The board itself where it has just that already. */
export function setBottom(board: CurvesBoard, id: BottomPresetId): CurvesBoard {
  const usual = USUAL_BOTTOMS[id];
  const all = contoursIn(board);
  const same =
    all.length === usual.length && all.every((c, k) => sameContour(c, usual[k]!, JUST_THAT));
  if (same && isFlat(board)) return board;
  return withContours({ ...board, bottomLines: FLAT_BASE }, usual);
}
