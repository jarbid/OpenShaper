// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * All that the conversion has to know of an old board (docs/design/old-boards.md, 1): its left half, in cm, with the tail
 * at x = 0. Each kind of original has a small reader that gives this, and nothing else of it is ever looked at.
 */
import type { PanelName } from '../core/heights';
import type { Contour, FinSet, HardEdge, RailCurves } from '../core/types';
import type { Half } from './apart';

export type XY = readonly [x: number, y: number];

/** The board at one place along it. */
export interface OldSection {
  /** Half its width, a notch filled in. */
  readonly half: number;
  /** How far out from the stringer the deck and the bottom go: there the rail starts. */
  readonly edge: Readonly<Record<PanelName, number>>;
  /** The height `y` cm out from the stringer. Past its edge a panel runs straight on: what is beyond it is the rail. */
  height(which: PanelName, y: number): number;
  /** The rail's five numbers there. */
  readonly rail: Readonly<Record<keyof RailCurves, number>>;
}

/** A hard edge as the old board has it: the rail starts at this angle to the panel, degrees. */
export interface OldEdge extends Pick<HardEdge, 'seam' | 'places'> {
  readonly angle: number;
}

export interface OldBoard {
  readonly length: number;
  /** The outline's smooth pieces from the stringer at the tail to the stringer at the nose, each closely spaced points. */
  readonly pieces: readonly (readonly XY[])[];
  /** The radii of its corners: at the tail, between one piece and the next, at the nose. Null: it crosses the stringer squarely. */
  readonly corners: readonly (number | null)[];
  at(x: number): OldSection;
  /** What it has as records: the shapes cut into its bottom, which `at` leaves out, its edges and its fins. */
  readonly contours: readonly Contour[];
  readonly edges: readonly OldEdge[];
  readonly fins?: FinSet;
  /** What of it the new engine has no place for, in a shaper's words: "2 channels". */
  readonly leftOut: readonly string[];
  /** Its own surface, without what is left out. */
  surface(): Half;
}
