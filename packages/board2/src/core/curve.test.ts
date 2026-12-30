// SPDX-License-Identifier: GPL-3.0-or-later
import { curveDerivatives, curvePoint } from '@openshaper/geom';
import type { ClampedCurve } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { curveThrough, curvesThrough, planThrough, rangeOf, readerOf, turnsOf } from './curve';

const AT = [0, 0.02, 0.1, 0.35, 0.5, 0.52, 0.9, 1].map((q) => 190 * q);
const ROUND = 1e-11;
const cubic =
  (a: number, b: number, c: number, d: number) =>
  (x: number): readonly [number, number, number] => {
    const t = x / 100;
    return [
      a + t * (b + t * (c + t * d)),
      (b + t * (2 * c + 3 * t * d)) / 100,
      (2 * c + 6 * t * d) / 1e4,
    ];
  };
const even = Array.from({ length: 401 }, (_, i) => (190 * i) / 400);

describe('a curve through points', () => {
  it('gives any cubic back, with its slope and curvature, from its points and a little past them', () => {
    const f = cubic(5, -3, 7, -2);
    const read = readerOf(
      curveThrough(
        AT,
        AT.map((x) => f(x)[0]),
      ),
    );
    const d = new Float64Array(3);
    for (const x of [-0.7, ...even, 190.4]) {
      read(x, d);
      f(x).forEach((v, k) => expect(Math.abs(d[k]! - v)).toBeLessThanOrEqual(ROUND));
    }
  });

  it('is a line through two points and a parabola through three', () => {
    for (const [at, f] of [
      [[0, 190], cubic(1, 2, 0, 0)],
      [[0, 40, 190], cubic(1, 2, 3, 0)],
    ] as const) {
      const c = curveThrough(
        at,
        at.map((x) => f(x)[0]),
      );
      for (const x of even)
        expect(Math.abs((curvePoint(c, x) as number) - f(x)[0])).toBeLessThanOrEqual(ROUND);
    }
  });

  it('gives back a cubic that is level at an end, or straight there, from its points alone', () => {
    const level = cubic(4, 0, 3, -1);
    const straight = cubic(4, 5, 0, -1);
    for (const at of [[0, 60], [0, 60, 130], AT]) {
      for (const [end, f] of [
        ['level', level],
        ['straight', straight],
      ] as const) {
        // two points and a condition fix a parabola: only its own kind comes back
        const g =
          at.length === 2 ? cubic(4, end === 'level' ? 0 : 5, end === 'level' ? 3 : 0, 0) : f;
        const c = curveThrough(
          at,
          at.map((x) => g(x)[0]),
          [end, 'free'],
        );
        for (let q = 0; q <= 50; q++) {
          const x = (at.at(-1)! * q) / 50;
          expect(Math.abs((curvePoint(c, x) as number) - g(x)[0])).toBeLessThanOrEqual(ROUND);
        }
      }
    }
  });

  it('does not change when a point is added on it', () => {
    const values = [3, 2.7, 2.9, 1, 0.4, 0.6, 2, 5];
    const before = curveThrough(AT, values);
    for (const x of [7, 60, 100, 188]) {
      const at = [...AT, x].sort((a, b) => a - b);
      const after = curveThrough(
        at,
        at.map((t) => curvePoint(before, t) as number),
      );
      for (const t of even)
        expect(
          Math.abs((curvePoint(after, t) as number) - (curvePoint(before, t) as number)),
        ).toBeLessThanOrEqual(ROUND);
    }
  });

  it('has continuous curvature at every point, and none of a third derivative next to a free end', () => {
    const c = curveThrough(AT, [3, 2.7, 2.9, 1, 0.4, 0.6, 2, 5]);
    AT.slice(1, -1).forEach((x, i, inner) => {
      const [l, r] = (['left', 'right'] as const).map((side) => curveDerivatives(c, x, 3, side));
      for (const k of [0, 1, 2])
        expect(Math.abs((l![k] as number) - (r![k] as number))).toBeLessThanOrEqual(ROUND);
      if (i === 0 || i === inner.length - 1)
        expect(Math.abs((l![3] as number) - (r![3] as number))).toBeLessThanOrEqual(ROUND);
    });
  });

  it('closes in on a smooth shape by the fourth power of the spacing', () => {
    const miss = (n: number): number => {
      const at = Array.from({ length: n + 1 }, (_, i) => i / n);
      const c = curveThrough(
        at,
        at.map((t) => Math.sin(5 * t)),
      );
      let worst = 0;
      for (let k = 0; k <= 2000; k++)
        worst = Math.max(worst, Math.abs((curvePoint(c, k / 2000) as number) - Math.sin(k / 400)));
      return worst;
    };
    for (const n of [16, 32, 64]) expect(Math.log2(miss(n) / miss(2 * n))).toBeGreaterThan(3.8);
  });

  it('carries its last piece on to where it is asked to', () => {
    const f = (g: number): number => 2 * g * g - 0.7 * g ** 3;
    const at = [0, 0.5, 0.75, 0.9];
    const c = curvesThrough(at, ['level', 'free'], 1.4);
    const read = readerOf(curveThrough(at, at.map(f), ['level', 'free']));
    const d = new Float64Array(3);
    read(1.4, d);
    expect(Math.abs(d[0]! - f(1.4))).toBeLessThanOrEqual(ROUND);
    expect(Math.abs(c.solve(at.map(f)).at(-1)! - f(1.4))).toBeLessThanOrEqual(ROUND);
  });
});

