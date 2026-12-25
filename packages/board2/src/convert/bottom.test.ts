// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest';
import { CONVERSION, CURVES_LIMITS } from '../clean/budget';
import { contoursOf } from '../core/heights';
import type { Contour } from '../core/types';
import type { ConcaveFeature } from '../types';
import type { Along } from './along';
import { contoursIn } from './bottom';
import type { OldSection } from './old-board';
import { contourOf, reliefOf } from './records';

const LENGTH = 180;
const HALF = 25;

/** A board as wide everywhere, whose bottom is `rise` cm over its stringer, y cm out. */
function along(rise: (x: number, y: number) => number): Along {
  const n = 90;
  const at = Float64Array.from({ length: n + 1 }, (_, i) => i / n);
  const section = (x: number): OldSection => ({
    half: HALF,
    edge: { deck: 23, bottom: 24 },
    height: (_, y) => rise(x, y),
    rail: { band: 2, hardness: 0.5, tuck: 1, tuckShape: 0.5, apex: 0.4 },
    corner: { deck: 6, bottom: 0 },
  });
  return {
    length: LENGTH,
    at,
    sections: Array.from(at, (t) => section(t * LENGTH)),
    share: at.map(() => 1 / n),
  };
}
const width = Array.from({ length: 91 }, () => HALF);

/** The bottom that contours make, over its stringer. */
function made(contours: readonly Contour[]) {
  const read = contoursOf(contours, LENGTH);
  const d = new Float64Array(3);
  const at = (x: number, y: number): number => (read(x, y / HALF, d), d[0]!);
  return (x: number, y: number): number => at(x, y) - at(x, 0);
}

const even = (cm: number) => ({
  depth: [[0, cm] as const, [1, cm] as const],
});
const BOTTOMS: Readonly<Record<string, readonly Contour[]>> = {
  'a vee out of the tail': [{ kind: 'vee', keel: 0.3, ...even(0.4), places: [0, 0, 0.4, 0.7] }],
  'a concave through the middle': [
    { kind: 'concave', out: 0.95, ...even(0.3), places: [0.1, 0.3, 0.6, 0.85] },
  ],
  'a concave with a double in it behind': [
    { kind: 'concave', out: 0.95, ...even(0.4), places: [0, 0, 0.6, 0.85] },
    { kind: 'double', from: 0.05, to: 0.85, ...even(0.2), places: [0, 0, 0.3, 0.5] },
  ],
};

it.each(Object.entries(BOTTOMS))('finds %s in the sections it was drawn into', (_, drawn) => {
  const was = made(drawn);
  const found = contoursIn(along(was), width, []);
  const shapes = (l: readonly Contour[]) => l.map(({ depth: _d, places: _p, ...shape }) => shape);
  expect(shapes(found)).toEqual(shapes(drawn));
  const now = made(found);
  // away from the tips, where no bottom is looked at
  for (let x = 4; x <= LENGTH - 4; x += 4)
    for (let y = 0; y <= 24; y += 3)
      expect(Math.abs(now(x, y) - was(x, y))).toBeLessThan(CONVERSION.bottom.kept + 0.005);
});

it('leaves a belly that rolls up to the rail to the lines, and finds only what a record has not', () => {
  expect(
    contoursIn(
      along((_, y) => 1.2 * (y / HALF) ** 6),
      width,
      [],
    ),
  ).toEqual([]);
  const vee = BOTTOMS['a vee out of the tail']!;
  expect(contoursIn(along(made(vee)), width, vee)).toEqual([]);
});

const record = (width: number, keys: readonly (readonly [s: number, cm: number])[]) =>
  ({
    id: 'a',
    enabled: true,
    kind: 'concave',
    layout: 'single',
    centre: 0,
    width,
    depth: { keys: keys.map(([s, value]) => ({ s, value })) },
  }) satisfies ConcaveFeature;

it('keeps a record of one depth as it is, and follows any other along the board', () => {
  const usual = record(0.7, [[18, 0], [54, 0.3], [90, 0.3], [126, 0]]); // prettier-ignore
  expect(contourOf(usual, LENGTH)).toEqual([
    { kind: 'concave', out: 0.98, ...even(0.3), places: [0.1, 0.3, 0.5, 0.7] },
  ]);
  const other = record(0.7, [[20, 0], [60, 0.4], [90, 0.15], [120, 0.3], [160, 0]]); // prettier-ignore
  const [read, d] = [contoursOf(contourOf(other, LENGTH), LENGTH), new Float64Array(3)];
  const lift = reliefOf([other]);
  for (let x = 4; x <= LENGTH - 4; x += 2) {
    read(x, 0, d);
    expect(Math.abs(d[0]! - lift(x, HALF)(0)[0])).toBeLessThan(CONVERSION.bottom.kept + 0.005);
  }
});

it('gives a record the nearest shape that the new engine takes', () => {
  const { wide, fade } = CURVES_LIMITS.contour;
  const [narrow] = contourOf(record(0.05, [[60, 0], [61, 0.2], [80, 0.2], [81, 0]]), LENGTH); // prettier-ignore
  expect(narrow).toMatchObject({ kind: 'concave', out: wide });
  const [start, full, fades, end] = narrow!.places.map((p) => p * LENGTH);
  expect(Math.min(full! - start!, end! - fades!)).toBeGreaterThanOrEqual(fade);
});
