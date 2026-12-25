// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where two different halves of a board run into each other over the stringer, at the nose and at the tail: they share
 * their slope and their curvature there (docs/design/core-two-sides.md, 3.1 and 3.4).
 *
 * Each half is a spline over its own length from the nose, and its y points outward, whichever side it is on. So on the
 * way over the stringer the length turns round, and y changes its sign. With f the left half and g the right one,
 *
 *     what is the same on both sides (x, z):    f' = -g'    f'' =  g''
 *     what changes its sign (y):                f' =  g'    f'' = -g''
 *
 * A spline is linear in its end slopes, so these are two equations for two slopes, the same two for both kinds. On
 * equal halves they give what a mirror asks for: x and z level, y straight.
 */

/** A number at each end of a half. */
export type AtEnds = readonly [nose: number, tail: number];

/** What a slope of 1 at the nose, and one at the tail, do to a half's second derivatives at its two ends. */
export type Bends = readonly [nose: AtEnds, tail: AtEnds];

/** Whether a coordinate changes its sign from the one side to the other. */
export type Sign = 1 | -1;
export const [SAME, TURNED]: readonly [Sign, Sign] = [-1, 1];

/**
 * The left half's slopes at the nose and the tail, from both halves' second derivatives there when all their slopes are
 * 0. The right half's are `sign` times these. `open`: where they run into each other. At the other end they meet in a
 * corner, or have come to nothing before it, and the slope is 0.
 */
export function slopesBetween(
  left: Bends,
  right: Bends,
  open: readonly [boolean, boolean] = [true, true],
): (f: AtEnds, g: AtEnds, sign: Sign) => AtEnds {
  const [nose, tail] = open;
  const sum = (by: 0 | 1, at: 0 | 1): number => left[by][at] + right[by][at];
  const [a, b] = [nose ? sum(0, 0) : 1, nose && tail ? sum(1, 0) : 0];
  const [c, d] = [nose && tail ? sum(0, 1) : 0, tail ? sum(1, 1) : 1];
  const det = a * d - b * c;
  return (f, g, sign) => {
    const p = nose ? -(f[0] + sign * g[0]) : 0;
    const q = tail ? -(f[1] + sign * g[1]) : 0;
    return [(p * d - b * q) / det, (a * q - c * p) / det];
  };
}
