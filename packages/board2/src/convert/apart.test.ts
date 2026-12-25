// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest';
import { apart, leftHalf, volumeOf } from './apart';
import type { Half } from './apart';

/** Half a ball of radius `r` about the origin, `n` steps from pole to pole, with `out` on it besides. */
function ball(r: number, n: number, out: (x: number, z: number) => number = () => 0): Half {
  const positions: number[] = [];
  const indices: number[] = [];
  const row = 2 * n + 1;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j < row; j++) {
      const [a, b] = [(Math.PI * i) / n, (Math.PI * j) / n];
      const [x, y, z] = [Math.cos(a), Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b)];
      const at = r + out(x, z);
      positions.push(at * x, at * y, at * z);
      if (i < n && j < row - 1) {
        const k = i * row + j;
        indices.push(k, k + row, k + 1, k + 1, k + row, k + row + 1);
      }
    }
  return leftHalf({ positions, indices }, () => 'deck');
}

it('gives a ball its volume, the nearer the finer its triangles', () => {
  const real = (4 / 3) * Math.PI * 10 ** 3;
  const [coarse, fine] = [30, 60].map((n) => Math.abs(volumeOf(ball(10, n)) - real) / real);
  expect(fine).toBeLessThan(0.003);
  expect(coarse! / fine!).toBeGreaterThan(3.5);
});

it('gives two balls in each other the gap between them, and finds a bump on either', () => {
  const [a, b] = [ball(10, 60), ball(10.2, 60)];
  const even = apart(a, b);
  expect(even.most.cm).toBeCloseTo(0.2, 1);
  expect(even.typical).toBeCloseTo(0.2, 1);
  // a small one, of 3 mm, on the side of the nose
  const bump = ball(10, 60, (x, z) => 0.3 * Math.exp(-60 * ((x - 0.8) ** 2 + (z - 0.6) ** 2)));
  for (const both of [apart(a, bump), apart(bump, a)]) {
    expect(both.most.cm).toBeCloseTo(0.3, 1);
    expect(both.most.x).toBeCloseTo(8, 0);
    expect(both.typical).toBeLessThan(0.15);
  }
});
