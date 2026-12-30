// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the rail bands' sheets are written from: the flats at places along the board as plain numbers in cm, and the
 * words for them. `[y, z]` in a section: y out from the stringer, z up.
 */
export type BandSpot = readonly [y: number, z: number];

/** One flat at one place. `band` counts from 1 in cutting order; 0 is the tuck. */
export interface SheetFlat {
  readonly band: number;
  readonly from: BandSpot;
  readonly to: BandSpot;
  /** Its mark on the rail, cm up from the blank's bottom corner; band 1 and the tuck. */
  readonly up?: number;
  /** In from the corner, cm: of the deck, or for the tuck of the bottom. */
  readonly in: number;
  /** The words: the angle, and each mark with what it is measured from. */
  readonly angle: string;
  readonly marks: readonly string[];
}

export interface SheetBandPlace {
  /** cm from the tail. */
  readonly x: number;
  /** What the place is called and where it is, a line each in the table. */
  readonly title: readonly string[];
  readonly side: number;
  readonly top: number;
  readonly bottom: number;
  /** The finished half section, `[y, z, …]`. */
  readonly line: readonly number[];
  readonly flats: readonly SheetFlat[];
  /** What else is to be said of the place, a line each. */
  readonly notes: readonly string[];
}

export interface SheetBands {
  readonly name: string;
  /** Which side's rail, where the two differ. */
  readonly side?: 'Left' | 'Right';
  /** How the set was made, a line each. */
  readonly facts: readonly string[];
  /** What to watch out for, printed in red. */
  readonly warnings: readonly string[];
  /** The half outline, `[x, y, …]`, from the tail's end to the nose's. */
  readonly outline: readonly number[];
  readonly places: readonly SheetBandPlace[];
}
