// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual fin setups, placed for the board they go on: how a shaper starts, before moving a fin by hand.
 *
 * The places are straight lines through what shapers and fin makers say for boards from 5'6 to 9'6, so that a setup fits
 * a shortboard and a longboard alike (`defaultFinConfig` seeds the same places on every length). The research, its sources
 * and the numbers no source gives are in `docs/design/feature-presets.md` 5. Lengths in this file are inches, as the
 * sources write them; a `FinConfig` holds centimetres.
 */
import {
  centerFin,
  finPair,
  type FinConfig,
  type FinProfile,
  type FinSetup,
  type FinSpec,
  type FinSystem,
} from './fins';

export type FinPresetId =
  | 'thruster'
  | 'quad'
  | 'twin'
  | 'keel-twin'
  | 'single'
  | '2+1'
  | '5-fin'
  | 'none';

/** One choice of the fin pick list. */
export interface FinPreset {
  readonly id: FinPresetId;
  readonly label: string;
  /** What it is and who it is for, in a sentence or two of a shaper's words. */
  readonly note: string;
}

export const FIN_PRESETS: readonly FinPreset[] = [
  {
    id: 'thruster',
    label: 'Thruster',
    note: 'Three fins of one size. Drive and hold in any wave: the usual shortboard setup.',
  },
  {
    id: 'quad',
    label: 'Quad',
    note: 'Two fins each side and none in the centre. Fast down the line, and holds in hollow waves.',
  },
  {
    id: 'twin',
    label: 'Twin',
    note: 'Two upright fins and none in the centre. Loose and quick in small waves.',
  },
  {
    id: 'keel-twin',
    label: 'Keel twin',
    note: 'Two long, low keels set far back. The classic fish: fast, with long smooth turns.',
  },
  {
    id: 'single',
    label: 'Single',
    note: 'One big fin, about an inch deep for every foot of board. Smooth and steady.',
  },
  {
    id: '2+1',
    label: '2 + 1',
    note: 'A centre fin with a small side bite each side. Mid-lengths and performance longboards.',
  },
  {
    id: '5-fin',
    label: '5-fin',
    note: 'Boxes for both, to ride as a thruster or as a quad.',
  },
  { id: 'none', label: 'No fins', note: 'No fins and no boxes.' },
];

/** What a setup's places depend on, cm. */
export interface FinPresetBoard {
  readonly length: number;
  /** How far the notch of a swallow or a fish is cut in from the tail tips; 0 for a tail with none. */
  readonly notch: number;
}

const CM = 2.54;

/** The least distance (in) from the bottom of a notch to the back of a centre fin. */
const NOTCH_CLEARANCE = 1;

/** Side fins are set this far in from the rail; a quad's rears a little more. */
const RAIL_INSET = 1.25;
const REAR_INSET = 1.875;

/** The fins of a preset on a board, in the units above. */
function finsOf(id: FinPresetId, length: number, notch: number): readonly FinSpec[] {
  /** Inches of length over a 6'0: the places are a 6'0's, and so much more for each inch. */
  const k = length - 72;
  const pair = (
    back: number,
    inset: number,
    toe: number,
    cant: number,
    depth: number,
    profile?: FinProfile,
  ): FinSpec[] => finPair(back * CM, inset * CM, depth * CM, toe, cant, profile);
  // a notch moves a centre fin forward by half its depth, and never leaves it hanging over the cut
  const centre = (back: number, depth: number, profile: FinProfile): FinSpec =>
    centerFin(
      (notch > 0 ? Math.max(back + notch / 2, notch + NOTCH_CLEARANCE) : back) * CM,
      depth * CM,
      profile,
    );
  const fronts = () => pair(11 + 0.1 * k, RAIL_INSET, 3, 6, 4.5);
  const rears = () => pair(6 + 0.06 * k, REAR_INSET, 2, 4, 4);
  const trailer = () => centre(3.5 + 0.045 * k, 4.5, 'thruster');
  switch (id) {
    case 'thruster':
      return [...fronts(), trailer()];
    case 'quad':
      return [...fronts(), ...rears()];
    case '5-fin':
      return [...fronts(), ...rears(), trailer()];
    case 'twin':
      return pair(10 + 0.06 * k, RAIL_INSET, 2.5, 5, 5.25);
    case 'keel-twin':
      return pair(6 + 0.03 * k, RAIL_INSET, 0, 1, 4.75, 'keel');
    case 'single':
      return [centre(6.25 + 0.014 * k, length / 12, 'single')];
    case '2+1':
      return [
        ...pair(11.5 + 0.09 * k, RAIL_INSET, 2.5, 6, 3.25),
        centre(7.5, length / 12 - 1, 'noserider'),
      ];
    case 'none':
      return [];
  }
}

const SETUP: Readonly<Record<FinPresetId, FinSetup>> = {
  thruster: 'thruster',
  quad: 'quad',
  twin: 'twin',
  'keel-twin': 'twin',
  single: 'single',
  '2+1': '2+1',
  '5-fin': '5-fin',
  none: 'none',
};

/** The usual fins of `id` on a board of this length and tail, in the fin system `system`. */
export const finPresetConfig = (
  id: FinPresetId,
  board: FinPresetBoard,
  system: FinSystem,
): FinConfig => ({
  setup: SETUP[id],
  system,
  symmetrical: true,
  fins: finsOf(id, board.length / CM, board.notch / CM),
});

/**
 * The choice a configuration reads as: its setup, whatever was moved since, and for two side fins whether they are keels.
 */
export function finPresetOf(config: FinConfig): FinPresetId {
  if (config.setup !== 'twin') return config.setup;
  const keels = config.fins.length > 0 && config.fins.every((f) => f.profile === 'keel');
  return keels ? 'keel-twin' : 'twin';
}
