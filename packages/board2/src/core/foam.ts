// SPDX-License-Identifier: GPL-3.0-or-later
/** The foam between the deck and the bottom, straight up, where the bottom is cut into (docs/design/core-design.md, 8). */
import type { NurbsSurface } from '@openshaper/geom';
import { CURVES_LAYOUT } from '../clean/budget';
import type { CurvesDraft } from './build';
import { depthOf } from './channels';
import { contoursOf } from './heights';
import { placeOf, Refused } from './refuse';

/** How much is left at a place, cm: x from the tail, y out from the stringer, less than 0 on the right. */
export interface Foam {
  readonly left: number;
  readonly x: number;
  readonly y: number;
}

export interface Thinnest {
  /** Anywhere between the rails. */
  readonly all: Foam;
  /** Short of the rails and the ends, where a board is thin whatever its bottom is. */
  readonly inside: Foam | null;
}

/**
 * The thinnest places over the contours of a board's bottom: read at the controls of its deck and its bottom, at those of
 * the strips between which its channels lie, and along the deck's edge over a channel that runs off the board. `null`:
 * there are none. A board whose deck meets its bottom anywhere is refused.
 */
export function foamOf({
  board,
  parts,
  shape,
}: Pick<CurvesDraft, 'board' | 'parts' | 'shape'>): Thinnest | null {
  const { cut, inside: most, ends } = CURVES_LAYOUT.foam;
  const taken = contoursOf(board.contours ?? [], board.length);
  const read = (): Float64Array => new Float64Array(3);
  const [top, foot, width, gone] = [read(), read(), read(), read()];
  let all: Foam | null = null;
  let inside: Foam | null = null;
  /** `channel`: how deep one is there. `end`: how near it runs off the board. */
  const at = (x: number, y: number, channel = 0, end = Infinity): void => {
    shape.heights.deck(x, y, top);
    shape.heights.bottom(x, y, foot);
    const left = top[0]! - foot[0]! - channel;
    if (!(left > 0))
      throw new Refused(
        'heights',
        `The deck meets the bottom ${placeOf(x)}, ${Math.abs(y).toFixed(1)} cm out from the stringer. Make the board thicker there, the deck flatter, or a contour of the bottom shallower.`,
        x,
      );
    shape.width(x, width);
    const share = Math.abs(y) / width[0]!;
    taken(x, y / width[0]!, gone);
    if (!(gone[0]! + channel > cut)) return;
    if (!all || left < all.left) all = { left, x, y };
    if (share > most || Math.min(x, board.length - x, end) < ends) return;
    if (!inside || left < inside.left) inside = { left, x, y };
  };
  /** A surface's controls in its rows up to `last`: x and y, and the x at which their row ends. */
  const each = (
    { u, v, cw }: NurbsSurface,
    last: number,
    f: (x: number, y: number, end: number) => void,
  ): void => {
    for (let i = 0; i < u.count; i++)
      for (let j = 0; j <= last; j++) {
        const o = 4 * (i * v.count + j);
        f(cw[o]!, cw[o + 1]!, cw[4 * ((u.count - 1) * v.count + j)]!);
      }
  };
  // on equal sides one half: the other is its mirror
  for (const { surface, right } of [parts.deck, parts.bottom])
    each(surface, right ? surface.v.count - 1 : (surface.v.count - 1) / 2, (x, y) => at(x, y));
  const { channels } = shape;
  if (channels) {
    const depth = depthOf(channels);
    const floor = read();
    const over = (x: number, y: number, end: number): void => {
      depth(x, y, floor);
      at(x, y, floor[0], end);
    };
    parts.channels!.strips.forEach(({ surface }, i) =>
      each(surface, i > 0 ? surface.v.count - 1 : (surface.v.count - 1) / 2, (x, y, end) =>
        over(x, y, channels.end === null ? x - end : Infinity),
      ),
    );
    for (const { surface } of parts.ring.over ?? []) each(surface, 0, (x, y) => over(x, y, 0));
  }
  return all && { all, inside };
}
