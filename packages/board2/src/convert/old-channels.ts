// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The older editor's channels as the new board's set: the same count, widths, depth and places. The old ones keep their
 * distance from the outline and the new ones are straight, so they agree where the set starts and where it ends.
 */
import { CONVERSION, CURVES_LIMITS } from '../clean/budget';
import type { Contour, CurvePoints } from '../core/types';
import type { ChannelsFeature } from '../types';

export interface OldChannels {
  /** The set on a board of this line width, x cm from the tail. */
  on(width: (x: number) => number): Contour;
  /** The most they lie beside the old ones between their two ends, cm. */
  readonly aside: number;
}

/** Places between their two ends at which the old and the new ones are compared. */
const COMPARED = 200;

/**
 * `start`: where the board starts on the stringer, cm from the tail. `half`: half its width, x cm from the tail, which the old
 * channels are laid by.
 */
export function channelsFrom(
  { count, width, pitch, railInset, depth }: ChannelsFeature,
  length: number,
  start: number,
  half: (x: number) => number,
): OldChannels {
  const [first, ...inner] = depth.keys;
  const last = inner.pop()!;
  const [from, to] = [first!.s, last.s];
  /** The outline as the straight lines take it. */
  const straight = (x: number): number =>
    half(from) + ((x - from) / (to - from)) * (half(to) - half(from));
  const { fade } = CURVES_LIMITS.contour;
  const { runsOff, wall } = CONVERSION.channels;
  const [end, full] = from - start <= runsOff ? [0, 0] : [from, Math.max(inner[0]!.s, from + fade)];
  const { value: deep } = inner[0]!;
  // between its places it is as deep as the old one's points say, and past them it stays so
  const points: CurvePoints = inner.every((k) => k.value === deep)
    ? [
        [0, deep],
        [1, deep],
      ]
    : [[0, deep], ...inner.map((k) => [k.s / length, k.value] as const), [1, inner.at(-1)!.value]];
  return {
    on(widthAt) {
      const linesAt = (x: number): readonly [number, number] => {
        const outer = straight(x) - railInset;
        const all = width + (count - 1) * pitch;
        return [(outer - all) / widthAt(to), outer / widthAt(to)];
      };
      return {
        kind: 'channels',
        each: count,
        front: linesAt(to),
        back: linesAt(end),
        land: (pitch - width) / width,
        profile: 'round',
        wall,
        places: [end / length, full / length, Math.min(inner.at(-1)!.s, to - fade) / length, to / length], // prettier-ignore
        depth: points,
      };
    },
    aside: Math.max(
      ...Array.from({ length: COMPARED + 1 }, (_, i) => {
        const x = from + (i / COMPARED) * (to - from);
        return Math.abs(half(x) - straight(x));
      }),
    ),
  };
}
