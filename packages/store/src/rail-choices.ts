// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual rails by name, the same for every store that edits a board. What each is made of is the store's own. */
export type RailPresetId =
  | '60-40-hard'
  | '60-40-soft'
  | '50-50-hard'
  | '50-50-soft'
  | 'down-hard'
  | 'boxy-hard';

export interface RailChoice {
  readonly id: RailPresetId;
  /** Its name, as a button and an undo step write it. */
  readonly label: string;
  /** What it is and who it is for, in a sentence or two of a shaper's words. */
  readonly note: string;
}

export const RAIL_CHOICES: readonly RailChoice[] = [
  {
    id: '60-40-hard',
    label: '60/40, hard tail',
    note: 'The widest point sits a little low, with a hard edge from the fins back. The usual rail on most boards.',
  },
  {
    id: '60-40-soft',
    label: '60/40, soft',
    note: 'The same rail with no edge anywhere. Smooth and forgiving.',
  },
  {
    id: '50-50-hard',
    label: '50/50, hard tail',
    note: 'An even, rounded rail with a hard edge from the fins back. Mid-lengths and modern longboards.',
  },
  {
    id: '50-50-soft',
    label: '50/50, soft',
    note: 'Fully rounded with no edge, and the bottom rolls well in. Traditional longboards.',
  },
  {
    id: 'down-hard',
    label: 'Down, hard tail',
    note: 'The widest point is near the bottom, with a slight edge all along. Fast and lively, and less forgiving.',
  },
  {
    id: 'boxy-hard',
    label: 'Boxy, hard tail',
    note: 'A full rail with a flat side. Floats well and is stable: fish and fun boards.',
  },
];
