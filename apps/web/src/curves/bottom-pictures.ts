// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual bottoms as small pictures, drawn from the numbers a choice puts on the board: its underside cut across three
 * times, under the nose, in the middle and in front of the tail, each over a straight edge.
 */
import { BOTTOM_CHOICES, USUAL_BOTTOMS, type BottomPresetId } from '@openshaper/store/curves';
import type { Picture } from '../components/picture';
import { readContours, STARTERS } from './engine';

/** Where the cuts are, 0 at the tail, and how far down the box each is, px: the nose's on top. */
const CUTS = [
  [0.78, 8],
  [0.5, 17],
  [0.12, 26],
] as const;
/** The box's middle and half the board's width in it, px. Heights are drawn so many px to a cm. */
const [MIDDLE, HALF, TALLER] = [20, 17, 12];
/** The rails turn up at both ends, px, so that it is seen to be the underside. */
const RAIL = [1.5, 3] as const;
const STEPS = 20;

const { board } = STARTERS[0]!;

const pictureOf = (id: BottomPresetId): Picture => {
  const read = readContours({ ...board, contours: USUAL_BOTTOMS[id] });
  const px = (x: number, y: number): string => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const cut = ([at, floor]: (typeof CUTS)[number]): string => {
    const under = Array.from({ length: STEPS + 1 }, (_, k): readonly [number, number] => {
      const out = (2 * k) / STEPS - 1;
      return [MIDDLE + HALF * out, floor - TALLER * read(at * board.length, Math.abs(out))];
    });
    const turned = (side: 1 | -1): readonly [number, number] => {
      const [x, y] = side < 0 ? under[0]! : under.at(-1)!;
      return [x + side * RAIL[0], y - RAIL[1]];
    };
    return `M${[turned(-1), ...under, turned(1)].map((p) => px(...p)).join('L')}`;
  };
  return {
    line: CUTS.map(cut).join(''),
    faint: CUTS.map(([, floor]) => `M${px(MIDDLE - HALF, floor)}L${px(MIDDLE + HALF, floor)}`).join(
      '',
    ),
  };
};

export const BOTTOM_PICTURES = Object.fromEntries(
  BOTTOM_CHOICES.map(({ id }) => [id, pictureOf(id)]),
) as Record<BottomPresetId, Picture>;
