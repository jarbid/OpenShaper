// SPDX-License-Identifier: GPL-3.0-or-later
/** The sets of channels as small pictures: the underside cut across in front of the tail, over a straight edge. */
import type { ChannelPresetId } from '@openshaper/store/curves';
import type { Picture } from '../components/picture';

/** The box's middle and half the board's width in it, how far down the underside is and how deep a groove goes, px. */
const [MIDDLE, HALF, FLOOR, DEEP] = [20, 17, 20, 7];
/** The rails turn up at both ends, px, so that it is seen to be the underside. */
const [OUT, UP] = [1.5, 3];
/** The set reaches this far out, as a share of the half width. */
const REACH = 0.75;

const px = (x: number, y: number): string => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** `each` wedges to a side, each falling from the stringer's side to its steep wall on the rail's. */
function pictureOf(each: number): Picture {
  const wide = (REACH * HALF) / Math.max(1, each);
  const side = (sign: 1 | -1): string[] =>
    Array.from({ length: each }, (_, k) => {
      const [from, to] = [k * wide + 0.15 * wide, (k + 1) * wide - 0.15 * wide];
      const floor = from + 0.8 * (to - from);
      return [
        px(MIDDLE + sign * from, FLOOR),
        px(MIDDLE + sign * floor, FLOOR - DEEP),
        px(MIDDLE + sign * to, FLOOR),
      ];
    }).flat();
  const under = [
    px(MIDDLE - HALF - OUT, FLOOR - UP),
    px(MIDDLE - HALF, FLOOR),
    ...side(-1).reverse(),
    ...side(1),
    px(MIDDLE + HALF, FLOOR),
    px(MIDDLE + HALF + OUT, FLOOR - UP),
  ];
  return {
    line: `M${under.join('L')}`,
    faint: `M${px(MIDDLE - HALF, FLOOR)}L${px(MIDDLE + HALF, FLOOR)}`,
  };
}

export const CHANNEL_PICTURES: Readonly<Record<ChannelPresetId, Picture>> = {
  none: pictureOf(0),
  four: pictureOf(2),
  six: pictureOf(3),
  eight: pictureOf(4),
};
