// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the spec sheet is written from: the words as they are to be printed, and the board's lines as plain numbers in
 * cm. x runs from the tail, y out from the stringer, z up.
 */
import type { SheetBoard } from './board';

/** A title and what is under it. */
export interface SpecBlock {
  readonly title: string;
  readonly rows: readonly (readonly [label: string, value: string])[];
}

export interface SheetSpec {
  readonly name: string;
  /** The board in one line, the way it is spoken of. */
  readonly headline: string;
  /** Who shaped it, for whom and when, as far as that is said; and a note. */
  readonly said: readonly string[];
  readonly outline: readonly number[];
  /** The right side's, where it differs. */
  readonly right?: readonly number[];
  readonly deck: readonly number[];
  readonly bottom: readonly number[];
  readonly fins: SheetBoard['fins'];
  readonly cuts: SheetBoard['cuts'];
  /** All the board's numbers, in groups. */
  readonly numbers: readonly SpecBlock[];
  /** A table of the places along the board: its heading and a row each. */
  readonly places: {
    readonly head: readonly string[];
    readonly rows: readonly (readonly string[])[];
  };
  /** The bottom and the fins in words, a line each. */
  readonly words: readonly { readonly title: string; readonly lines: readonly string[] }[];
}
