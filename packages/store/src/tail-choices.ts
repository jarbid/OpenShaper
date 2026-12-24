// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual tails by name, the same for every store that edits a board. What each is made of is the store's own. */
export type TailPresetId =
  | 'squash'
  | 'square'
  | 'round'
  | 'rounded-pin'
  | 'pin'
  | 'diamond'
  | 'swallow'
  | 'fish';

export interface TailChoice {
  readonly id: TailPresetId;
  /** Its name, as a button and an undo step write it. */
  readonly label: string;
  /** What it is and who it is for, in a sentence or two of a shaper's words. */
  readonly note: string;
}

export const TAIL_CHOICES: readonly TailChoice[] = [
  {
    id: 'squash',
    label: 'Squash',
    note: 'Straight across, with rounded corners. The usual shortboard tail: loose, with plenty of drive.',
  },
  {
    id: 'square',
    label: 'Square',
    note: 'Straight across, with sharp corners. Holds a rail a little longer than a squash.',
  },
  {
    id: 'round',
    label: 'Round',
    note: 'One smooth curve with no corners. Turns smoothly and holds well.',
  },
  {
    id: 'rounded-pin',
    label: 'Rounded pin',
    note: 'Narrower than a round tail and still smooth at the end. More hold, for bigger waves.',
  },
  {
    id: 'pin',
    label: 'Pin',
    note: 'The two sides run in to a point. The most hold: guns and step-ups.',
  },
  {
    id: 'diamond',
    label: 'Diamond',
    note: 'A square tail with its corners cut off, leaving a point in the middle.',
  },
  {
    id: 'swallow',
    label: 'Swallow',
    note: 'A shallow V cut between two tips. Lively in small waves, and it still holds.',
  },
  {
    id: 'fish',
    label: 'Fish',
    note: 'Wide tips and a deep notch with a rounded wall. Fast in small waves, usually with keels.',
  },
];
