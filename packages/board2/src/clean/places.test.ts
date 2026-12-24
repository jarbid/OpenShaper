// SPDX-License-Identifier: GPL-3.0-or-later
import { bezierCurve, clampedBasis, makeCurve } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { placesOn } from './places';

const NEAR = 0.001;
/** y = x³ from 0 to 1, which bends by 6x: the most at its end. */
const cubic = bezierCurve(3, [0, 0, 0, 1 / 3, 0, 0, 2 / 3, 0, 0, 1, 1, 0]);

/** How far the straight lines between these places on it are from it at their middles, at most. */
const furthest = (places: readonly number[]): number =>
  Math.max(
    ...places.slice(1).map((b, k) => {
      const a = places[k]!;
      return (a ** 3 + b ** 3) / 2 - ((a + b) / 2) ** 3;
    }),
  );

it('takes the fewest equal steps that stay within the distance', () => {
  const places = placesOn([0, 1], [cubic], NEAR);
  const fewer = places.length - 2;
  expect(furthest(places)).toBeLessThan(NEAR);
  expect(furthest(Array.from({ length: fewer + 1 }, (_, k) => k / fewer))).toBeGreaterThan(NEAR);
});

it('goes by the curve that bends most, where that one runs', () => {
  const straight = makeCurve({
    dim: 3,
    basis: clampedBasis(1, [0, 0, 2, 2]),
    points: [0, 0, 0, 2, 0, 0],
  });
  expect(placesOn([0, 1, 2], [straight, cubic], NEAR)).toEqual([
    ...placesOn([0, 1], [cubic], NEAR),
    2,
  ]);
});
