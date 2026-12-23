// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The fins' pick list on a rails board: the kernel's usual setups (`fin-presets.ts`), placed for the board's length and the
 * depth of its notch. The Fins panel, which every engine has, puts the same ones on through the shared fin actions.
 */
import type { JsonValue, RailsBoard } from '@openshaper/board2';
import {
  FIN_PRESETS,
  finPresetConfig,
  finPresetOf,
  noFins,
  type FinConfig,
  type FinPresetBoard,
  type FinPresetId,
} from '@openshaper/kernel';
import { lengthOf, unlessSame, type PresetList } from './preset';

/** The board's fins; a document without any has none. */
export const finsOf = (doc: RailsBoard): FinConfig =>
  doc.fins == null ? noFins() : (doc.fins as unknown as FinConfig);

/** What the places of a setup depend on: the board's length, and its notch, whose bottom is where the outline starts. */
export const tailOf = (doc: RailsBoard): FinPresetBoard => ({
  length: lengthOf(doc),
  notch: doc.outline.plus.knots[0]!.p[0],
});

export const FIN_CHOICES: PresetList<FinPresetId> = {
  name: 'Fins',
  choices: FIN_PRESETS,
  apply: (doc, id) => {
    const fins = finPresetConfig(id, tailOf(doc), finsOf(doc).system);
    return unlessSame(doc, { ...doc, fins: fins as unknown as JsonValue });
  },
  read: (doc) => finPresetOf(finsOf(doc)),
};
