// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the paper templates and the drawing for a cutter are written from: a board's lines as plain numbers in cm,
 * and the words to put beside them. x runs from the tail, y out from the stringer, z up.
 */
export interface SheetBoard {
  readonly name: string;
  /** The board's numbers, a line each. */
  readonly facts: readonly string[];
  /** The half outline, `[x, y, …]`, from the tail's end on the stringer to the nose's: where the sides differ, the left. */
  readonly outline: readonly number[];
  /**
   * The right half's own, y outward too, where it is not the mirror of the left: each side then has a template of its
   * own. `outline` and `stations` above are the left's.
   */
  readonly right?: Pick<SheetBoard, 'outline' | 'stations'>;
  /** The stringer from the side, `[x, z, …]`, tail to nose: the deck, and the rocker, what a blank is cut to. */
  readonly deck: readonly number[];
  readonly rocker: readonly number[];
  /** The finished bottom there, where a concave is planed into it; without one it is the rocker. */
  readonly bottom?: readonly number[];
  /** Places named on the outline and the rocker: at each, the words under its line, a line each. */
  readonly stations: readonly {
    readonly x: number;
    /**
     * The half width there, and the deck's height on the stringer: how far the line of the place is drawn. Without words
     * for the outline this side does not reach the place.
     */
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
  /** The edges of the channels on the left half in plan, `[x, y, x, y]`, tail to nose. The right half has their mirrors. */
  readonly lips?: readonly (readonly number[])[];
  /**
   * Cuts across: half of each, `[y, z, …]` y outward, with the height of the bottom on the stringer there. Where the
   * sides differ a cut is drawn whole, from `line`, the left half, and `right`.
   */
  readonly cuts: readonly {
    /** Its name, where it is and how wide. */
    readonly label: readonly string[];
    readonly base: number;
    readonly line: readonly number[];
    /** The right half, y outward too; either line is empty where its side does not reach there. */
    readonly right?: readonly number[];
  }[];
}
