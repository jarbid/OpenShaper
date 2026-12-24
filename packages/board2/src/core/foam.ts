// SPDX-License-Identifier: GPL-3.0-or-later
/** The foam between the deck and the bottom, straight up, where the bottom is cut into (docs/design/core-design.md, 8). */
import { CURVES_LAYOUT } from '../clean/budget';
import type { CurvesDraft } from './build';
import { contoursOf } from './heights';
import { placeOf, Refused } from './refuse';

/** How much is left at a place, cm: x from the tail, y out from the stringer. */
export interface Foam {
  readonly left: number;
  readonly x: number;
  readonly y: number;
}

export interface Thinnest {
  /** Anywhere between the rails. */
  readonly all: Foam;
  /** Short of the rails, where a board is thin whatever its bottom is. */
  readonly inside: Foam | null;
}

/**
 * The thinnest places over the contours of a board's bottom, read at the controls of its deck and its bottom. `null`:
 * there are none. A board whose deck meets its bottom anywhere is refused.
 */
export function foamOf({
  board,
  parts,
  shape,
}: Pick<CurvesDraft, 'board' | 'parts' | 'shape'>): Thinnest | null {
  const { cut, inside: most } = CURVES_LAYOUT.foam;
  const taken = contoursOf(board.contours ?? [], board.length);
  const read = (): Float64Array => new Float64Array(3);
  const [top, foot, width, gone] = [read(), read(), read(), read()];
  let all: Foam | null = null;
  let inside: Foam | null = null;
  for (const { surface } of [parts.deck, parts.bottom])
    for (let i = 0; i < surface.u.count; i++)
      // one half: the other is its mirror
      for (let j = 0; j <= (surface.v.count - 1) / 2; j++) {
        const o = 4 * (i * surface.v.count + j);
        const [x, y] = [surface.cw[o]!, surface.cw[o + 1]!];
        shape.heights.deck(x, y, top);
        shape.heights.bottom(x, y, foot);
        const left = top[0]! - foot[0]!;
        if (!(left > 0))
          throw new Refused(
            'heights',
            `The deck meets the bottom ${placeOf(x)}, ${y.toFixed(1)} cm out from the stringer. Make the board thicker there, the deck flatter, or a contour of the bottom shallower.`,
            x,
          );
        shape.width(x, width);
        const share = y / width[0]!;
        taken(x, share, gone);
        if (!(gone[0]! > cut)) continue;
        if (!all || left < all.left) all = { left, x, y };
        if (share <= most && (!inside || left < inside.left)) inside = { left, x, y };
      }
  return all && { all, inside };
}
