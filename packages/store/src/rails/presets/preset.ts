// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Presets: the usual choices a design step opens on, named the way shapers name them
 * (`docs/design/feature-presets.md`, which holds the research and the sources of every number).
 *
 * A list is data: its choices, how one is put on a board and how a board is read. A choice sets every number of its
 * feature on the whole board and is never stored: the name is read off the board, so it says what kind of tail, bottom or
 * rail a board has, whoever made it. Numbers changed by hand keep the name while the board is still that kind; a board that
 * is none of them reads `null`.
 */
import type { RailsBoard } from '@openshaper/board2';
import { sameData } from '../../same-data';

/** One choice of a list. */
export interface Preset<Id extends string = string> {
  readonly id: Id;
  /** Its name, as a button and an undo step write it. */
  readonly label: string;
  /** What it is and who it is for, in a sentence or two of a shaper's words. */
  readonly note: string;
}

/** A design step's pick list. */
export interface PresetList<Id extends string = string> {
  /** What is being chosen: the first word of the undo step ("Tail: Squash"). */
  readonly name: string;
  readonly choices: readonly Preset<Id>[];
  /** The board with the choice on it: `doc` itself when it changes nothing. */
  readonly apply: (doc: RailsBoard, id: Id) => RailsBoard;
  /** The choice the board reads as, or null when it is none of them. */
  readonly read: (doc: RailsBoard) => Id | null;
}

/** `next`, or `doc` itself when the two hold the same data, so that a choice that changes nothing is no undo step. */
export const unlessSame = (doc: RailsBoard, next: RailsBoard): RailsBoard =>
  sameData(doc, next) ? doc : next;

/** The board's length (cm): where its outline ends, the tail being at 0. */
export const lengthOf = (doc: RailsBoard): number => doc.outline.plus.knots.at(-1)!.p[0];

/** The board's width (cm, whole) at the widest control point of its plus side. */
export const widthOf = (doc: RailsBoard): number =>
  2 * Math.max(...doc.outline.plus.knots.map((k) => k.p[1]));

/** The choice of a list by its id. */
export const choiceOf = <Id extends string>(list: PresetList<Id>, id: Id): Preset<Id> =>
  list.choices.find((c) => c.id === id)!;
