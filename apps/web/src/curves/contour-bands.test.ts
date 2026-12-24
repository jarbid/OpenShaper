// SPDX-License-Identifier: GPL-3.0-or-later
import { USUAL_BOTTOMS } from '@openshaper/store/curves';
import { describe, expect, it } from 'vitest';
import { bandsOf, railLine, stretchOf } from './ContourBands';
import { outlineOf, STARTERS } from './engine';

describe.each(STARTERS)('the rail of the $name on the small outline', ({ board }) => {
  const rail = railLine(board, 2);

  it('goes from the tail’s end to the nose, where the outline is', () => {
    const { outAt } = outlineOf(board);
    rail.slice(1).forEach(([at], i) => expect(at).toBeGreaterThanOrEqual(rail[i]![0]));
    expect(rail[0]![0]).toBeLessThan(0.01);
    expect(rail.at(-1)![0]).toBeCloseTo(1, 2);
    for (const [at, out] of rail.filter(([at]) => at > 0.02 && at < 0.98))
      expect(out).toBeCloseTo(outAt(at), 1);
  });

  it('is cut off at both places, and is no longer than the board', () => {
    const { outAt } = outlineOf(board);
    const part = stretchOf(rail, 0.31, 0.62);
    expect([part[0]![0], part.at(-1)![0]]).toEqual([0.31, 0.62]);
    expect(part[0]![1]).toBeCloseTo(outAt(0.31), 1);
    expect(part.at(-1)![1]).toBeCloseTo(outAt(0.62), 1);
    const whole = stretchOf(rail, 0, 1);
    expect(whole[0]![0]).toBe(0);
    expect(whole[0]![1]).toBeCloseTo(rail[0]![1], 9);
    for (const [, out] of whole) expect(out).toBeGreaterThanOrEqual(0);
  });
});

it('has a band for a single hollow, one on each side for a double, and the whole width for a vee', () => {
  const [single, double] = USUAL_BOTTOMS['single-double'];
  expect(bandsOf(single!)).toEqual([[-0.95, 0.95]]);
  expect(bandsOf(double!)).toEqual([
    [0.05, 0.75],
    [-0.75, -0.05],
  ]);
  expect(bandsOf(USUAL_BOTTOMS.vee[0]!)).toEqual([[-1, 1]]);
});
