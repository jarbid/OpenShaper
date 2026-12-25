// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { rootOf } from './root';

describe('where a number comes to nothing between two places', () => {
  it.each([
    ['a straight line', (t: number) => 3 * t - 1, 1 / 3, 4],
    ['a curve', (t: number) => 0.5 - t * t, Math.SQRT1_2, 12],
    ['a steep curve', (t: number) => Math.exp(8 * t) - 3, Math.log(3) / 8, 12],
    ['a corner', (t: number) => (t < 0.2 ? 5 : 1e-3) * (t - 0.2), 0.2, 70],
    ['a step', (t: number) => (t < 0.4 ? -1 : 1), 0.4, 70],
    ['the one end', (t: number) => t, 0, 3],
    ['the other end', (t: number) => t - 1, 1, 3],
  ])('%s: to rounding, from either end, in few steps', (_, f, root, most) => {
    for (const [from, to] of [
      [0, 1],
      [1, 0],
    ] as const) {
      let reads = 0;
      const at = rootOf(
        (t) => {
          reads++;
          return f(t);
        },
        from,
        to,
      );
      expect(Math.abs(at - root)).toBeLessThan(4 * Number.EPSILON);
      expect(reads).toBeLessThanOrEqual(most);
    }
  });

  it('is not looked for where the signs are the same', () => {
    expect(() => rootOf((t) => 1 + t, 0, 1)).toThrow('signs');
  });
});
