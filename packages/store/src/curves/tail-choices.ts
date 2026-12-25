// SPDX-License-Identifier: GPL-3.0-or-later
/** The tails of a board of curves: those every editor offers, and the bat tail, which only this engine draws. */
import { TAIL_CHOICES as SHARED, type TailPresetId as SharedId } from '../tail-choices';

export type TailPresetId = SharedId | 'bat' | 'half-moon' | 'crescent' | 'own';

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
  {
    id: 'half-moon',
    label: 'Half moon',
    note: 'A deep round scoop between two tips. Holds like a swallow, with a softer release.',
  },
  {
    id: 'crescent',
    label: 'Crescent',
    note: 'A shallow round scoop between two tips.',
  },
  {
    id: 'own',
    label: 'Your own cut',
    note: 'Pull the tip along the outline, and the two points of the cut to the shape you want.',
  },
];
