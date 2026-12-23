// SPDX-License-Identifier: GPL-3.0-or-later
/** A small picture of a choice: line paths in a box 40 wide. */
export interface Picture {
  /** What the choice is about. */
  readonly line: string;
  /** Drawn faintly behind it: the rest of the board, or the ground. */
  readonly faint?: string;
  /** Drawn thick: fins. */
  readonly thick?: string;
  /** How high its box is: {@link PICTURE_HEIGHT} unless it says otherwise. */
  readonly height?: number;
}

export const PICTURE_HEIGHT = 28;
