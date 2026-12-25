// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board whose two sides differ (docs/design/core-two-sides.md). Each side is worked out by itself, in its own frame:
 * `s` runs from the nose to the tail and `y` points outward, whichever side it is. On the stringer the two are one.
 */
import { CURVES } from '../clean/budget';
import { ease } from './curve';
import type { HeightAt } from './heights';
import { isCut } from './notch';
import type { SectionAt } from './ring';
import type { RailAsked } from './section';
import type { CurvesBoard, Fin, Side } from './types';

/** Whether anything the surface is made from is written for one side only. The fins are not asked: it does not know of them. */
export const differs = ({ right, edges, contours }: CurvesBoard): boolean =>
  [right?.outline, right?.rail, ...edges.map((e) => e.side)].some((own) => own !== undefined) ||
  (contours ?? []).some((c) => c.kind === 'double' && c.side !== undefined);

/** The records that are on `side`, without the word that says so. */
const on = <T extends object>(side: Side, records: readonly T[]): T[] =>
  records.flatMap((record) => {
    const { side: its = side, ...rest } = record as T & { readonly side?: Side };
    return its === side ? [rest as unknown as T] : [];
  });

/**
 * The board whose both sides are this one, its fins too: a plain board, that says nothing of sides. The board itself if it
 * says nothing of them. Where only the other side reaches the tail, as half a swallow beside half a round tail does, the
 * outline of this one still begins as far from it.
 */
export function sideOf(board: CurvesBoard, side: Side): CurvesBoard {
  const { right, contours, notch, fins, ...both } = board;
  const alone = (f: Fin): boolean => f.where === 'left' || f.where === 'right';
  if (!differs(board) && !fins?.fins.some(alone)) return board;
  const own = { ...both, ...(side === 'right' && right), edges: on(side, board.edges) };
  return {
    ...own,
    ...(contours && { contours: on(side, contours) }),
    // the edge of a cut is written once for both sides, and only one of them may be cut
    ...(notch && isCut(own.outline, own.length) && { notch }),
    ...(fins && {
      fins: {
        ...fins,
        fins: fins.fins
          .filter((f) => !alone(f) || f.where === side)
          .map((f) => (alone(f) ? { ...f, where: 'pair' } : f)),
      },
    }),
  };
}

/** One side's rail as it is asked for by itself, and the length of its half outline, cm. */
export interface OwnRail {
  /** At the share s of that outline and x cm from the tail. */
  readonly asked: (s: number, x: number) => RailAsked;
  readonly length: number;
}

/** Where the other side has a say, as shares of an outline `length` cm long: before the first and past the second. */
export const goesOver = (length: number): readonly [nose: number, tail: number] => {
  const share = CURVES.sides.over / length;
  return [share, 1 - share];
};

const mix = (a: number, b: number, t: number): number => (1 - t) * a + t * b;

/**
 * One side's rail, going over to the other's round the nose and the tail. On the stringer it is the mean of the two, and
 * so the same on both sides to the last bit. The other side is read as far from the stringer as this one, along its own
 * outline: that is what the edge of its cut goes by.
 */
export function goingOver(own: OwnRail, other: OwnRail): OwnRail['asked'] {
  const { over } = CURVES.sides;
  return (s, x) => {
    const nose = s < 0.5;
    const from = (nose ? s : 1 - s) * own.length;
    const t = ease((over - from) / (2 * over));
    const a = own.asked(s, x);
    if (t === 0) return a;
    const there = from / other.length;
    const b = other.asked(nose ? there : 1 - there, x);
    return {
      band: mix(a.band, b.band, t),
      hardness: mix(a.hardness, b.hardness, t),
      tuck: mix(a.tuck, b.tuck, t),
      tuckShape: mix(a.tuckShape, b.tuckShape, t),
      apex: mix(a.apex, b.apex, t),
      share: mix(a.share, b.share, t),
      hard: {
        deck: mix(a.hard.deck, b.hard.deck, t),
        bottom: mix(a.hard.bottom, b.hard.bottom, t),
      },
    };
  };
}

/** `section` with the other side's own on the stringer, seen from this one: there the two are one section. */
export const sharing =
  (section: SectionAt, other: SectionAt): SectionAt =>
  (s) => {
    if (s !== 0 && s !== 1) return section(s);
    const q = other(s);
    return { ...q, ny: -q.ny };
  };

/** A panel's height as the right side reads it, whose y is outward too. */
export const seenFromRight =
  (height: HeightAt): HeightAt =>
  (x, y, out) => {
    height(x, -y, out);
    out[2] = -out[2]!;
  };
