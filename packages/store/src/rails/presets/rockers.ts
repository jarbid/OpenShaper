// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rocker's two pick lists: low, medium or high at the nose, and at the tail. The numbers and their words are
 * `rocker-numbers.ts`'s. The curve between the ends stays the board's own (`board-dials.ts`).
 */
import type { RailsBoard } from '@openshaper/board2';
import {
  nearestRocker,
  ROCKER_CHOICES,
  SAME_HEIGHT,
  usualRocker,
  type RockerPresetId,
} from '../../rocker-numbers';
import { boardRocker, setBoardRocker, type BoardEnd } from '../board-dials';
import { chainLowest } from '../measure';
import { lengthOf, type PresetList } from './preset';

export type { RockerPresetId };

function list(end: BoardEnd, name: string): PresetList<RockerPresetId> {
  return {
    name,
    choices: ROCKER_CHOICES[end],
    apply: (doc: RailsBoard, id) => {
      const height = chainLowest(doc.rocker).z + usualRocker(end, id, lengthOf(doc));
      const now = boardRocker(doc, end)?.value ?? height;
      return Math.abs(now - height) <= SAME_HEIGHT ? doc : setBoardRocker(doc, end, height);
    },
    read: (doc) => {
      const dial = boardRocker(doc, end);
      return dial && nearestRocker(end, dial.value - chainLowest(doc.rocker).z, lengthOf(doc));
    },
  };
}

export const NOSE_ROCKER_PRESETS = list('nose', 'Nose rocker');
export const TAIL_ROCKER_PRESETS = list('tail', 'Tail rocker');
