// SPDX-License-Identifier: GPL-3.0-or-later
/** A cut across a board whose two sides differ. Boards with equal sides are cut in along.test.ts and core/build.test.ts. */
import { describe, expect, it } from 'vitest';
import { box, halfSwallow, plank, plankAtSlant } from '../core/test-support/boards';
import { CURVES_BUDGET } from './budget';
import { areaClean, cutClean, sectionClean, traceClean } from './section';
import { built } from './test-support/boards';

/** What a half cut's points, joined by straight lines, hold with the stringer. */
function held(line: readonly number[]): number {
  let sum = 0;
  for (let i = 2; i < line.length; i += 2)
    sum += ((line[i]! + line[i - 2]!) * (line[i + 1]! - line[i - 1]!)) / 2;
  return sum;
}
const widest = (line: readonly number[]): number => Math.max(...line.filter((_, i) => i % 2 === 0));

describe('a cut across a board whose sides differ', () => {
  it('is half of each of two flat planks', () => {
    const [left, right] = [box(24, 14), box(17, 9)];
    const both = built({ ...plank({ outline: left }), right: { outline: right } });
    const [wide, narrow] = [left, right].map((outline) => built(plank({ outline })));
    const cut = cutClean(both, 90);
    expect(widest(cut.line)).toBeCloseTo(24, 6);
    expect(widest(cut.right!.line)).toBeCloseTo(17, 6);
    const [area, ...own] = [both, wide!, narrow!].map((c) => areaClean(c, 90));
    expect((2 * area!) / (own[0]! + own[1]!)).toBeCloseTo(1, 5);
  });

  it('finds the stringer on a tail that is cut at a slant: as a straight one, seen at an angle', () => {
    const [slanted, straight] = [plankAtSlant(0, 6, 12), plankAtSlant(0, 0, 0)].map(built);
    for (const x of [6.2, 6.5, 7, 8, 9, 12]) {
      const from = (x - 6) * Math.cos(Math.atan(6 / 24));
      const [asked, left, right] = [
        sectionClean(straight!, from),
        ...[false, true].map((other) => sectionClean(slanted!, x, other)),
      ].map((line) => [line[1]!, line.at(-1)!]);
      expect(right).toEqual(left);
      left!.forEach((z, i) =>
        expect(Math.abs(z - asked![i]!)).toBeLessThan(2 * CURVES_BUDGET.ring),
      );
    }
  });

  it.each([2, 6, 10, 60, 180])(
    'is one closed line %s cm from the tail, and its area what the line holds',
    (x) => {
      const c = built(halfSwallow);
      const [left, right] = [false, true].map((side) => traceClean(c, x, 1e-5, side));
      expect((held(left!) + held(right!)) / areaClean(c, x)).toBeCloseTo(1, 4);
      // the right side starts 4 cm from the tail, where the cut in the left one is deepest
      if (x < 4) {
        expect(left!.slice(0, 2)).toEqual(left!.slice(-2));
        expect(right).toEqual([]);
        return;
      }
      // both halves start on the stringer at the bottom's one point and end there at the deck's, and none goes over it:
      // 6 cm from the tail the right side's rail does, and what it has there is the left half's
      for (const side of [left!, right!]) {
        expect([side[0], side.at(-2)]).toEqual([0, 0]);
        expect(Math.min(...side.filter((_, i) => i % 2 === 0))).toBe(0);
      }
      expect([right![1], right!.at(-1)]).toEqual([left![1], left!.at(-1)]);
      const cut = cutClean(c, x);
      // there the left half goes over all of the deck's edge
      const near = [
        [3, 2, 1, 1],
        [3, 2],
      ] as const;
      [cut, cut.right!].forEach(({ line, marks }, side) => {
        expect(marks.map((m) => m.row)).toEqual(x === 6 ? near[side] : [3, 2, 1]);
        expect(widest(line)).toBeCloseTo(line[2 * marks[1]!.i]!, 3);
      });
      expect(sectionClean(c, x, true).slice(0, 2)).toEqual(right!.slice(0, 2));
    },
  );
});
