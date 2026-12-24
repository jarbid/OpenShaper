// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual widths of the nose and the tail and the range of the outline's numbers, with their sources in
 * `docs/design/feature-presets.md` 10. Shapers give the width a foot from each end, and it grows with the board, so a
 * choice is a share of the greatest width. The steps are this project's, set round what real boards measure.
 */
import type { BoardEnd } from '../rocker-numbers';

export type WidthPresetId = 'narrow' | 'medium' | 'wide' | 'extraWide';

/** How far from an end its width is measured, cm: a foot, as every shaper has it. */
export const FROM_END = 30.48;

/** The width a foot from an end, as a share of the greatest. */
export const END_WIDTH: Readonly<Record<WidthPresetId, number>> = {
  narrow: 0.66,
  medium: 0.73,
  wide: 0.8,
  extraWide: 0.87,
};

export interface WidthChoice {
  readonly id: WidthPresetId;
  /** Its name, as a button and an undo step write it. */
  readonly label: string;
  /** What it is and who it is for, in a sentence or two of a shaper's words. */
  readonly note: string;
}

export const WIDTH_CHOICES: Readonly<Record<BoardEnd, readonly WidthChoice[]>> = {
  nose: [
    {
      id: 'narrow',
      label: 'Narrow',
      note: 'Fits steep waves and swings round easily: shortboards and guns.',
    },
    { id: 'medium', label: 'Medium', note: 'For most waves and most boards.' },
    {
      id: 'wide',
      label: 'Wide',
      note: 'Paddles in early and is steady to stand on: fish and noseriders.',
    },
    {
      id: 'extraWide',
      label: 'Extra wide',
      note: 'Almost as wide as the middle, for the most glide on a short board: mini Simmons.',
    },
  ],
  tail: [
    {
      id: 'narrow',
      label: 'Narrow',
      note: 'Holds in big and hollow waves, and turns with less effort.',
    },
    { id: 'medium', label: 'Medium', note: 'A balance of drive and hold.' },
    { id: 'wide', label: 'Wide', note: 'Lifts and keeps its speed in small, soft waves.' },
    {
      id: 'extraWide',
      label: 'Extra wide',
      note: 'Planes at once and runs straight and fast; it needs keels or side fins to turn: mini Simmons.',
    },
  ],
};

/** A width this near a choice's is that choice: half a hundredth of the greatest width, about 2 mm. */
export const SAME_WIDTH = 0.005;

/** The choice nearest to `share` of the greatest width: every outline is one of them at each end. */
export const nearestWidth = (share: number): WidthPresetId => {
  const far = (id: WidthPresetId): number => Math.abs(END_WIDTH[id] - share);
  return (Object.keys(END_WIDTH) as WidthPresetId[]).reduce((a, b) => (far(b) < far(a) ? b : a));
};

/**
 * The most a rail's bend may go up and back down again between an end and its straightest place, 1/cm, for a usual width
 * to be offered: a soft shoulder. More is a lump that shows.
 */
export const SOFT_BUMP = 2e-3;

/** What the panel's numbers may be set to, cm: from a child's board to a tow-in gun or a tandem. */
export const LENGTH_RANGE = { min: 120, max: 370 } as const;
export const WIDTH_RANGE = { min: 30, max: 80 } as const;
/** The width a foot from an end, as a share of the greatest. */
export const END_WIDTH_RANGE = { min: 0.4, max: 0.95 } as const;
