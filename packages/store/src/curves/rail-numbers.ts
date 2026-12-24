// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the usual rails of a board of curves are made of, with their sources in `docs/design/feature-presets.md` 7: the
 * rail's five numbers at four places along the board, and whether the tail has a hard edge.
 */
import { RAIL_CHOICES as SHARED, type RailChoice, type RailPresetId } from '../rail-choices';

/** Where a rail's numbers are given, as shares of the length: the tail, the front fins, the middle and the nose. */
export const RAIL_PLACES = [0, 0.2, 0.5, 1] as const;

/** Its width on the deck, how full it is there, its width under the board, how full that is, and how high it is widest. */
export type RailRow = readonly [
  band: number,
  hardness: number,
  tuck: number,
  tuckShape: number,
  apex: number,
];

export interface UsualRail {
  /** At {@link RAIL_PLACES}. */
  readonly rows: readonly [tail: RailRow, fins: RailRow, middle: RailRow, nose: RailRow];
  readonly hardTail: boolean;
}

/**
 * In the middle each is the app's rail of that name. A hard tail keeps its tuck narrow as far as the front fins, since an
 * edge is only sharp where the bottom does not roll up before it: 50 to 65 degrees on the starting boards as they open. The
 * numbers between are ours, chosen so that each curve goes evenly from one rail to the next with no point more.
 */
export const USUAL_RAILS: Readonly<Record<RailPresetId, UsualRail>> = {
  '60-40-hard': {
    rows: [
      [1.2, 0.55, 0.2, 0.6, 0.35],
      [1.8, 0.52, 0.4, 0.55, 0.37],
      [2.2, 0.5, 1.2, 0.45, 0.4],
      [1.2, 0.5, 0.8, 0.45, 0.4],
    ],
    hardTail: true,
  },
  '60-40-soft': {
    rows: [
      [1.2, 0.5, 0.8, 0.45, 0.4],
      [1.8, 0.5, 1.05, 0.45, 0.4],
      [2.2, 0.5, 1.2, 0.45, 0.4],
      [1.2, 0.5, 0.8, 0.45, 0.4],
    ],
    hardTail: false,
  },
  '50-50-hard': {
    rows: [
      [1.2, 0.55, 0.2, 0.6, 0.35],
      [1.9, 0.52, 0.55, 0.55, 0.4],
      [2.4, 0.5, 2, 0.45, 0.5],
      [1.4, 0.5, 1.2, 0.45, 0.5],
    ],
    hardTail: true,
  },
  '50-50-soft': {
    rows: [
      [1.5, 0.5, 1.8, 0.45, 0.5],
      [2.2, 0.5, 2.8, 0.45, 0.5],
      [2.6, 0.5, 3.6, 0.45, 0.5],
      [1.5, 0.5, 1.8, 0.45, 0.5],
    ],
    hardTail: false,
  },
  'down-hard': {
    rows: [
      [1.2, 0.55, 0.15, 0.6, 0.22],
      [1.9, 0.55, 0.28, 0.55, 0.22],
      [2.4, 0.55, 0.8, 0.5, 0.22],
      [1.2, 0.5, 0.6, 0.5, 0.25],
    ],
    hardTail: true,
  },
  'boxy-hard': {
    rows: [
      [1, 0.65, 0.2, 0.65, 0.4],
      [1.1, 0.7, 0.4, 0.7, 0.45],
      [1.2, 0.7, 1, 0.7, 0.5],
      [1, 0.6, 0.8, 0.6, 0.5],
    ],
    hardTail: true,
  },
};

/** The names every editor has. The down rail's edge along the whole board is the older editor's. */
export const RAIL_CHOICES: readonly RailChoice[] = SHARED.map((c) =>
  c.id === 'down-hard'
    ? {
        ...c,
        note: 'The widest point is near the bottom, and the rail turns under tightly. Fast and lively, and less forgiving.',
      }
    : c,
);

/**
 * Where the usual hard edge begins to fade, cm from the tail, and over how much: from the front fins of a thruster, whose
 * backs are 11 in from the tail on a 6'0 and a tenth of an inch more for each inch of length, a base 4.7 in long
 * (section 5). An edge on a board with a pair of fins follows its own instead (`followFins`).
 */
const INCH = 2.54;
export const usualEdgeEnd = (length: number): number => INCH * (15.7 + 0.1 * (length / INCH - 72));
export const EDGE_FADE = 15;
