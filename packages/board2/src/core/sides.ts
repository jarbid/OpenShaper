// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board whose two sides differ (docs/design/core-two-sides.md). Each side is worked out by itself, in its own frame:
 * `s` runs from the nose to the tail and `y` points outward, whichever side it is. On the stringer the two are one.
 */
import { CURVES } from '../clean/budget';
import { ease } from './curve';
import type { SectionAt } from './ring';
import type { RailAsked } from './section';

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
