// SPDX-License-Identifier: GPL-3.0-or-later
/** The tails of a board of curves: those every editor offers, and the bat tail, which only this engine draws. */
import { TAIL_CHOICES as SHARED, type TailPresetId as SharedId } from '../tail-choices';

export type TailPresetId = SharedId | 'bat';

export const TAIL_CHOICES: readonly {
  readonly id: TailPresetId;
  readonly label: string;
  readonly note: string;
}[] = [
  ...SHARED,
  {
    id: 'bat',
    label: 'Bat',
    note: 'Three points: one at each side and one in the middle. A wide tail that bites in turns.',
  },
];
