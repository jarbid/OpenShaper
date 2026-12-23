// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual rockers and the range of the rocker and thickness dials: numbers with their sources in
 * `docs/design/feature-presets.md` 9, the same for every store that edits a board.
 *
 * Nose rocker is about the same height on boards of every length, so it is a height; tail rocker grows with the board, so
 * it is a share of its length. The steps are this project's, set round what the sources give.
 */
export type RockerPresetId = 'low' | 'medium' | 'high';
/** An end of the board. */
export type BoardEnd = 'nose' | 'tail';

/** The height (cm) of the nose over the board's lowest point: 3½, 4½ and 5½ in. */
const NOSE: Readonly<Record<RockerPresetId, number>> = { low: 8.9, medium: 11.4, high: 14 };

/** The height of the tail over the board's lowest point, as a share of the length: 1½, 2 and 2½ in on a 6'0. */
const TAIL: Readonly<Record<RockerPresetId, number>> = { low: 0.021, medium: 0.028, high: 0.035 };

/** The height (cm) over the lowest point of a choice at an end of a board of this length. */
export const usualRocker = (end: BoardEnd, id: RockerPresetId, length: number): number =>
  end === 'nose' ? NOSE[id] : TAIL[id] * length;

export interface RockerChoice {
  readonly id: RockerPresetId;
  /** Its name, as a button and an undo step write it. */
  readonly label: string;
  /** What it is and who it is for, in a sentence or two of a shaper's words. */
  readonly note: string;
}

export const ROCKER_CHOICES: Readonly<Record<BoardEnd, readonly RockerChoice[]>> = {
  nose: [
    {
      id: 'low',
      label: 'Low',
      note: 'Paddles easily and is fast on flat faces: fish, noseriders and small waves.',
    },
    { id: 'medium', label: 'Medium', note: 'For most waves and most boards.' },
    {
      id: 'high',
      label: 'High',
      note: 'Fits steep, hollow waves and late drops, and is slower on flat ones.',
    },
  ],
  tail: [
    { id: 'low', label: 'Low', note: 'Fast, with long drawn-out turns.' },
    { id: 'medium', label: 'Medium', note: 'A balance of speed and tight turns.' },
    {
      id: 'high',
      label: 'High',
      note: 'Tight turns in the pocket, with less speed on flat faces.',
    },
  ],
};

/**
 * A rocker within a tenth of a millimetre (cm) of a choice's height is that choice. The lowest point the height is measured
 * from moves a little when either end is lifted, so that without it the same choice twice would be a change.
 */
export const SAME_HEIGHT = 0.01;

/** The choice whose height is nearest `rise`, cm over the lowest point: every rocker is one of the three. */
export const nearestRocker = (end: BoardEnd, rise: number, length: number): RockerPresetId => {
  const far = (id: RockerPresetId) => Math.abs(usualRocker(end, id, length) - rise);
  return ROCKER_CHOICES[end]
    .map((c) => c.id)
    .reduce((best, id) => (far(id) < far(best) ? id : best));
};

/** The thickness (cm) at the middle of the board a dial gives. */
export const THICKNESS_RANGE = { min: 3, max: 12 } as const;

/** The least and the most rocker a dial gives an end, as a share of the board's length. */
export const ROCKER_SHARE = {
  nose: { min: 0.005, max: 0.12 },
  tail: { min: 0.005, max: 0.07 },
} as const;

/** The least height (cm) of an end over the lowest point for which there is a curve to scale. */
export const ROCKER_LEAST = 0.05;
