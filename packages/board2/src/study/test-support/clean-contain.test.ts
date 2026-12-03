// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The plan-containment check (clean-contain.ts) on shapes whose answer is known in closed form: a
 * square outline and a flat rectangular face that sticks out of it on one side.
 */
import { clampedBasis, makeSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { containFace, distanceToLoop, insideLoop, polygonLoop } from './clean-contain';

/** The square [0, 2] x [0, 2]. */
const SQUARE = polygonLoop(Float64Array.from([0, 2, 2, 0]), Float64Array.from([0, 0, 2, 2]), 0);

/** The flat face [0, 3] x [0, 1] at z = 0, bilinear: u runs along x, v along y. */
const FACE = (() => {
  const L = clampedBasis(1, [0, 0, 1, 1]);
  const points = Float64Array.from([0, 0, 0, 0, 1, 0, 3, 0, 0, 3, 1, 0]);
  return makeSurface({ u: L, v: L, points });
})();

describe('the plan loop', () => {
  it('tells inside from outside', () => {
    expect(insideLoop(SQUARE, 1, 1)).toBe(true);
    expect(insideLoop(SQUARE, 0.1, 1.9)).toBe(true);
    for (const [x, y] of [
      [3, 1],
      [-0.1, 1],
      [1, 2.5],
      [1, -0.5],
    ] as const)
      expect(insideLoop(SQUARE, x, y)).toBe(false);
  });

  it('measures the distance to the nearest edge', () => {
    expect(distanceToLoop(SQUARE, 3, 1)).toBeCloseTo(1, 12);
    expect(distanceToLoop(SQUARE, 1, 1)).toBeCloseTo(1, 12);
    expect(distanceToLoop(SQUARE, 3, 3)).toBeCloseTo(Math.SQRT2, 12);
    expect(distanceToLoop(SQUARE, 1, -1)).toBeCloseTo(1, 12);
  });
});

describe('containFace', () => {
  it('finds the part of a face that sticks out, and how far', () => {
    // x = 3 u: the samples at x = 2.1 ... 3.0 (ten of thirty-one) are outside, in each of 5 rows
    const r = containFace('face', FACE, SQUARE, 31, 5, 1e-3);
    expect(r.samples).toBe(155);
    expect(r.outside).toBe(50);
    expect(r.worst).toBeCloseTo(1, 12);
    expect(r.at!.x).toBeCloseTo(3, 12);
  });

  it('finds nothing on a face inside the loop, whatever the tolerance', () => {
    const L = clampedBasis(1, [0, 0, 1, 1]);
    const inside = makeSurface({
      u: L,
      v: L,
      points: Float64Array.from([0.5, 0.5, 0, 0.5, 1.5, 0, 1.5, 0.5, 0, 1.5, 1.5, 0]),
    });
    const r = containFace('inside', inside, SQUARE, 21, 21, 0);
    expect(r.outside).toBe(0);
    expect(r.worst).toBe(0);
    expect(r.at).toBeNull();
  });
});
