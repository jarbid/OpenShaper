// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * How much of something there is along the board, where it comes in at one place and goes at another: a hard edge, a
 * contour of the bottom (docs/design/core-design.md, 2.1, rule 8).
 */
import { ease, easeSlope } from './curve';
import type { Places } from './types';

/** Its four places along a board of a given length, cm. */
export interface Run {
  /** Where it comes in, from nothing to full, and where it goes again. `null`: it is there to the tail, or to the nose. */
  readonly rise: readonly [from: number, to: number] | null;
  readonly fall: readonly [from: number, to: number] | null;
}

export const runOf = ([start, full, fade, end]: Places, length: number): Run => ({
  rise: full > 0 ? [start * length, full * length] : null,
  fall: fade < 1 ? [fade * length, end * length] : null,
});

/** How much of it there is at x, 0 to 1, and how fast that changes along the board. */
export function amountAt({ rise, fall }: Run, x: number): readonly [amount: number, slope: number] {
  const part = (r: Run['rise'], without: number): readonly [number, number] => {
    if (!r) return [without, 0];
    const over = r[1] - r[0];
    const t = (x - r[0]) / over;
    return [ease(t), easeSlope(t) / over];
  };
  const [come, coming] = part(rise, 1);
  const [gone, going] = part(fall, 0);
  return [come * (1 - gone), coming * (1 - gone) - come * going];
}
