// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual fin setups of a board of curves, placed for the board they go on. The places are straight lines through what
 * shapers and fin makers say, with the sources and the numbers no source gives in `docs/design/feature-presets.md` 5.
 * Lengths here are inches, as the sources write them; a board holds cm.
 */
import type { Fin } from '@openshaper/board2/core';

export type FinPresetId =
  | 'thruster'
  | 'quad'
  | 'twin'
  | 'keel-twin'
  | 'single'
  | '2+1'
  | '5-fin'
  | 'none';

export const FIN_CHOICES: readonly {
  readonly id: FinPresetId;
  readonly label: string;
  readonly note: string;
}[] = [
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
  { id: '5-fin', label: '5-fin', note: 'Boxes for both, to ride as a thruster or as a quad.' },
  { id: 'none', label: 'No fins', note: 'No fins and no boxes.' },
];

const CM = 2.54;
/** The least distance from the bottom of a notch to the back of a centre fin, inches. */
const NOTCH_CLEARANCE = 1;
/** How far in from the rail the side fins are, and a quad's rears, inches. */
const RAIL_INSET = 1.25;
const REAR_INSET = 1.875;

/**
 * A setup's fins on a board `length` cm long whose tail is notched `notch` cm in from its tips (0 where it is not). The
 * pairs come first, front before rear, and the centre fin last. A base no source gives is our own.
 */
export function usualFins(id: FinPresetId, length: number, notch: number): Fin[] {
  const inches = length / CM;
  /** Inches of length over a 6'0: the places are a 6'0's, and so much more for each inch. */
  const k = inches - 72;
  const pair = (
    back: number,
    inset: number,
    [toe, cant]: readonly [number, number],
    [base, depth]: readonly [number, number],
    blade: Fin['blade'] = 'side',
  ): Fin => ({
    where: 'pair',
    at: (back * CM) / length,
    inset: inset * CM,
    base: base * CM,
    depth: depth * CM,
    sweep: 0,
    toe,
    cant,
    blade,
    foil: '80/20',
  });
  // a notch moves a centre fin forward by half its depth, and never leaves it hanging over the cut
  const centre = (back: number, [base, depth]: readonly [number, number], blade: Fin['blade']) => {
    const cut = notch / CM;
    const at = cut > 0 ? Math.max(back + cut / 2, cut + NOTCH_CLEARANCE) : back;
    return {
      ...pair(at, 0, [0, 0], [base, depth], blade),
      where: 'centre' as const,
      foil: '50/50' as const,
    };
  };
  const fronts = () => pair(11 + 0.1 * k, RAIL_INSET, [3, 6], [4.7, 4.5]);
  const rears = () => pair(6 + 0.06 * k, REAR_INSET, [2, 4], [4.2, 4]);
  const trailer = () => centre(3.5 + 0.045 * k, [4.7, 4.5], 'side');
  switch (id) {
    case 'thruster':
      return [fronts(), trailer()];
    case 'quad':
      return [fronts(), rears()];
    case '5-fin':
      return [fronts(), rears(), trailer()];
    case 'twin':
      return [pair(10 + 0.06 * k, RAIL_INSET, [2.5, 5], [5.2, 5.25])];
    case 'keel-twin':
      return [pair(6 + 0.03 * k, RAIL_INSET, [0, 1], [6.5, 4.75], 'keel')];
    case 'single':
      // an inch of fin for every foot of board; on this base its long box is where the sources put it
      return [centre(6.25 + 0.014 * k, [7, inches / 12], 'single')];
    case '2+1':
      return [
        pair(11.5 + 0.09 * k, RAIL_INSET, [2.5, 6], [3.5, 3.25]),
        centre(7.5, [0.8 * (inches / 12 - 1), inches / 12 - 1], 'noserider'),
      ];
    case 'none':
      return [];
  }
}