describe('a plan curve through points', () => {
  it('is straight through two points, wherever they lie', () => {
    const c = planThrough(
      [
        [187, 3],
        [12, 21],
      ],
      [false, false],
    );
    const p = curvePoint(c, 0.25 * c.basis.domain[1]);
    expect(Math.hypot(p.x - 143.25, p.y - 7.5)).toBeLessThanOrEqual(ROUND);
  });

  it('crosses the stringer squarely with continuous curvature, its mirror the other half', () => {
    const c = planThrough(
      [
        [190, 0],
        [189, 4],
        [180, 11],
        [120, 24],
      ],
      [true, false],
    );
    const d = curveDerivatives(c, 0, 2);
    // x even, y odd: x' = 0, y = 0, y'' = 0
    expect(Math.abs(d[0]!.y)).toBeLessThanOrEqual(ROUND);
    expect(Math.abs(d[1]!.x)).toBeLessThanOrEqual(ROUND);
    expect(Math.abs(d[2]!.y)).toBeLessThanOrEqual(ROUND);
    expect(d[1]!.y).toBeGreaterThan(0.5);
  });

  it('runs the same way either way round', () => {
    const points = [
      [0, 0],
      [1, 7],
      [30, 18],
      [96, 24],
      [160, 17],
      [190, 0],
    ] as const;
    const a = planThrough(points, [false, true]);
    const b = planThrough([...points].reverse(), [true, false]);
    const end = a.basis.domain[1];
    for (let q = 0; q <= 60; q++) {
      const p = curvePoint(a, (end * q) / 60);
      const r = curvePoint(b, end - (end * q) / 60);
      expect(Math.hypot(p.x - r.x, p.y - r.y)).toBeLessThanOrEqual(ROUND);
    }
  });
});

describe("a curve's turns and range", () => {
  it('finds every place where it stops rising or falling', () => {
    // (x - 1)(x - 3) integrated: turns at 1 and 3
    const f = (x: number): number => x ** 3 / 3 - 2 * x * x + 3 * x;
    const at = [0, 0.5, 2.2, 3.5, 4];
    const c = curveThrough(at, at.map(f));
    const turns = turnsOf(c);
    expect(turns).toHaveLength(2);
    expect(Math.abs(turns[0]! - 1)).toBeLessThanOrEqual(ROUND);
    expect(Math.abs(turns[1]! - 3)).toBeLessThanOrEqual(ROUND);
    // on a stretch, the same numbers: its own two ends are not among them
    expect(turnsOf(c, 0, [0.7, 3.4])).toEqual(turns);
    expect(turnsOf(c, 0, [turns[0]!, 4])).toEqual([turns[1]]);
    expect(turnsOf(c, 0, [1.2, turns[1]!])).toEqual([]);
    const { least, most } = rangeOf(c);
    expect(least[1]).toBeCloseTo(0, 12);
    // 4/3 both at the turn at 1 and at the end
    expect(most[1]).toBeCloseTo(4 / 3, 12);
  });

  it('sees a dip between two points, and has none on a line or a constant', () => {
    const dip = rangeOf(curveThrough([0, 1, 2, 3, 4], [1, 0.1, 0.1, 1, 5]));
    expect(dip.least[1]).toBeLessThan(0.1);
    expect(dip.least[0]).toBeGreaterThan(1);
    expect(dip.least[0]).toBeLessThan(2);
    const seen = (c: ClampedCurve<1>): number[] => [rangeOf(c).least[1], rangeOf(c).most[1]];
    expect(turnsOf(curveThrough([0, 5], [1, 3]))).toEqual([]);
    expect(seen(curveThrough([0, 5], [1, 3]))).toEqual([1, 3]);
    expect(seen(curveThrough([0, 2, 5, 7], [2, 2, 2, 2]))).toEqual([2, 2]);
  });
});
