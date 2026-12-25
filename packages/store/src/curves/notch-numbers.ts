// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual edges of a cut into the tail (docs/design/core-notch-edges.md). Nobody publishes how wide real ones are, so
 * the widths are our own. Lengths in cm.
 */
import type { NotchEdge } from '@openshaper/board2/core';

export type NotchPresetId = 'rolled' | 'wide' | 'bevel' | 'rail';

export const NOTCH_CHOICES: readonly {
  readonly id: NotchPresetId;
  /** Its name, as a button and an undo step write it. */
  readonly label: string;
  readonly note: string;
}[] = [
  {
    id: 'rolled',
    label: 'Rolled',
    note: 'The deck rolls down into the cut, and the bottom keeps a crisp edge.',
  },
  {
    id: 'wide',
    label: 'Wide roll',
    note: 'Rolled from twice as far in. The tail gets thin toward the cut.',
  },
  {
    id: 'bevel',
    label: 'Bevelled',
    note: 'A slope down into the cut that starts with a line on the deck.',
  },
  {
    id: 'rail',
    label: 'As the rails',
    note: 'The rail runs on round the cut, the same as along the sides.',
  },
];

/** How far in from the cut the slope starts beside the tips, and where a swallow and a fish are cut deepest. */
const TIPS = 1;
const MIDDLE = { swallow: 2, fish: 4 } as const;
/** A quarter round over a low upright edge. */
const ROLL = { hardness: 0.41, upright: 0.15 } as const;

export function usualNotch(
  id: Exclude<NotchPresetId, 'rail'>,
  tail: keyof typeof MIDDLE,
): NotchEdge {
  const by = id === 'wide' ? 2 : 1;
  return { reach: [by * TIPS, by * MIDDLE[tail]], ...ROLL, line: id === 'bevel' ? 1 : 0 };
}

/** What a hand may set, cm and shares. The engine takes more, and gives a slope the room there is. */
export const NOTCH_WIDTH = { min: 0.3, max: 15 } as const;
export const NOTCH_SHAPE = {
  hardness: { min: 0.15, max: 0.9 },
  line: { min: 0, max: 1 },
  upright: { min: 0.05, max: 0.9 },
} as const;
