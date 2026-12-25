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
