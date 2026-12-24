// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The stored board of the new engine: a short list of curves, each a list of points it passes through
 * (docs/design/core-design.md, section 2). What the numbers mean is fixed by section 2.1 there: changing one
 * of its rules changes the shape of every saved board. Types only.
 *
 * A place along the board is a share of its length, 0 at the tail and 1 at the nose, so a resized board keeps
 * its proportions. Everything else is in cm, or a plain number where it says so.
 */

/** A point of a curve along the board: its place, and the curve's value there. */
export type CurvePoint = readonly [at: number, value: number];

/** A curve along the board: the smooth curve through these points, from the tail (0) to the nose (1). */
export type CurvePoints = readonly CurvePoint[];

/** What a smooth piece of the outline is to a shaper: the rail, or the edge of a cut tail or nose. */
export type OutlinePart = 'tail' | 'rail' | 'nose';

export interface OutlinePoint {
  readonly at: number;
  /** Distance out from the stringer. */
  readonly out: number;
  /**
   * The outline turns a corner here, rounded to this radius. Without it the outline runs smoothly through the
   * point; at its two ends, on the stringer, that means it crosses the stringer squarely.
   */
  readonly corner?: number;
}

/** One side of the outline, from the stringer at the tail round to the stringer at the nose. */
export interface OutlineCurve {
  readonly points: readonly OutlinePoint[];
  /** What each smooth piece is, tail to nose: one more than there are corners between the two ends. */
  readonly parts: readonly OutlinePart[];
}

/** A line running nose to tail beside the centre line, that shapes the deck or the bottom across the board. */
export interface CrossLine {
  /** How far out it runs, as a share of the line width (section 2.1, rule 4). */
  readonly share: number;
  /**
   * On the deck, how far it lies below the centre line, as a share of the board's thickness on the stringer there: 0.2 is
   * a fifth of the way down. On the bottom, how far it lies above the centre line, cm.
   */
  readonly points: CurvePoints;
}

/** The rail's five numbers, each a curve along the board. */
export interface RailCurves {
  /** The rail's width on the deck side, in from the outline. */
  readonly band: CurvePoints;
  /** How full it is there: a conic's shape number, 0.5 a parabola and near 1 a box. */
  readonly hardness: CurvePoints;
  /** Its width under the board. */
  readonly tuck: CurvePoints;
  /** How full it is there. */
  readonly tuckShape: CurvePoints;
  /** The height of its widest line, as a share of the way from the bottom's slope up to the deck's. */
  readonly apex: CurvePoints;
}

/** A hard line where the rail meets the deck or the bottom, that comes in and fades out along the board (section 2.1, rule 8). */
export interface HardEdge {
  readonly seam: 'deck' | 'bottom';
  /** How hard it is where it is at its hardest: 0 not at all, 1 fully. */
  readonly hard: number;
  /**
   * It comes in over the first two places and fades out over the last two. The first two both 0: it is hard from
   * the tail itself, all the way round its end. The last two both 1: the same at the nose.
   */
  readonly places: readonly [start: number, full: number, fade: number, end: number];
}

export interface CurvesBoard {
  readonly model: 'curves';
  readonly length: number;
  readonly outline: OutlineCurve;
  /** The bottom's height on the stringer. */
  readonly rocker: CurvePoints;
  /** The deck's height on the stringer. */
  readonly deck: CurvePoints;
  readonly deckLines: readonly CrossLine[];
  readonly bottomLines: readonly CrossLine[];
  readonly rail: RailCurves;
  readonly edges: readonly HardEdge[];
}
