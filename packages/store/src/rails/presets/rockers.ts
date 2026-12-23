// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rocker's two pick lists: low, medium or high at the nose, and at the tail. Nose rocker is about the same height on
 * boards of every length, so it is a height; tail rocker grows with the board, so it is a share of its length. The steps are
 * this project's, set round what the sources of `docs/design/feature-presets.md` 9 give. The curve between the ends stays the
 * board's own (`board-dials.ts`).
 */
import type { RailsBoard } from '@openshaper/board2';
import { boardRocker, setBoardRocker, type BoardEnd } from '../board-dials';
import { chainLowest } from '../measure';
import { lengthOf, type Preset, type PresetList } from './preset';

export type RockerPresetId = 'low' | 'medium' | 'high';

const IDS: readonly RockerPresetId[] = ['low', 'medium', 'high'];

/** The height (cm) of the nose over the board's lowest point: 3½, 4½ and 5½ in. */
const NOSE: Readonly<Record<RockerPresetId, number>> = { low: 8.9, medium: 11.4, high: 14 };

/** The height of the tail over the board's lowest point, as a share of the length: 1½, 2 and 2½ in on a 6'0. */
const TAIL: Readonly<Record<RockerPresetId, number>> = { low: 0.021, medium: 0.028, high: 0.035 };

/**
 * A rocker within a tenth of a millimetre (cm) of a choice's height is that choice. The lowest point the height is measured
 * from moves a little when either end is lifted, so that without it the same choice twice would be a change.
 */
const SAME_HEIGHT = 0.01;

/** The height (cm) of a choice at an end of `doc`, over the lowest point. */
const rise = (doc: RailsBoard, end: BoardEnd, id: RockerPresetId): number =>
  end === 'nose' ? NOSE[id] : TAIL[id] * lengthOf(doc);

function list(
  end: BoardEnd,
  name: string,
  notes: Record<RockerPresetId, string>,
): PresetList<RockerPresetId> {
  const labels: Record<RockerPresetId, string> = { low: 'Low', medium: 'Medium', high: 'High' };
  return {
    name,
    choices: IDS.map((id): Preset<RockerPresetId> => ({ id, label: labels[id], note: notes[id] })),
    apply: (doc, id) => {
      const height = chainLowest(doc.rocker).z + rise(doc, end, id);
      const now = boardRocker(doc, end)?.value ?? height;
      return Math.abs(now - height) <= SAME_HEIGHT ? doc : setBoardRocker(doc, end, height);
    },
    /** The choice whose height is nearest: every board with a rocker at that end is one of the three. */
    read: (doc) => {
      const dial = boardRocker(doc, end);
      if (dial === null) return null;
      const height = dial.value - chainLowest(doc.rocker).z;
      const far = (id: RockerPresetId) => Math.abs(rise(doc, end, id) - height);
      return IDS.reduce((best, id) => (far(id) < far(best) ? id : best));
    },
  };
}

export const NOSE_ROCKER_PRESETS = list('nose', 'Nose rocker', {
  low: 'Paddles easily and is fast on flat faces: fish, noseriders and small waves.',
  medium: 'For most waves and most boards.',
  high: 'Fits steep, hollow waves and late drops, and is slower on flat ones.',
});

export const TAIL_ROCKER_PRESETS = list('tail', 'Tail rocker', {
  low: 'Fast, with long drawn-out turns.',
  medium: 'A balance of speed and tight turns.',
  high: 'Tight turns in the pocket, with less speed on flat faces.',
});
