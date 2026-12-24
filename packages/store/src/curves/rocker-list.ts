// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual rockers of a board of curves: those every editor has (`../rocker-numbers.ts`), and for the tail one flatter
 * still, which the older editor has no board for. Its source is in `docs/design/feature-presets.md` 9.
 */
import * as shared from '../rocker-numbers';
import type { BoardEnd } from '../rocker-numbers';

export type RockerPresetId = 'flat' | shared.RockerPresetId;

export interface RockerChoice {
  readonly id: RockerPresetId;
  /** Its name, as a button and an undo step write it. */
  readonly label: string;
  /** What it is and who it is for, in a sentence or two of a shaper's words. */
  readonly note: string;
}

/** The height of a flat tail over the lowest point, as a share of the length: 0.8 in on a 5'6. */
const FLAT = 0.0125;

export const ROCKER_CHOICES: Readonly<Record<BoardEnd, readonly RockerChoice[]>> = {
  nose: shared.ROCKER_CHOICES.nose,
  tail: [
    {
      id: 'flat',
      label: 'Flat',
      note: 'Planes early and glides a long way, and turns wide: mini Simmons.',
    },
    ...shared.ROCKER_CHOICES.tail,
  ],
};

/** The height (cm) over the lowest point of a choice at an end of a board of this length. */
export const usualRocker = (end: BoardEnd, id: RockerPresetId, length: number): number =>
  id === 'flat' ? FLAT * length : shared.usualRocker(end, id, length);

/** The choice whose height is nearest `rise`, cm over the lowest point: every rocker is one of them. */
export const nearestRocker = (end: BoardEnd, rise: number, length: number): RockerPresetId => {
  const far = (id: RockerPresetId): number => Math.abs(usualRocker(end, id, length) - rise);
  return ROCKER_CHOICES[end]
    .map((c) => c.id)
    .reduce((best, id) => (far(id) < far(best) ? id : best));
};
