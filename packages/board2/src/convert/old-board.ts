// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * All that the conversion has to know of an old board (docs/design/old-boards.md, 1): its left half, in cm, with the tail
 * at x = 0. Each kind of original has a small reader that gives this, and nothing else of it is ever looked at.
 */
import type { PanelName } from '../core/heights';
import type { Contour, FinSet, HardEdge, NotchEdge, RailCurves } from '../core/types';
import type { Half } from './apart';
import type { OldChannels } from './old-channels';

export type XY = readonly [x: number, y: number];

/** The board at one place along it. */
export interface OldSection {
  /** Half its width, a notch filled in. */
  readonly half: number;
  /** How far out from the stringer the deck and the bottom go: there the rail starts. */
  readonly edge: Readonly<Record<PanelName, number>>;
  /**
   * The height `y` cm out from the stringer, with the records of the bottom on it. Past its edge a panel runs straight on:
   * what is beyond it is the rail.
   */
  height(which: PanelName, y: number): number;
  /** The rail's five numbers there, the widest line's height counted between the heights of the two panels at the outline. */
  readonly rail: Readonly<Record<keyof RailCurves, number>>;
  /** The height its two ends aim at on the outline: a panel's own there, or one nearer the widest line where its edge is hard. */
  readonly corner: Readonly<Record<PanelName, number>>;
}

/** What the right side of a board has of its own, seen in a mirror: as if it were the left. */
export type OldSide = Pick<OldBoard, 'pieces' | 'corners' | 'at' | 'edges' | 'surface'>;

export interface OldBoard {
  readonly length: number;
  /** The right side, if it may differ from the left. All else here is of the left one. */
  readonly right?: OldSide;
  /** The outline's smooth pieces from the stringer at the tail to the stringer at the nose, each closely spaced points. */
  readonly pieces: readonly (readonly XY[])[];
  /** The radii of its corners: at the tail, between one piece and the next, at the nose. Null: it crosses the stringer squarely. */
  readonly corners: readonly (number | null)[];
  at(x: number): OldSection;
  /** What it has as records: the shapes cut into its bottom, its edges and its fins. */
  readonly contours: readonly Contour[];
  readonly channels?: OldChannels;
  readonly edges: readonly Pick<HardEdge, 'seam' | 'places'>[];
  readonly fins?: FinSet;
  /** The edge of a cut into its tail, if it cuts them otherwise than with a rail like the others. */
  readonly notch?: NotchEdge;
  /** What of it the new engine has no place for, in a shaper's words: "2 channels". */
  readonly leftOut: readonly string[];
  /** Its own surface, without what is left out. */
  surface(): Half;
  /**
   * The board without what a new one may have no room for: the cut through its tail, its channels, its other right side. It
   * says so among what is left out.
   */
  less?(): OldBoard;
}
