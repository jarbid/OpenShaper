// SPDX-License-Identifier: GPL-3.0-or-later
/** The regularity proof against surfaces whose folds are known in closed form. */
import { describe, expect, it } from 'vitest';
import { clampedBasis } from './basis';
import { unprovenRegular } from './regular';
import { makeSurface, surfaceDerivatives } from './surface';
import type { NurbsSurface } from './types';

const KNOTS = [0, 0, 0, 0, 0.3, 0.55, 1, 1, 1, 1];
const B = clampedBasis(3, KNOTS);
const greville = Array.from(
  { length: B.count },
  (_, i) => (KNOTS[i + 1]! + KNOTS[i + 2]! + KNOTS[i + 3]!) / 3,
);
const net = (f: (u: number, v: number) => readonly [number, number, number]): NurbsSurface =>
  makeSurface({
    u: B,
    v: B,
    points: Float64Array.from(greville.flatMap((u) => greville.flatMap((v) => [...f(u, v)]))),
  });
const UP = { x: 0, y: 0, z: 1 };

describe('unprovenRegular', () => {
  it('proves a plane and a lifted sheet over it, whole', () => {
    // linear precision: the control net at the Greville points is the map itself
    expect(unprovenRegular(net((u, v) => [u, v, 0]))).toEqual([]);
    expect(
      unprovenRegular(
        net((u, v) => [u, v, 3 * u * v]),
        { direction: UP },
      ),
    ).toEqual([]);
  });

  it('proves nothing of a sheet that faces the other way', () => {
    const open = unprovenRegular(
      net((u, v) => [v, u, 0]),
      { direction: UP },
    );
    const area = open.reduce((a, b) => a + (b.u1 - b.u0) * (b.v1 - b.v0), 0);
    expect(area).toBeCloseTo(1, 12);
  });

  it('leaves open every place where a folded sheet is turned over, and nothing far from it', () => {
    // x is a cubic spline of u alone that comes back on itself: the Jacobian is x'(u)
    const xs = [0, 0.3, 0.7, 0.2, 0.6, 1];
    const s = makeSurface({
      u: B,
      v: B,
      points: Float64Array.from(
        greville.flatMap((_, i) => greville.flatMap((v) => [xs[i]!, v, 0])),
      ),
    });
    const open = unprovenRegular(s, { direction: UP, depth: 5 });
    let turned = 0;
    let near = 0;
    for (let k = 0; k <= 1000; k++) {
      const u = k / 1000;
      const slope = surfaceDerivatives(s, u, 0.4, 1).Su.x;
      const isOpen = open.some((b) => b.u0 <= u && u <= b.u1 && b.v0 <= 0.4 && 0.4 <= b.v1);
      if (slope <= 0) {
        turned++;
        expect(isOpen).toBe(true);
      } else if (isOpen) near++;
    }
    expect(turned).toBeGreaterThan(50);
    expect(near).toBeLessThan(turned);
    expect(
      unprovenRegular(s, { direction: UP, within: { u0: 0, u1: 0.05, v0: 0, v1: 1 } }),
    ).toEqual([]);
  });

  it('proves a sheet that is regular but whose control net is not, once it is cut finer', () => {
    // x' stays positive although two neighbouring controls run backwards
    const xs = [0, 0.3, 0.42, 0.415, 0.7, 1];
    const s = makeSurface({
      u: B,
      v: B,
      points: Float64Array.from(
        greville.flatMap((_, i) => greville.flatMap((v) => [xs[i]!, v, 0])),
      ),
    });
    for (let k = 0; k <= 200; k++)
      expect(surfaceDerivatives(s, k / 200, 0.5, 1).Su.x).toBeGreaterThan(0);
    expect(unprovenRegular(s, { direction: UP, depth: 4 })).toEqual([]);
  });
});
