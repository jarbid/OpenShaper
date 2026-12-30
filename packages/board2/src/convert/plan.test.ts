// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest';
import { CONVERSION, CURVES_LIMITS } from '../clean/budget';
import { planOf, planPoint, plansOf } from '../core/outline';
import type { XY } from './old-board';
import { outlinesOf } from './plan';

const [LENGTH, WIDE] = [180, 25];
const along = Array.from({ length: 2001 }, (_, i) => -Math.cos((Math.PI * i) / 2000));

it('keeps an ellipse by few points, near enough between them too', () => {
  const pieces = [along.map((u): XY => [90 + 90 * u, WIDE * Math.sqrt(1 - u * u)])];
  const [outline] = outlinesOf({ length: LENGTH, pieces, corners: [null, null] });
  expect(outline.points.length).toBeLessThanOrEqual(11);
  // its widest place has a point of its own
  expect(Math.max(...outline.points.map((p) => p.out))).toBeCloseTo(WIDE, 2);
  const plan = planOf(outline, LENGTH);
  const p = planPoint();
  for (let l = 0.2; l < plan.length; l += 0.37) {
    plan.at(l, p);
    // how far it is from the ellipse, to first order
    const [u, v] = [(p.x - 90) / 90, p.y / WIDE];
    const off = (u * u + v * v - 1) / (2 * Math.hypot(u / 90, v / WIDE));
    expect(Math.abs(off)).toBeLessThan(1.1 * CONVERSION.kept);
  }
});

it('keeps its points apart where the old line turns at once', () => {
  // a hook of half a millimetre, 1 cm before the nose
  const hook = [[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05], [0, 0.02]]; // prettier-ignore
  const side = along.map((u): XY => [90 + 90 * u, WIDE * Math.sqrt(1 - u * u)]);
  const i = side.findIndex(([x]) => x > LENGTH - 1);
  const [x, y] = side[i]!;
  const drawn = [...side.slice(0, i), ...hook.map(([a, b]): XY => [x + a!, y + b!]), ...side.slice(i + 1)]; // prettier-ignore
  const [{ points }] = outlinesOf({ length: LENGTH, pieces: [drawn], corners: [null, null] });
  const gaps = points.slice(1).map((p, k) => Math.hypot((p.at - points[k]!.at) * LENGTH, p.out - points[k]!.out)); // prettier-ignore
  expect(Math.min(...gaps)).toBeGreaterThan(CURVES_LIMITS.spacing);
});

it('makes a radius smaller that has no room on a narrow nose', () => {
  const [half, radius] = [0.4, 0.8];
  const side = along.map((u): XY => [90 + 90 * u, WIDE * (1 - u * u) + (half * (1 + u)) / 2]);
  const pieces = [side, [side.at(-1)!, [LENGTH, 0] as const]];
  const [{ points }] = outlinesOf({ length: LENGTH, pieces, corners: [0.6, radius, null] });
  const [tail, nose] = points.flatMap((p) => p.corner ?? []);
  expect(tail).toBe(0.6);
  expect(nose).toBeLessThan(radius);
  // the most that the turn there leaves room for
  expect(nose).toBeLessThan(half / Math.tan((Math.PI / 2 - Math.atan(WIDE / 45)) / 2));
  expect(nose).toBeGreaterThanOrEqual(CONVERSION.corner.least);
});

it('gives two sides one corner where they meet on the stringer, though one of them crosses it squarely', () => {
  // the tail of the right side runs 4 cm forward to its corner
  const [left, right] = [0, 4].map((forward) => {
    const steps = Array.from({ length: 401 }, (_, i) => i / 400);
    const tail = steps.map((t): XY => [forward * t, 8 * t]);
    const rail = steps.map((t): XY => [forward + (LENGTH - forward) * t, (1 - t) * (8 + 3 * WIDE * t)]); // prettier-ignore
    return { pieces: [tail, rail], corners: [0.6, 0.6, 0.8] };
  });
  const [one, other] = outlinesOf({ ...left!, length: LENGTH, right: right! });
  expect(other!.points[1]!.at).toBeGreaterThan(one.points[1]!.at);
  expect(other!.points[0]!.corner).toBe(one.points[0]!.corner);
  expect(one.points[0]!.corner).toBeGreaterThanOrEqual(CONVERSION.corner.least);
  expect(one.points[0]!.corner).toBeLessThan(1);
  expect(() => plansOf([one, other!], LENGTH)).not.toThrow();
});

it('gives the right side an outline of its own for a rounder corner alone', () => {
  const pieces: XY[][] = [[[0, 0], [0, 8]], [[0, 8], [LENGTH, 0]]]; // prettier-ignore
  const twoOf = (radius: number) =>
    outlinesOf({ length: LENGTH, pieces, corners: [null, 0.6, 0.8], right: { pieces, corners: [null, radius, 0.8] } }); // prettier-ignore
  const [left, right] = twoOf(2.5);
  expect([left, right!].map((o) => o.points[1]!.corner)).toEqual([0.6, 2.5]);
  // a millimetre more is not to be seen
  expect(twoOf(0.7)[1]).toBeUndefined();
});
