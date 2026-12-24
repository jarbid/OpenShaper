// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual bottoms by name, the same for every store that edits a board. What each is made of is the store's own. */
export type BottomPresetId =
  | 'flat'
  | 'single'
  | 'single-double'
  | 'single-double-vee'
  | 'single-vee'
  | 'vee'
  | 'nose-vee';

export interface BottomChoice {
  readonly id: BottomPresetId;
  /** Its name, as a button and an undo step write it. */
  readonly label: string;
  /** What it is and who it is for, in a sentence or two of a shaper's words. */
  readonly note: string;
}

export const BOTTOM_CHOICES: readonly BottomChoice[] = [
  { id: 'flat', label: 'Flat', note: 'No contour. Simple, fast and predictable.' },
  {
    id: 'single',
    label: 'Single concave',
    note: 'One shallow hollow from the front third back to the tail. Lift and speed.',
  },
  {
    id: 'single-double',
    label: 'Single to double',
    note: 'A single concave that splits in two under the fins. The usual shortboard bottom.',
  },
  {
    id: 'single-double-vee',
    label: 'Single to double, vee tail',
    note: 'A single concave that splits in two, with a short vee behind the fins to help it roll from rail to rail.',
  },
  {
    id: 'single-vee',
    label: 'Single with vee tail',
    note: 'A hollow in front for speed, and a vee behind that makes a wider board easy to turn.',
  },
  {
    id: 'vee',
    label: 'Flat with vee tail',
    note: 'Flat in front, with a vee under the fins. Smooth rail to rail: longboards, mid-lengths and retro fish.',
  },
  {
    id: 'nose-vee',
    label: 'Nose concave, vee tail',
    note: 'A hollow under the nose holds it up for noseriding, and the vee helps the tail turn.',
  },
];
