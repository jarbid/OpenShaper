// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest';
import { CONVERSION } from '../clean/budget';
import { planOf, planPoint } from '../core/outline';
import type { OldBoard, XY } from './old-board';
import { outlineOf } from './plan';

const [LENGTH, WIDE] = [180, 25];
const along = Array.from({ length: 2001 }, (_, i) => -Math.cos((Math.PI * i) / 2000));

it('keeps an ellipse by few points, near enough between them too', () => {
  const pieces = [along.map((u): XY => [90 + 90 * u, WIDE * Math.sqrt(1 - u * u)])];
  const outline = outlineOf({ length: LENGTH, pieces, corners: [null, null] } as unknown as OldBoard); // prettier-ignore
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

it('makes a radius smaller that has no room on a narrow nose', () => {
  const [half, radius] = [0.4, 0.8];
  const side = along.map((u): XY => [90 + 90 * u, WIDE * (1 - u * u) + (half * (1 + u)) / 2]);
  const pieces = [side, [side.at(-1)!, [LENGTH, 0]]];
  const { points } = outlineOf({ length: LENGTH, pieces, corners: [0.6, radius, null] } as unknown as OldBoard); // prettier-ignore
  const [tail, nose] = points.flatMap((p) => p.corner ?? []);
  expect(tail).toBe(0.6);
  expect(nose).toBeLessThan(radius);
  // the most that the turn there leaves room for
  expect(nose).toBeLessThan(half / Math.tan((Math.PI / 2 - Math.atan(WIDE / 45)) / 2));
  expect(nose).toBeGreaterThanOrEqual(CONVERSION.corner.least);
});
