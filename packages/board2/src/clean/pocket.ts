// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What is routed into the board to hold a fin: one straight-sided pocket, as the body that fills it. A fin's box is one
 * of these or two. The fins say where they are; a STEP file has each as a body of its own beside the board, and the
 * board itself stays whole.
 */
type Vec3 = readonly [number, number, number];

export interface Pocket {
  /** In a shaper's words: "Front left fin box". */
  readonly name: string;
  /** The middle of its mouth, on the bottom, cm. */
  readonly at: Vec3;
  /** Unit vectors, square to each other: along it, to the nose, and from the mouth straight into the board. */
  readonly along: Vec3;
  readonly inward: Vec3;
  /** A slot with square ends, or a round plug, whose width and length are its diameter. */
  readonly shape: 'slot' | 'plug';
  /** cm. */
  readonly length: number;
  readonly width: number;
  readonly depth: number;
}
