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

/** Left and right as you stand on the board and look to the nose: y > 0 is left. */
export type Side = 'left' | 'right';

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

/**
 * Where along the board something is there: it comes in over the first two places and fades out over the last two. The
 * first two both 0: it is there from the tail itself, all the way round its end. The last two both 1: the same at the nose.
 */
export type Places = readonly [start: number, full: number, fade: number, end: number];

/** A hard line where the rail meets the deck or the bottom, that comes in and fades out along the board (section 2.1, rule 8). */
export interface HardEdge {
  readonly seam: 'deck' | 'bottom';
  /** How hard it is where it is at its hardest: 0 not at all, 1 fully. */
  readonly hard: number;
  readonly places: Places;
  /** Its last two places go along with the front fins, until a hand moves one of them. The editor keeps it, not the engine. */
  readonly follows?: 'fins';
  /** Without it the edge is on both sides. */
  readonly side?: Side;
}

/** The edge of a cut into the tail. The deck runs down into it, and the bottom keeps a crisp corner. */
export interface NotchEdge {
  /** How far in from the cut the slope starts, cm, square to the cut: beside the tips, and where the cut is deepest. */
  readonly reach: readonly [tips: number, middle: number];
  /** How full the slope is, as the rail's hardness: 0.41 is a quarter round, less is nearer to straight. */
  readonly hardness: number;
  /** How hard the line is that it starts with: 0 the deck rolls over, 1 a bevel. */
  readonly line: number;
  /** The upright edge left under it, as a share of the way from the bottom up to the deck. */
  readonly upright: number;
}

/**
 * What is cut into the bottom besides its own shape, or raised to the rails (section 2.1, rules 9 and 11). Several add
 * up. Channels have edges, and a side has one set of them.
 */
export type Contour = {
  /** How deep it is where it is fully there, cm: a hollow in its middle, a vee at the rail, a channel at its deepest line. */
  readonly depth: CurvePoints;
  readonly places: Places;
} & (
  | {
      /** One hollow across the stringer, */
      readonly kind: 'concave';
      /** as far out as this share of the line width. */
      readonly out: number;
    }
  | {
      /** Two hollows side by side, each */
      readonly kind: 'double';
      /** between these shares of it. */
      readonly from: number;
      readonly to: number;
      /** The one hollow alone. Without it there is one on each side. */
      readonly side?: Side;
    }
  | {
      /** The bottom rises to both rails */
      readonly kind: 'vee';
      /** from a keel on the stringer that is rounded this far out. */
      readonly keel: number;
    }
  | {
      /** Straight channels on each side of the stringer, side by side, */
      readonly kind: 'channels';
      /** this many. */
      readonly each: number;
      /** How far out the first one's inner edge and the last one's outer edge are where they start, */
      readonly front: readonly [inner: number, outer: number];
      /** and at their other end, or at the tail. Both as shares of the line width where they start. */
      readonly back: readonly [inner: number, outer: number];
      /** The flat between two of them, as a share of a channel's width. 0: they share an edge. */
      readonly land: number;
      /** Across it, a channel is a wedge with its steep wall toward the rail, an arc, or a flat floor between two walls. */
      readonly profile: 'wedge' | 'round' | 'flat';
      /** How wide a wall is, as a share of the channel's width. An arc has none. */
      readonly wall: number;
      /** The channels of one side alone. Without it both sides have them. */
      readonly side?: Side;
    }
);

/** A fin under the board, or a pair of them. Its angles are in degrees. */
export interface Fin {
  /** On the stringer, one on each side of it, mirrored, or alone on one side. */
  readonly where: 'centre' | 'pair' | Side;
  /** The back of its base. */
  readonly at: number;
  /** How far in from the outline that is; 0 on the stringer. */
  readonly inset: number;
  /** The length of its base, and how far it stands out of the bottom. */
  readonly base: number;
  readonly depth: number;
  /** How much further back it leans than its blade's own outline does. */
  readonly sweep: number;
  /** How far its front turns in to the stringer, and how far its tip leans out. */
  readonly toe: number;
  readonly cant: number;
  /** Which of the usual outlines its blade has, and how it is foiled. */
  readonly blade: 'side' | 'single' | 'noserider' | 'keel';
  readonly foil: 'flat' | '80/20' | '50/50';
}

export interface FinSet {
  /** What holds them, which says what is routed into the board. */
  readonly system: 'glass-on' | 'fcs-ii' | 'fcs-fusion' | 'fcs-x2' | 'futures';
  readonly fins: readonly Fin[];
  /** The long box of a single fin or a noserider. Without it the usual one, a US box of 10 1/2 inches. */
  readonly longBox?: 'us-8.5' | 'fcs-10' | 'futures-10.75' | 'futures-8';
}

/** What the right side has of its own. What is not here is the left side's, mirrored (docs/design/core-two-sides.md). */
export interface OtherSide {
  /** From the same point on the stringer to the same point as the left side's. */
  readonly outline?: OutlineCurve;
  readonly rail?: RailCurves;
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
  readonly contours?: readonly Contour[];
  readonly rail: RailCurves;
  readonly edges: readonly HardEdge[];
  /** Without it the rail runs on round a cut into the tail. */
  readonly notch?: NotchEdge;
  /** Without it the board has no fins and no boxes. The surface does not know of them. */
  readonly fins?: FinSet;
  /** Without it both sides have the one outline and the one rail. */
  readonly right?: OtherSide;
}
