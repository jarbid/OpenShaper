// SPDX-License-Identifier: GPL-3.0-or-later
import { bezierCurve, clampedBasis, makeCurve, makeSurface } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { placesOn, rowsForTwist } from './places';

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

it('leaves out a cut that crowds the place before it, whichever way it goes, and stays as near', () => {
  const step = 0.0365;
  const cuts = [0, 0.3, 0.3 + step / 9, 0.3 + step / 4, 0.7, 1];
  expect(placesOn(cuts, [cubic], NEAR)).toEqual(expect.arrayContaining(cuts));
  for (const [way, kept, left] of [
    [cuts, 0.3, 0.3 + step / 4],
    [[...cuts].reverse(), 0.3 + step / 4, 0.3],
  ] as const) {
    const places = placesOn(way, [cubic], NEAR, 0.5);
    expect(places).toEqual(expect.arrayContaining([0, kept, 0.7, 1]));
    expect(places).not.toContain(left);
    expect(places).not.toContain(0.3 + step / 9);
    expect(furthest([...places].sort((a, b) => a - b))).toBeLessThan(NEAR);
  }
});

it('takes the fewest rows whose triangles stay as near to a surface that only twists', () => {
  // z = xy / 1000 over 3 by 2, all but level: straight along and across, so that nothing but the twist asks for rows
  const twisted = makeSurface({
    u: clampedBasis(1, [0, 0, 3, 3]),
    v: clampedBasis(1, [0, 0, 2, 2]),
    points: [0, 0, 0, 0, 2, 0, 3, 0, 0, 3, 2, 0.006],
  });
  const columns = [0, 0.5, 1.5, 3];
  const rows = rowsForTwist(twisted, columns, [0, 1.5, 2], NEAR / 100);
  expect(rows).toContain(1.5);
  // the middle of the widest cell, above the straight line between two of its corners
  const off = (step: number): number => (1.5 * step) / 4000;
  const steps = rows.slice(1).map((q, k) => q - rows[k]!);
  expect(off(Math.max(...steps))).toBeLessThanOrEqual(NEAR / 100);
  expect(off(1.5 / (steps.filter((_, k) => rows[k + 1]! <= 1.5).length - 1))).toBeGreaterThan(
    NEAR / 100,
  );
});
