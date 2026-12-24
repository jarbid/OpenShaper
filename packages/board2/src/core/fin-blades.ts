// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The blades of the four fins, as our own plain outlines in the usual proportions of each kind (nothing traced): the front
 * edge and the back edge from the base to the tip, each one cubic curve. A blade is drawn in its own measure: u along the
 * base from its back (0) to its front (1), v from the base (0) out to the tip (1).
 *
 * Both edges of a blade rise the same way, so one parameter is one height on both, and a blade is its two readings there.
 */
import { clampedBasis, curvePoint, makeCurve } from '@openshaper/geom';
import type { Fin } from './types';

type Four = readonly [number, number, number, number];

interface Shape {
  /** How the two edges rise, and where their controls are along the base: the tip is the last. */
  readonly rise: Four;
  readonly front: Four;
  readonly back: Four;
}

const SHAPES: Readonly<Record<Fin['blade'], Shape>> = {
  // raked, with the tip well behind the base
  side: { rise: [0, 0.55, 1, 1], front: [1, 0.85, 0.3, -0.28], back: [0, 0.22, 0, -0.28] },
  // upright, its tip over the back of its base
  single: { rise: [0, 0.55, 1, 1], front: [1, 0.9, 0.55, 0], back: [0, 0.14, -0.08, 0] },
  // tall and narrow, with a long thin tip
  noserider: {
    rise: [0, 0.5, 0.9, 1],
    front: [1, 0.72, 0.36, -0.06],
    back: [0, 0.24, 0.02, -0.06],
  },
  // long and low, swept back
  keel: { rise: [0, 0.65, 1, 1], front: [1, 0.72, 0.22, -0.18], back: [0, 0.04, -0.16, -0.18] },
};

const BEZIER = clampedBasis(3, [0, 0, 0, 0, 1, 1, 1, 1]);

/** The blade at `t` of the way up its edges (0 the base, 1 the tip): its height, and where it starts and ends along the base. */
export function bladeAt(
  blade: Fin['blade'],
): (t: number) => { readonly v: number; readonly back: number; readonly front: number } {
  const { rise, front, back } = SHAPES[blade];
  const edge = (u: Four) =>
    makeCurve({ dim: 2, basis: BEZIER, points: u.flatMap((x, i) => [x, rise[i]!]) });
  const [f, b] = [edge(front), edge(back)];
  return (t) => {
    const p = curvePoint(f, t);
    return { v: p.y, back: curvePoint(b, t).x, front: p.x };
  };
}

/** Thickest, as a share of the base: our own. */
export const THICK = 0.05;
/** How much of the thickness lies to the stringer's side and away from it, for each foil. */
export const FOIL: Readonly<Record<Fin['foil'], readonly [inner: number, outer: number]>> = {
  flat: [0, 1],
  '80/20': [-0.2, 0.8],
  '50/50': [-0.5, 0.5],
};
