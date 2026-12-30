// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the usual bottoms of a board of curves are made of (docs/design/feature-presets.md 6): their contours, each with its
 * depth in cm and its four places as shares of the length from the tail. Where the sources have a hollow go on to the tail it
 * runs off it at its full depth; a vee fades out just before it.
 */
import type { Contour, CurvePoints, Places } from '@openshaper/board2/core';
import type { BottomPresetId } from '../bottom-choices';

/** The contours that are added one by one. Channels come as a set. */
export type ContourKind = Exclude<Contour['kind'], 'channels'>;

/** The same depth wherever it is fully there. */
export const evenDepth = (depth: number): CurvePoints => [
  [0, depth],
  [1, depth],
];

/** The width of each kind, as shares of the line width: what shapers' drawings show (docs/design/core-design.md, 8). */
const concave = (places: Places, depth: number): Contour => ({
  kind: 'concave',
  out: 0.95,
  places,
  depth: evenDepth(depth),
});
const double = (places: Places, depth: number): Contour => ({
  kind: 'double',
  from: 0.05,
  to: 0.75,
  places,
  depth: evenDepth(depth),
});
const vee = (places: Places, depth: number): Contour => ({
  kind: 'vee',
  keel: 0.3,
  places,
  depth: evenDepth(depth),
});

// a single hollow hands over to two: the one goes where the others come in
const split = [concave([0.25, 0.45, 0.55, 0.8], 0.3), double([0, 0, 0.25, 0.45], 0.3)] as const;

export const USUAL_BOTTOMS: Readonly<Record<BottomPresetId, readonly Contour[]>> = {
  flat: [],
  single: [concave([0, 0, 0.55, 0.8], 0.3)],
  'single-double': split,
  'single-double-vee': [...split, vee([0.02, 0.08, 0.12, 0.2], 0.3)],
  'single-vee': [concave([0.3, 0.4, 0.55, 0.8], 0.3), vee([0.03, 0.12, 0.2, 0.35], 0.5)],
  vee: [vee([0.03, 0.12, 0.2, 0.4], 0.5)],
  'nose-vee': [concave([0.62, 0.72, 0.85, 0.95], 0.4), vee([0.03, 0.12, 0.2, 0.35], 0.4)],
};

/** The contour that is added by itself: the usual one of its kind. */
export const ADDED: Readonly<Record<ContourKind, Contour>> = {
  concave: USUAL_BOTTOMS.single[0]!,
  double: split[1],
  vee: USUAL_BOTTOMS.vee[0]!,
};

/** The bottom's own shape under a usual choice of contours: flat from rail to rail, tail to nose. */
const flat: CurvePoints = [
  [0, 0],
  [1, 0],
];
export const FLAT_BASE = [0.5, 0.75, 0.9].map((share) => ({ share, points: flat }));

/** The sets of channels by the number a shaper says, both sides together. */
export type ChannelPresetId = 'none' | 'four' | 'six' | 'eight';

/**
 * How many to a side, and how wide each is, cm. Shapers say four to eight, up to ½ in deep, over the last 2 ft, straight
 * out through the tail (docs/design/feature-presets.md 6). No source gives their width or spacing: those are ours, as are
 * eight's, which are six's.
 */
export const CHANNEL_SETS: Readonly<
  Record<Exclude<ChannelPresetId, 'none'>, { readonly each: number; readonly wide: number }>
> = {
  four: { each: 2, wide: 2.4 },
  six: { each: 3, wide: 2 },
  eight: { each: 4, wide: 2 },
};

/** The rest of a usual set, the same for all of them (docs/design/core-channels.md 13 and 15). */
export const USUAL_CHANNELS = {
  /** The flat between two, cm, and the first one's edge out from the stringer, cm: half of it, so both sides have one. Ours. */
  flat: 0.8,
  inner: 0.4,
  /** 5 mm (the table of feature-presets.md 6). */
  depth: 0.5,
  /** Fully deep from the tail to 0.2 of the length and begun at 0.35: the same table and core-channels.md 13. */
  places: [0, 0, 0.2, 0.35] as Places,
  /** A wedge with its steep wall toward the rail (the owner), and how wide that wall is, as a share of a channel (ours). */
  profile: 'wedge' as const,
  wall: 0.2,
  /**
   * The lines are turned in so that the outermost leaves this far inside the tail's corners, cm, which are read this far
   * from the tail; but no channel gets narrower than `narrow` at the tail for it. Ours.
   */
  inside: 0.5,
  cornersAt: 1,
  narrow: 0.9,
  /** How far the first one's edge stays off a centre fin's box, cm, so that the box is not cut across. Ours. */
  box: 0.3,
} as const;
