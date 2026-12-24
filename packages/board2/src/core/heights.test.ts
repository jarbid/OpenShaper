// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { CURVES } from '../clean/budget';
import { heightsOf } from './heights';
import { lineWidthOf } from './line-width';
import type { LineWidth } from './line-width';
import { planOf } from './outline';
import { Refused } from './refuse';
import { shortboard } from './test-support/boards';
import type { CurvePoints, CurvesBoard } from './types';

const L = shortboard.length;
/** A cubic along the board, as four of its points. */
const cubic = (f: (x: number) => number): CurvePoints =>
  [0, 0.3, 0.6, 1].map((at) => [at, f(at * L)]);

/** A line width that is itself a formula. */
const formula: LineWidth = (x, out) => {
  out[0] = 20 + 3 * Math.sin(x / 40);
  out[1] = (3 / 40) * Math.cos(x / 40);
};

describe('the deck and the bottom', () => {
  // z = D(x) - T(x) k(x) g^2 with T = D - R the thickness, and z = R(x) + m(x) (g^2 + g^3), with g the share of the line
  // width: both are cubic in g and level at 0
  const D = (x: number): number => 6 + 0.01 * x - 1e-4 * x * x + 1e-6 * x ** 3;
  const D1 = (x: number): number => 0.01 - 2e-4 * x + 3e-6 * x * x;
  const k = (x: number): number => 0.4 - 2e-5 * (x - 90) ** 2;
  const k1 = (x: number): number => -4e-5 * (x - 90);
  const R = (x: number): number => 0.5 - 0.01 * x + 6e-5 * x * x;
  const R1 = (x: number): number => -0.01 + 1.2e-4 * x;
  const m = (x: number): number => 0.4 + 0.002 * x;
  const board: CurvesBoard = {
    ...shortboard,
    deck: cubic(D),
    rocker: cubic(R),
    deckLines: [0.4, 0.7, 0.9].map((share) => ({
      share,
      points: cubic((x) => k(x) * share ** 2),
    })),
    bottomLines: [0.5, 0.75, 0.95].map((share) => ({
      share,
      points: cubic((x) => m(x) * (share ** 2 + share ** 3)),
    })),
  };
  const at = heightsOf(board, formula);
  const w = new Float64Array(2);
  const out = new Float64Array(3);
  const places = [0, 13, 60, 94, 150, L].flatMap((x) => [0, 3, 11, 19, 23].map((y) => [x, y]));

  it('are what their lines say, to rounding, with their slopes', () => {
    for (const [x, y] of places as [number, number][]) {
      formula(x, w);
      const g = y / w[0]!;
      at.deck(x, y, out);
      const [T, T1] = [D(x) - R(x), D1(x) - R1(x)];
      expect(Math.abs(out[0]! - (D(x) - T * k(x) * g * g))).toBeLessThan(1e-12);
      const across = (-2 * T * k(x) * g) / w[0]!;
      const fall1 = T1 * k(x) + T * k1(x);
      expect(Math.abs(out[1]! - (D1(x) - fall1 * g * g - across * g * w[1]!))).toBeLessThan(1e-13);
      expect(Math.abs(out[2]! - across)).toBeLessThan(1e-13);
      at.bottom(x, y, out);
      expect(Math.abs(out[0]! - (R(x) + m(x) * (g ** 2 + g ** 3)))).toBeLessThan(1e-12);
    }
  });

  it('are the same on both sides, and level across the stringer', () => {
    const other = new Float64Array(3);
    for (const which of ['deck', 'bottom'] as const)
      for (const [x, y] of places as [number, number][]) {
        at[which](x, y, out);
        at[which](x, -y, other);
        expect([other[0], other[1], other[2]! + out[2]!]).toEqual([out[0], out[1], 0]);
        if (y === 0) expect(Math.abs(out[2]!)).toBe(0);
      }
  });

  it('refuse a place further out than their lines reach', () => {
    formula(50, w);
    expect(() => at.deck(50, 0.999 * CURVES.reach * w[0]!, out)).not.toThrow();
    expect(() => at.deck(50, 1.001 * CURVES.reach * w[0]!, out)).toThrow(Refused);
  });
});

it('a typed board: the slopes are those of the heights', () => {
  const at = heightsOf(shortboard, lineWidthOf(planOf(shortboard.outline, L).rails));
  const z = (which: 'deck' | 'bottom', x: number, y: number): number => {
    const out = new Float64Array(3);
    at[which](x, y, out);
    return out[0]!;
  };
  const out = new Float64Array(3);
  const h = 1e-3;
  for (const which of ['deck', 'bottom'] as const)
    for (const [x, y] of [
      [4, 3],
      [30, 12],
      [90, 20],
      [150, -9],
      [180, 4],
    ] as const) {
      at[which](x, y, out);
      const dx = (z(which, x + h, y) - z(which, x - h, y)) / (2 * h);
      const dy = (z(which, x, y + h) - z(which, x, y - h)) / (2 * h);
      expect(Math.abs(out[1]! - dx)).toBeLessThan(1e-7);
      expect(Math.abs(out[2]! - dy)).toBeLessThan(1e-7);
    }
});
