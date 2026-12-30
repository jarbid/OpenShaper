// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest';
import { leftHalf, volumeOf } from './apart';
import type { XY } from './old-board';
import { cutAway, roundCut } from './tail-cut';

const [LONG, WIDE, THICK] = [40, 10, 3];

/** A quarter of an ellipse, from `deep` along the stringer out to `wide` at the tail. */
const ellipse = (deep: number, wide: number): XY[][] => [
  Array.from({ length: 401 }, (_, i): XY => {
    const a = ((i / 400) * Math.PI) / 2;
    return [deep * Math.cos(a), wide * Math.sin(a)];
  }),
];

/** The left half of a block, in squares of half a centimetre, with its faces outward. */
function block() {
  const positions: number[] = [];
  const indices: number[] = [];
  const face = (from: number[], u: number[], v: number[]): void => {
    const first = positions.length / 3;
    const [n, m] = [u, v].map((way) => 2 * Math.hypot(...way)) as [number, number];
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++)
        positions.push(...from.map((p, k) => p + (i / n) * u[k]! + (j / m) * v[k]!));
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = first + i * (m + 1) + j;
        indices.push(a, a + m + 1, a + m + 2, a, a + m + 2, a + 1);
      }
  };
  const [x, y, z] = [[LONG, 0, 0], [0, WIDE, 0], [0, 0, THICK]]; // prettier-ignore
  face([0, 0, THICK], x!, y!);
  face([0, 0, 0], y!, x!);
  face([0, WIDE, 0], z!, x!);
  face([0, 0, 0], z!, y!);
  face([LONG, 0, 0], y!, z!);
  return leftHalf({ positions, indices }, () => 'deck');
}

it('takes the cut out of the old surface and closes it with the cut’s wall', () => {
  const whole = block();
  expect(volumeOf(whole)).toBeCloseTo(2 * LONG * WIDE * THICK);
  const [deep, wide] = [8, 7];
  const cut = cutAway(whole, ellipse(deep, wide));
  const area = LONG * WIDE - (Math.PI / 4) * deep * wide;
  expect(volumeOf(cut) / (2 * area * THICK)).toBeCloseTo(1, 3);
  for (let p = 0; p < cut.part.length; p++) {
    const [at, out] = [cut.positions[3 * p]!, cut.positions[3 * p + 1]!];
    expect(Math.hypot(at / deep, out / wide)).toBeGreaterThan(0.999);
  }
});

it('takes an outline round the cut, and leaves one alone that it would make shorter', () => {
  const tail: XY[] = [[0, 0], [0, 12]]; // prettier-ignore
  const side: XY[] = [[0, 12], [90, 26], [180, 0]]; // prettier-ignore
  const ends = (pieces?: XY[][]) => pieces?.map((p) => [p[0], p.at(-1)]);
  // out to its corner, or a hair past it
  for (const wide of [12, 12.05])
    expect(ends(roundCut(ellipse(9, wide), [tail, side]))).toEqual([[[9, 0], [0, 12]], [[0, 12], [180, 0]]]); // prettier-ignore
  // some of the tail stays
  const [cut, flat, rest] = roundCut(ellipse(9, 8), [tail, side])!;
  expect(cut!.at(-1)).toEqual(flat![0]);
  expect(flat![0]![1]).toBeCloseTo(8, 2);
  expect([flat![1], rest!.length]).toEqual([[0, 12], 3]); // prettier-ignore
  expect(roundCut(ellipse(9, 14), [tail, side])).toBeUndefined();
  // a round tail
  expect(roundCut(ellipse(9, 8), [[[0, 0], [2, 9], [180, 0]]])).toBeUndefined(); // prettier-ignore
});
