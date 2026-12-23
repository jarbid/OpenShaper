// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { CURVES_LAYOUT } from '../clean/budget';
import { addedOf, halve, innerOf, jointsOf, placeAt, shareAt, spansOf } from './knots';
import { planOf } from './outline';
import { Refused } from './refuse';
import { winger } from './test-support/boards';

const plan = planOf(winger.outline, winger.length);
const joints = jointsOf(plan);

describe('a place on the outline', () => {
  it('is a segment’s number and a share of it, and comes back as itself', () => {
    const n = plan.segments.length;
    for (let i = 0; i <= 10 * n; i++)
      expect(placeAt(joints, shareAt(joints, i / 10))).toBeCloseTo(i / 10, 9);
  });

  it('is a joint where it is whole: bit for bit the joint’s own share', () => {
    plan.segments.forEach((q, i) => {
      expect(shareAt(joints, i)).toBe(q.l0 / plan.length);
      expect(shareAt(joints, i + 1)).toBe(q.l1 / plan.length);
    });
  });
});

describe('halving spans', () => {
  const stuck = (middle: number): Refused => new Refused('detail', `stuck at ${middle}`);

  it('puts a knot in the middle of the marked ones, and tells it from those there before', () => {
    const spans = halve(spansOf([0, 1, 3, 4], [1]), new Set([1, 2]), stuck);
    expect(innerOf(spans)).toEqual([1, 2, 3, 3.5]);
    expect(addedOf(spans)).toEqual([1, 2, 3.5]);
  });

  it('gives up on a span halved as often as allowed, and names the place', () => {
    let spans = spansOf([0, 1]);
    for (let i = 0; i < CURVES_LAYOUT.halvings; i++) spans = halve(spans, new Set([0]), stuck);
    expect(spans[0]!.to).toBe(0.5 ** CURVES_LAYOUT.halvings);
    expect(() => halve(spans, new Set([0]), stuck)).toThrow('stuck at 0.00195');
    // the others may still be
    expect(halve(spans, new Set([spans.length - 1]), stuck)).toHaveLength(spans.length + 1);
  });
});
