// SPDX-License-Identifier: GPL-3.0-or-later
import { makeCurve } from '@openshaper/geom';
import type { ClampedCurve } from '@openshaper/geom';
import { clampedBasis } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { planThrough } from './curve';
import { lineWidthOf, widthOfTwo } from './line-width';
import { Refused } from './refuse';

const ROUND = 1e-11;
const read = (rails: readonly ClampedCurve<2>[]): ((x: number) => [number, number]) => {
  const W = lineWidthOf(rails);
  const d = new Float64Array(2);
  return (x) => {
    W(x, d);
    return [d[0]!, d[1]!];
  };
};
const line = (...p: readonly (readonly [number, number])[]): ClampedCurve<2> =>
  planThrough(p, [false, false]);
/** Rule 4's join of a width with its floor. */
const joined = (w: number, mean: number): number => (w ** 4 + (0.15 * mean) ** 4) ** 0.25;

describe('the line width', () => {
  it('is the half width of a plank, whatever its reach, and beyond it', () => {
    const W = read([line([180, 21], [4, 21])]);
    for (const x of [-3, 0, 4, 60, 179, 184]) {
      expect(Math.abs(W(x)[0] - joined(21, 21))).toBeLessThanOrEqual(ROUND);
      expect(Math.abs(W(x)[1])).toBeLessThanOrEqual(ROUND);
    }
  });

  it('is the half width of a wedge, by the means and straight on past them', () => {
    const y = (x: number): number => 3 + 0.12 * x;
    const W = read([line([180, y(180)], [0, y(0)])]);
    for (const x of [-10, 0, 33, 90, 180, 188]) {
      const w = joined(y(x), y(90));
      expect(Math.abs(W(x)[0] - w)).toBeLessThanOrEqual(ROUND);
      expect(Math.abs(W(x)[1] - (0.12 * y(x) ** 3) / w ** 3)).toBeLessThanOrEqual(ROUND);
    }
  });

  it("is each stretch's own mean at its middle", () => {
    // y = 24 - ((x - 90) / 20)^2 over [10, 170], as one cubic piece run nose to tail
    const y = (x: number): number => 24 - ((x - 90) / 20) ** 2;
    const xs = [170, 170 - 160 / 3, 170 - 320 / 3, 10];
    // the Bezier points of the graph of a parabola: its polar form
    const polar = (a: number, b: number, c: number): number => {
      const p = (u: number, v: number): number => 24 - ((u - 90) * (v - 90)) / 400;
      return (p(a, b) + p(b, c) + p(a, c)) / 3;
    };
    const cw = [polar(170, 170, 170), polar(170, 170, 10), polar(170, 10, 10), polar(10, 10, 10)];
    const c = makeCurve({
      dim: 2,
      basis: clampedBasis(3, [0, 0, 0, 0, 1, 1, 1, 1]),
      points: Float64Array.from(xs.flatMap((x, i) => [x, cw[i]!])),
    });
    const W = read([c]);
    const Y = (x: number): number => 24 * x - (x - 90) ** 3 / 1200;
    const mean = (a: number, b: number): number => (Y(b) - Y(a)) / (b - a);
    expect(y(10)).toBe(8);
    for (const [a, b] of [
      [0, 0.05],
      [0.05, 0.1],
      [0.4, 0.5],
      [0.95, 1],
    ] as const) {
      const [x0, x1] = [10 + 160 * a, 10 + 160 * b];
      expect(
        Math.abs(W(0.5 * (x0 + x1))[0] - joined(mean(x0, x1), mean(10, 170))),
      ).toBeLessThanOrEqual(ROUND);
    }
  });

  it('takes away what doubles back: an outline that hooks under itself', () => {
    // along at 20 to x = 60, up to 24, forward to 80, down, and back to 0 at 20: between 60 and 80 the hook
    // encloses 20 by 4 travelled the other way round
    const W = read([
      line([180, 20], [60, 20]),
      line([60, 20], [60, 24]),
      line([60, 24], [80, 24]),
      line([80, 24], [80, 20]),
      line([80, 20], [0, 20]),
    ]);
    const mean = 20 - (20 * 4) / 180;
    // the stretches from 18 to 36, 54 to 72 and 72 to 90 hold none, 12 and 8 cm of it
    for (const [at, hook] of [
      [27, 0],
      [63, 12],
      [81, 8],
    ] as const)
      expect(Math.abs(W(at)[0] - joined(20 - (4 * hook) / 18, mean))).toBeLessThanOrEqual(ROUND);
  });

  it('moves a little when a wing slides a little', () => {
    const wing = (x: number): ((q: number) => [number, number]) =>
      read([
        line([180, 12], [90, 24], [x, 22]),
        line([x, 22], [x, 20.5]),
        line([x, 20.5], [0, 14]),
      ]);
    for (let x = 14; x < 40; x += 0.1) {
      const [a, b] = [wing(x), wing(x + 0.1)];
      // the step of 1.5 moves 0.1 across a stretch of 4.5, which is 0.033 of its mean
      for (const q of [2, 12, 25, 40, 90]) expect(Math.abs(a(q)[0] - b(q)[0])).toBeLessThan(0.05);
    }
  });

  it('has the slope it says it has', () => {
    const W = read([
      planThrough(
        [
          [190, 0],
          [170, 12],
          [100, 25],
          [30, 20],
          [0, 8],
        ],
        [true, false],
      ),
    ]);
    const h = 1e-4;
    for (const x of [-1, 2, 15, 80, 150, 186, 191])
      expect(Math.abs((W(x + h)[0] - W(x - h)[0]) / (2 * h) - W(x)[1])).toBeLessThan(1e-7);
  });

  it('is that of either side where the two are equal, near their mean where they nearly are, and near the wider one', () => {
    const of = (a: number, b: number): ((x: number) => [number, number]) => {
      const both = widthOfTwo(
        lineWidthOf([line([180, a], [0, a / 2])]),
        lineWidthOf([line([180, b], [0, b / 2])]),
      );
      const d = new Float64Array(2);
      return (x) => (both(x, d), [d[0]!, d[1]!]);
    };
    const one = read([line([180, 24], [0, 12])]);
    for (const x of [-3, 40, 90, 180]) {
      const [w, slope] = of(24, 24)(x);
      expect(Math.abs(w - one(x)[0])).toBeLessThanOrEqual(ROUND);
      expect(Math.abs(slope - one(x)[1])).toBeLessThanOrEqual(ROUND);
      // to the second order it is the mean, and 7/2 of the square of half the difference more
      expect(of(24 * 1.01, 24 * 0.99)(x)[0] / one(x)[0]).toBeCloseTo(1 + 3.5 * 0.01 ** 2, 6);
      expect(of(24, 24 / 8)(x)[0] / one(x)[0]).toBeCloseTo(0.5 ** (1 / 8), 7);
    }
    // its slope is its own
    const [w, h] = [of(24, 15), 1e-3];
    for (const x of [20, 90, 170])
      expect(Math.abs(w(x)[1] - (w(x + h)[0] - w(x - h)[0]) / (2 * h))).toBeLessThan(1e-9);
  });

  it('refuses a rail that runs the wrong way', () => {
    expect(() => lineWidthOf([line([0, 20], [180, 20])])).toThrow(Refused);
  });
});
