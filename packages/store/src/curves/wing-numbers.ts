// SPDX-License-Identifier: GPL-3.0-or-later
/** The numbers of wings, with their sources in `docs/design/wings.md`. Lengths in cm. */

export type WingPresetId = 'none' | 'one' | 'two';

/** Where the usual wings are, as shares of the length from the tail, the one nearest the tail first. */
export const WING_PLACES: Readonly<Record<WingPresetId, readonly number[]>> = {
  none: [],
  one: [0.145],
  two: [0.065, 0.14],
};
/** How far in each usual wing is cut, as a share of the board's width. */
export const WING_DEPTH = 0.015;
/** How round both corners of a wing are. Ours. */
export const WING_RADIUS = 0.3;
/** How far along the board a wing's step runs: a step square to the stringer folds the surface beside it. Ours. */
export const WING_STEP = 0.5;
/** Two corners of the rail farther apart along the board than this are no wing. */
export const LONGEST_STEP = 3;

/** A point each side holds the rail to its shape beside a wing: so far from it, tried in this order. Ours. */
export const HOLD_AT = [8, 10, 6] as const;
/** A stored point this near makes one of those needless. */
export const HOLD_CLEAR = 4;
/** A pair of points this far each side of a wing is taken as its own, after the board has grown or shrunk too. */
export const HOLD_RANGE = { min: 4, max: 14 } as const;

export const WING_RANGE = {
  depth: { min: 0.2, max: 4 },
  radius: { min: 0.1, max: 1.5 },
} as const;
/** The least room from the rail's tail end or another wing, cm, and the farthest up the board one goes, as a share. */
export const WING_ROOM = 3;
export const WING_FARTHEST = 0.4;
/** A place or a depth is a usual one's where it is no farther off than this, cm. */
export const SAME_WING = { at: 1.5, depth: 0.25 } as const;

export const WING_CHOICES: readonly {
  readonly id: WingPresetId;
  readonly label: string;
  readonly note: string;
}[] = [
  { id: 'none', label: 'None', note: 'The rail runs straight into the tail.' },
  {
    id: 'one',
    label: 'One pair',
    note: 'A step in each rail ahead of the fins. A wide board gets a narrower tail, and a place to turn from.',
  },
  {
    id: 'two',
    label: 'Two pairs',
    note: 'Two small steps in each rail. The tail narrows in stages.',
  },
];
