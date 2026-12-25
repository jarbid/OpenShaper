// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the paper templates and the drawing for a cutter are written from: a board's lines as plain numbers in cm,
 * and the words to put beside them. x runs from the tail, y out from the stringer, z up.
 */
export interface SheetBoard {
  readonly name: string;
  /** The board's numbers, a line each. */
  readonly facts: readonly string[];
  /** The half outline, `[x, y, …]`, from the tail's end on the stringer to the nose's. */
  readonly outline: readonly number[];
  /** The stringer from the side, `[x, z, …]`, tail to nose: the deck, and the rocker, what a blank is cut to. */
  readonly deck: readonly number[];
  readonly rocker: readonly number[];
  /** The finished bottom there, where a concave is planed into it; without one it is the rocker. */
  readonly bottom?: readonly number[];
  /** Places named on the outline and the rocker: at each, the words under its line, a line each. */
  readonly stations: readonly {
    readonly x: number;
    /** The half width there, and the deck's height on the stringer: how far the line of the place is drawn. */
    readonly half: number;
    readonly top: number;
    readonly outline: readonly string[];
    /** Empty where the place is not on the stringer's side view. */
    readonly side: readonly string[];
  }[];
  /** Ticks every so far from the tail. */
  readonly marks: readonly { readonly x: number; readonly label: string }[];
  /** Each fin in plan, both of a pair; `side` is -1 for the right one, 0 for a centre fin. */
  readonly fins: readonly {
    readonly side: -1 | 0 | 1;
    /** The base on the bottom, `[x, y, x, y]`, back end then front. */
    readonly base: readonly number[];
    /** The mouth of each box, `[x, y, …]`, round once. */
    readonly boxes: readonly (readonly number[])[];
  }[];
  /** Cuts across: half of each, `[y, z, …]`, with the height of the bottom on the stringer there. */
  readonly cuts: readonly {
    /** Its name, where it is and how wide. */
    readonly label: readonly string[];
    readonly base: number;
    readonly line: readonly number[];
  }[];
}
