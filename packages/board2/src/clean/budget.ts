// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The one tolerance budget of the clean surface (docs/design/clean-model.md,
 * section 7). Every tolerance and numerical guard `src/clean/` uses is here, in cm unless stated, so the budget can be
 * read, and argued with, in one place.
 *
 * The budget runs end to end:
 *
 * - **Import.** Each design curve is fitted once, from today's board, to `curveFit` (a length) or
 *   `lawFit` (a dimensionless number: a conic's rho, the apex fraction, a slope, a contour
 *   drop). A dimensionless law's tolerance is chosen so that its effect on the surface is under
 *   `curveFit`: a rho or an apex fraction off by 1e-3 moves a rail point by at most about 1e-3
 *   times the rail's height or band (under 3 cm), so 0.03 mm.
 * - **Construction.** Exact: the across solve meets its lines to the solver's own constraint
 *   tolerance (geom's `DEFAULT_TOLERANCES.constraint`), far below anything here.
 * - **Continuity.** The plan's target for a seam that is not a designed crease: a tangent angle
 *   of at most `g1Degrees`; curvature jumps are reported, not judged.
 */

export const CLEAN_BUDGET = {
  /** Fit of a length-valued design curve (the outline, a height law, the band), cm: 0.05 mm. */
  curveFit: 0.005,
  /** Fit of a dimensionless law (rho, apex, slope, contour drop). */
  lawFit: 1e-3,
  /** The largest tangent angle at a seam that is not a designed crease, degrees (one-model-plan.md, section 7). */
  g1Degrees: 0.05,
  /**
   * The factor by which the rail's speed on one side of its apex may differ from the other's
   * (the ratio of the two sides' lines' chords over their steps in v, either way up) where the rail
   * is held to be one C2 piece (docs/design/clean-reduced.md). Past it the body ends and the cap
   * takes over. A rail held to ratio 1 folds on the Shortboard's tail where this ratio reaches
   * about 4; the fish and the swallow never pass 1.6. A design margin of 2 on the first.
   */
  apexRatio: 2,
  /**
   * The radius (cm) round each fill corner within which the fill/ring seam's angle is reported,
   * not gated (docs/design/clean-ends.md, sections 3.3 and 4): the corner is 180 degrees, G1 is
   * exact at the point and approximate round it.
   */
  cornerZone: 1,
  /**
   * The fill's height against today's in the board's end zones (cm; docs/design/clean-ends.md,
   * section 4): the acceptance reads it at 0.1 to 3 cm from the tail and 1 mm in from the outline.
   * A study gate. Its extent along the board is not set here (section 7.7 reads it within the
   * plan map's end blends); the body is held to `curveFit`.
   */
  endThickness: 0.03,
} as const;

/**
 * The one-time conversion of a template or imported board to the clean surface
 * (docs/design/one-time-conversion-plan.md, section 2). Owner-confirmed 2026-12-16:
 * "0.3 cm max and 0.1 cm typical". It is a separate budget, not a loosening of CLEAN_BUDGET: the
 * engine's own checks (joins, curvature, flips) keep CLEAN_BUDGET's G1/G2 limits.
 */
export const CONVERSION_BUDGET = {
  /** Largest deviation of the converted surface from the original board anywhere, cm (3 mm). */
  maxDeviation: 0.3,
  /** Typical deviation (the 95th percentile of the samples), cm (1 mm). */
  typicalDeviation: 0.1,
  /** Largest deviation of the bottom's own shape, its vee and hollows, from rail to rail, cm (0.5 mm). */
  bottom: 0.05,
} as const;

/**
 * The notch trim's two gates (docs/design/convert-features.md, section 4): the gap between a fill's notch edge and the
 * ring's foot, and the angle between their tangent planes along it outside `cornerZone`. Proposed, owner call 8 pending
 * (G1 with G2 reported, or extra rows for G2); a new export beside the others, so `CLEAN_BUDGET` and `CONVERSION_BUDGET` are unchanged.
 */
export const NOTCH_TRIM_BUDGET = {
  /** Largest gap between the fill's notch edge and the ring's foot, cm (1e-4 cm = 1 micrometre). */
  trimGap: 1e-4,
  /** Largest tangent-plane angle across the notch edge outside `cornerZone`, degrees (`CLEAN_BUDGET.g1Degrees`'s value). */
  trimDegrees: 0.05,
} as const;

/**
 * PROPOSED, owner call 1 of docs/design/convert-features.md (section 7) is pending: the feature gate of the one-time
 * conversion. Over a bottom feature's support, the converted bottom less the original (the authored panel plus the
 * feature's own relief) is at most `share` times that feature's authored peak depth and at most `cm`. A separate
 * budget: `CLEAN_BUDGET` and `CONVERSION_BUDGET` above are unchanged. `CONVERSION_BUDGET` alone cannot tell whether a
 * feature survived: its depths (0.2 to 0.35 cm) are about its own 0.3 cm maximum.
 */
export const FEATURE_GATE = {
  /** Largest miss as a share of the feature's authored peak depth. */
  share: 0.1,
  /** Largest miss, cm. */
  cm: 0.03,
} as const;

/**
 * Proposed, coordinator values pending owner review (docs/design/convert-decisions-1.md, sections A and D): the channel
 * criterion of rung R1c. Per column across the feature band, the converted bottom is judged against the closed form's
 * curvature `c_ref`, whose jump lines (a channel's edges, where the authored bump is C1 and not C2) are known analytically.
 * The height gate (`FEATURE_GATE`) is read as well; none of the budgets above is changed.
 */
export const CHANNEL_CRITERION = {
  /** Farther than `zoneSpans` W spans from every jump line: largest |c - c_ref|, 1/cm. */
  awayCurvature: 0.5,
  /** The same region: largest angle between the converted and the closed form's slope across, degrees. */
  awaySlopeDegrees: 1,
  /** Half width of the zone round a jump line, in W spans (local, in cm of y). */
  zoneSpans: 2,
  /** Inside the zone: largest slope wiggle, degrees (coordinator proposal, the owner left it to review). */
  zoneSlopeDegrees: 7,
  /** Inside the zone: largest height wiggle (the deviation less its straight trend across the zone), cm = 0.05 mm. */
  zoneHeightCm: 0.005,
  /** The W spacing the owner chose (cm of y). */
  spacing: 0.1,
  /** Largest sample spacing across the band the closed-form comparison assumes, cm. */
  sampleSpacing: 0.03,
} as const;

/**
 * The plan heading of a panel's own foot at its nose corner, radians (at its tail corner, the mirror's): half way
 * from straight across to along the board (corners.ts). A construction constant, not a tolerance.
 */
export const CORNER_HEADING = (3 * Math.PI) / 4;

/** The panels of a notched tail (notch.ts; docs/design/clean-notch.md). Construction constants, not tolerances. */
export const NOTCH = {
  /** The panels' lines ease into the notch over this many notch depths (they fold on the stringer below about 2.4). */
  blend: 3,
} as const;

/** The deck and the bottom on the ring (panels.ts). A construction constant, not a tolerance. */
export const PANELS = {
  /** A span of the ring is halved at most this many times where the seam's angle asks for it. */
  halvings: 2,
  /**
   * The longest span a panel starts with at a corner, cm; the next ones widen from it (`gradedKnots`). An authored
   * deck can turn by 25 degrees in its last half centimetre before the rail.
   */
  endSpan: 0.25,
} as const;

/** The fold test's guards (folds.ts). */
export const FOLD = {
  /** `|Su x Sv|` below this is a pole: no normal there, the sample is skipped and counted. */
  pole: 1e-14,
  /** A panel's plan Jacobian has the wrong sign where the sine of its plan angle is below minus this. */
  planSine: 1e-9,
} as const;

/**
 * The construction's numerical guards: rounding slacks, difference steps and energies small enough not
 * to show in the surface. None is a tolerance on the board's shape.
 */
export const GUARD = {
  /** How far off the stringer the dense loop's first vertex may read, cm. */
  onStringer: 1e-9,
  /** Bending weight of every law fit (geom's scaled metric); its effect is reported by the held-out errors. */
  lawBend: 1e-12,
  /** Past 1 by this, so that a sample at s = 1 counts in the last knot span. */
  spanEnd: 1e-12,
  /** Two values of w this close are the same row. */
  sameRow: 1e-12,
  /** The slack (cm of arc) on the edges of a window along the outline, against rounding at its cut-off. */
  windowSlack: 1e-9,
  /** The step of the central differences that read a panel's gradient, cm. */
  gradientStep: 1e-4,
  /** A half width below this is the stringer (the panel's `u` is 0 there), cm. */
  tipWidth: 1e-6,
  /**
   * The corner blocks' bending energy against their ties' least squares (geom's fair solver:
   * stiffness 1 toward the ties' mean, this weight on the sheet's bending, parametric metric). A
   * construction constant: the corner's G1 at the point is exact whatever it is.
   */
  cornerBend: 1e-6,
  /** A section's point is on its plane when it is this close, cm (section.ts). */
  onPlane: 1e-9,
  /** The step in s when the corners' 45-degree points on the outline are looked for. */
  cornerScan: 1e-3,
} as const;

/** The lines read off the surface for paper and for a cutter (drawing.ts). */
export const DRAWING = {
  /** How far the straight line between two points may lie from the line on the surface, cm: 0.05 mm. */
  chord: 0.005,
  /** Places for a cross-section nearer to each other than this are one, cm. */
  samePlace: 1,
} as const;

/** The flats of the rails (bands.ts). */
export const BANDS = {
  /**
   * How far the section a flat is laid against may lie from the surface, cm: 1 micrometre. A flat is laid on the
   * outermost of the section's points, so it cuts into the surface by at most this.
   */
  chord: 1e-4,
  /**
   * The outer part of a half section, as a share of the half width: the bottom a mark is measured up from is the lowest
   * point there, where a straight edge laid on the rail's side of the bottom rests.
   */
  railPart: 0.45,
  /** A flat that takes less than this at its deepest is not worth a plane, cm: 0.5 mm. */
  nothing: 0.05,
  /** A mark by hand that takes more than this off the finished board is said to cut into it, cm: 0.1 mm. */
  damage: 0.01,
  /** The angles the flats of least foam are chosen among: from, to, and apart by, degrees. */
  angles: { least: 3, most: 87, step: 0.5 },
  /** Two such flats differ by at least this, degrees: nearer ones are one stroke of the plane. */
  apart: 4,
} as const;

/** How finely the surface is sampled to be drawn (mesh.ts). The surface itself does not depend on it. */
export const DISPLAY = {
  /** Largest step along the board's edge, cm. */
  step: 1,
  /** Largest turn of the outline, or of a panel's edge, between two samples, radians (4 degrees). */
  turn: 0.07,
  /** How far the straight line between two samples may lie from the outline or a panel's edge, cm: the turn alone decides. */
  sag: Infinity,
  /** Steps across each half of the deck and the bottom, stringer to rail, besides the ends' own. */
  acrossHalf: 24,
  /** At least so many steps across each strip of a bottom with channels in it. */
  strip: 8,
  /** Rows of the rail from the deck's band edge to the apex, and from the apex to the tuck's edge. */
  bandRows: 12,
  tuckRows: 10,
  /** Whether the curvatures are read too. */
  curvature: true,
  /** A row of the deck closer to one the ends need than this share of a step is left out. */
  crowd: 0.4,
  /** A section asked for at the board's very end is taken this far in from it, cm: at the end itself it has no height. */
  endInset: 0.01,
} as const;

/** How finely a board is drawn. */
export type Detail = Readonly<
  Record<'step' | 'turn' | 'sag' | 'acrossHalf' | 'strip' | 'bandRows' | 'tuckRows', number>
> & { readonly curvature: boolean };

/**
 * The same surface while it is dragged. Its normals are exact here too, so all that coarsens is its silhouette, by
 * about 0.2 mm: well under a dot of the screen where the whole board is in view.
 */
export const DRAG_DISPLAY: Detail = {
  step: 5,
  turn: 0.35,
  sag: 0.02,
  acrossHalf: 8,
  strip: 4,
  bandRows: 6,
  tuckRows: 5,
  curvature: false,
};

/** The same surface as a file of triangles for a printer (stl.ts). */
export const STL_DETAIL = {
  /**
   * How far its straight lines along the board, and those across it, may lie from the surface, cm. The two together
   * keep the triangles about as near as the lines for paper are, within 0.05 mm; `stl.test.ts` measures it.
   */
  near: DRAWING.chord / 2,
  /** A line across the board nearer to the last than this share of the step that is right there is left out. */
  crowd: 0.5,
  /** Two lines along it are at least this share of the width apart: a few of the file's steps on a nose of 4 mm. */
  apart: 5e-4,
  curvature: false,
} as const;

/**
 * The steps of that file's numbers, mm: the finest it can hold along a whole board, up to 4 m. Its format holds finer
 * ones near the stringer, where they would tell apart what is in one place.
 */
export const STL_STEP = 2 ** -12;

/**
 * How far the body of a fin's pocket stands out of the bottom in a STEP file, cm. A CAD program cuts it out of the board
 * cleanly only where its mouth is clear of the bottom: one that just touches it is a hard case for them.
 */
export const POCKET_OUT = 0.5;

/**
 * How far the straight pieces along a fin box's arcs may lie off them, cm: `drawn` on paper and in DXF, `checked` where
 * what fits under a box is read, and `step` the furthest there between two places looked at along a straight side.
 */
export const BOX_OUTLINE = { drawn: 0.005, checked: 0.02, step: 1 } as const;

/**
 * The faces that show the boxes on the bottom in 3D, cm: their outline as near to its arcs as `chord` with a vertex every
 * `step` at least, the mouth `proud` of the bottom so that it is not lost in it, and the slots that much out of the mouth.
 */
export const BOX_MARK = { chord: 0.02, step: 2, proud: 0.01 } as const;

/**
 * How many points a section drawn to be edited has for each cell it goes through, by the part it is on: the rail, the deck
 * and the bottom (section.ts), whose hollows are drawn ten times too deep. The cells are a drag's; the points between are
 * the surface's own.
 */
export const CUT = { ring: 4, deck: 2, bottom: 8 } as const;

/**
 * What the numbers of a stored board mean (docs/design/core-design.md, 2.1). They are part of the file's
 * meaning and not tolerances: changing one changes the shape of every saved board, so it needs a new file
 * version.
 */
export const CURVES = {
  /**
   * Rule 4, the line width. The rail's reach is cut into stretches at these shares of it, tail to nose; the
   * width follows each stretch's mean, and is never much under `least` of the whole rail's mean: the two are
   * joined as `(w^power + (least mean)^power)^(1/power)`.
   */
  lineWidth: {
    stretches: [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1],
    least: 0.15,
    power: 4,
  },
  /** Rule 5: how far out the deck and the bottom are defined, as a share of the line width. */
  reach: 1.4,
  /**
   * Rule 6, the rail's room (clean-ends.md, 3.1.1): a width takes at most about `share` of the room, the two
   * joined with the power `soft`; the room grows by at most `grade` per cm along the outline and is averaged
   * over a bell curve `smooth` cm wide.
   */
  room: { share: 0.72, soft: 5, grade: 0.3, smooth: 0.35 },
  /** Rule 7: the upright handle at the widest line, in heights of its quarter, where the curvature there is 0. */
  handle: 0.5,
  /**
   * Rule 8, a fully hard edge: the strip beside it points this share of the way from its corner up to the widest
   * line, and has this shape number.
   */
  edge: { up: 2 / 3, shape: 0.65 },
  /**
   * The edge of a notch (core-notch-edges.md, 3 and 4). The rail goes over to it along the first `goes` cm of the cut,
   * or up to its deepest place if that is nearer, and its width under the board closes to `tuck`. The room for its
   * slope grows by up to `grade` per cm, `opens` cm on from the tip, and where the cut is deepest it takes this `share`.
   */
  notch: { goes: 4, tuck: 0.05, opens: 8, grade: 0.6, share: 1 },
  /**
   * Two different sides (core-two-sides.md, 3.2 and 3.3). Their line widths are joined as
   * `((left^power + right^power) / 2)^(1/power)`. The rail goes over from the one's to the other's in the last `over` cm
   * before the stringer and the first beyond it, along the outline.
   */
  sides: { power: 8, over: 10 },
} as const;

/** How near the new engine's surface keeps to the exact shape of 2.1, square to itself (core-design.md, 3.1). */
export const CURVES_BUDGET = {
  /** The rail ring between its stations, cm. At its stations it is exact. */
  ring: 0.001,
  /** The deck and the bottom, cm. Their edge is the ring's, itself off by up to `ring`. */
  panel: 0.002,
} as const;

/** What a stored board may ask for (validate.ts and outline.ts). A board outside is refused with the place. */
export const CURVES_LIMITS = {
  /** Two points of a curve lie at least this far apart, cm: nearer ones ask for a kink, not a curve. */
  spacing: 0.1,
  /** Two lines beside the centre, and the first and the centre, are at least this far apart, as a share of the line width. */
  shares: 0.02,
  /** A piece of the outline between two corners, and a corner's own arc, are at least this long, cm. */
  piece: 0.05,
  /** The outline may bulge this far past the tail or the nose, cm: the curves beside it are read there. */
  past: 1,
  /** A hard edge comes in and fades out over at least this, cm: shorter is a step in the rail. */
  fade: 1,
  /** A tail is cut inward at least this deep, cm: less is a tail straight across. */
  cut: 0.5,
  /**
   * A contour of the bottom comes in and fades out over at least `fade`, cm. A hollow is at least `wide` across, and a
   * vee's keel is rounded at least `keel` out, as shares of the line width.
   */
  contour: { fade: 5, wide: 0.25, keel: 0.05 },
  /**
   * Channels: at most `each` on a side. The first starts at least `stringer` from the stringer, and at both their ends
   * they are at least `wide`, with flats of at least `flat` between them if there are any, all cm. A wall, and the
   * floor beside it, are each at least the share `face` of a channel's width. Where they run off the board the rail goes
   * up from them at an angle of at least `rail`, degrees.
   */
  channels: { each: 4, stringer: 0.3, wide: 0.8, flat: 0.2, face: 0.1, rail: 5 },
} as const;

/**
 * How an old board is converted (docs/design/old-boards.md). What the converted board must keep to is
 * {@link CONVERSION_BUDGET}; these choose its points so that it does.
 */
export const CONVERSION = {
  /** How near the outline, the rocker and the deck's centre line are kept to the old board's, cm. */
  kept: 0.08,
  /**
   * Channels that start within `runsOff` of the tail run off it, cm: nearer the older editor cannot have them, and it says so
   * there. A round one has no wall: `wall` is what it gets if a hand makes it another shape, as the usual ones have it.
   */
  channels: { runsOff: 0.5, wall: 0.2 },
  /** A fin on the left and one on the right are a pair where their numbers are this near, cm or degrees: as the fins' panel has it. */
  pair: 0.05,
  /** How far off the deck, the bottom and the rail may be: anywhere, and over 95% of them, cm. */
  surface: { most: 0.2, typical: 0.07 },
  /** The least room between two points of a curve, cm, and the most points on one. */
  room: 2,
  most: 14,
  /** The least room between two points of a smooth piece of the outline, as a share of it (convert/plan.ts). */
  piece: 0.04,
  /** The places along the board it is read at. */
  places: 200,
  /** An end of the outline within this of square to the stringer crosses it squarely, radians (6 degrees). */
  square: 0.1,
  /** Places of an outline this near are one, cm, and one that ends too near to the stringer to be cut there comes in to it over `ends` cm. */
  same: 0.001,
  ends: 1,
  /**
   * The shares of the line width that the lines beside the centre are at, as on the starting boards, and the shares of
   * the half width where the new deck and bottom meet the old ones: a little further out, so that the rail starts right.
   */
  lines: [0.5, 0.75, 0.9],
  meets: [0.55, 0.8, 0.95],
  /** Where one more line is, inside of these, on a deck or a bottom that is off with them. A deck meets the old one there. */
  more: { deck: 0.25, bottom: 0.15 },
  /**
   * The four lines of a bottom are found within `near` of the best there are, as a share of their limits, in at most this many
   * passes. Where the best is over the limits, or only just inside, their points have to come within `over` times it.
   */
  best: { near: 0.02, passes: 100, over: 1.1 },
  /**
   * An outline that turns by more than `turn` at one point, radians, has a corner there. One without a radius of its own
   * gets the usual one, or less where that cuts more than `cut` off it, cm, but not under the `least` that can be built;
   * and any is large enough for an `arc` this long, cm.
   */
  corner: { turn: 0.17, cut: 0.15, least: 0.25, arc: 0.08 },
  /**
   * How far inside its ends a kernel board is read, cm: its sections there are false ones. One that is `narrow`, cm, is not
   * widened by that engine to the board beside it.
   */
  inside: 0.02,
  narrow: 0.1,
  /**
   * The wall of a cut through a tail leans by at most this, cm, and gets the edge that is nearest to an upright one: any wider
   * or rounder takes off more than a board may move.
   */
  lean: 0.1,
  notch: { reach: [0.3, 0.3], hardness: 0.9, line: 0, upright: 0.9 },
  /**
   * The vees and hollows that were drawn into an old bottom (convert/bottom.ts). A shape is taken for one if it is `kept` deep
   * somewhere, cm, and the bottom beside it is then that near, with `spare` to choose its depth in where it is not.
   */
  bottom: {
    kept: 0.05,
    spare: 0.015,
    /** The lines keep it this near where they can, cm: a little inside {@link CONVERSION_BUDGET}, since they are chosen at few places. */
    lines: 0.045,
    /**
     * With four lines, how near it is kept where it is read straight on to the outline, cm. The rail hangs on it there, and may
     * be 2 mm off by itself (`surface`): together that stays under the 3 mm of a board. Where the rail is thin, this share of
     * its height at the outline, or the bottom could meet the deck there.
     */
    outline: { cm: 0.08, share: 0.25 },
    /** The widths they may have, as shares of the line width: a vee's keel, a concave, a double. */
    keels: [0.05, 0.15, 0.3, 0.6, 0.9],
    outs: [0.8, 0.95, 1.1, 1.25, 1.4],
    /** A double is there if with it the bottom is off by less than `earned` of what it is off without. */
    double: { from: 0.05, to: [0.75, 0.85, 0.95, 1.05], earned: 2 / 3 },
    /** A shape still this deep at the first or last place runs off that end, as a share of its deepest. */
    runs: 0.1,
    /** Otherwise it is all there where it first is one of these shares of its deepest, and comes in over at least `comes` cm. */
    levels: [0.4, 0.6, 0.8, 0.9, 1],
    comes: 10,
    /** The most points on its depth. */
    most: 8,
  },
  /**
   * A tuck up to `thin` at the tail, cm, is a hard edge. It fades from where the tuck gets wider than that to where it is a
   * `usual` one. It follows the fins if it fades within `near` of where the editor has such an edge fade: from their front
   * over this many cm.
   */
  edge: { thin: 0.1, usual: 0.2, fade: 15, near: 1 },
  /** How far a rail's hardness, shape and widest line are kept inside what they can be, as their own shares. */
  clear: 0.02,
  /** How wide a stored vee's keel and a stored concave are as contours, in the older editor's own numbers for them. */
  records: { keel: 1.5, wide: 1.4 },
  /** The triangles' index, how far apart two boards are measured and the old one's own triangles, cm; how many places each is measured from. */
  measure: { cell: 0.7, reach: 5, places: 9000, face: 0.5 },
} as const;

/** How the new engine's surface is laid out (core-design.md, 3.1). Construction constants, not tolerances. */
export const CURVES_LAYOUT = {
  /** The longest span along the outline before any is halved, cm. */
  span: 16,
  /** A span is halved at most this many times; a board that needs more is refused. */
  halvings: 8,
  /** How many steps each quarter of the rail's section is compared in. */
  section: 8,
  /**
   * The foam over a contour of the bottom is read where it takes more than `cut`, cm. Past `inside`, a share of the line
   * width, and nearer than `ends`, cm, to an end of the board or to where a channel runs off it, a board is thin because
   * it ends there.
   */
  foam: { cut: 0.05, inside: 0.8, ends: 3 },
  /** Places to a span of the ring's knots at which its turning is read, to space the drawing's columns. */
  places: 8,
  /** Even rows across each half of the deck and the bottom, before any is added. */
  rows: 8,
  /** How far from each end the deck and the bottom ease from the end's own shape into an even spread, cm: at least. */
  blend: 6,
  /** The same in depths of the end, from its tip to its corners along the board, if that is more. */
  ease: 3,
  /** Two knots nearer than this, as a share of the whole, are one: they differ by rounding. */
  same: 1e-9,
  /** The spacing, cm, of the outline's samples that the room is worked out from: a rail's width is within 0.002 cm. */
  outline: 0.2,
  /** How many times `room.smooth` its bell curve is summed over, each way: the rest is under 2e-8 of it. */
  bell: 6,
  /** The room where nothing bounds it (a straight side), cm. */
  open: 1e3,
} as const;

/** The volume along the board (section.ts): places it is read at, and points per stretch of a section that its area is added up at. */
export const ALONG = { places: 48, gauss: 4 } as const;

/** How far apart two neighbouring numbers are, as a share of them: what every result is rounded to. */
export const ROUNDING = Number.EPSILON;
