// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { CURVES } from '../clean/budget';
import { chooseRings } from './ring';
import type { RailAsked } from './section';
import { shapeOf } from './build';
import { ringsWithEdges, ringWithEdges } from './edges';
import { chooseRing } from './ring';
import { goingOver } from './sides';
import type { OwnRail } from './sides';
import { roundTail, shortboard, swallow, winger } from './test-support/boards';

const { over } = CURVES.sides;

describe('a rail that goes over to the other side’s round the nose and the tail', () => {
  /** A rail whose numbers go by the place along the board, and those of a cut also by how far they are from the stringer. */
  const rail = (from: number, length: number, cut: boolean): OwnRail => ({
    length,
    asked(s, x): RailAsked {
      const deep = cut ? Math.cos(Math.min(1, ((1 - s) * length) / 30) * Math.PI) : 0;
      const n = from + 0.01 * x;
      return {
        band: 5 * n + deep,
        hardness: n,
        tuck: 2 * n,
        tuckShape: 0.9 * n,
        apex: 0.7 * n,
        share: n + 0.1 * deep,
        hard: { deck: 0, bottom: from },
      };
    },
  });
  const [left, right] = [rail(0.4, 210, true), rail(0.6, 190, false)];
  const numbers = (q: RailAsked): number[] => [
    ...(['band', 'hardness', 'tuck', 'tuckShape', 'apex', 'share'] as const).map((k) => q[k]),
    q.hard.deck,
    q.hard.bottom,
  ];
  const [a, b] = [goingOver(left, right), goingOver(right, left)];

  it('is the mean of the two on the stringer, to the last bit the same on both sides', () => {
    for (const [s, x] of [
      [0, 183.7],
      [1, 3.1],
    ] as const) {
      expect(numbers(a(s, x))).toEqual(numbers(b(s, x)));
      const [p, q] = [left, right].map((side) => numbers(side.asked(s, x))) as [number[], number[]];
      numbers(a(s, x)).forEach((v, i) => expect(v).toBeCloseTo(0.5 * (p[i]! + q[i]!), 14));
    }
  });

  it('is its own from there on', () => {
    const s = 1 - (1.0001 * over) / left.length;
    expect(a(s, 20)).toEqual(left.asked(s, 20));
    expect(a(0.5, 90)).toEqual(left.asked(0.5, 90));
  });

  it('goes over with continuous curvature', () => {
    /** Along the outline from the left over the tail to the right, whose x runs on evenly over the stringer. */
    const along = (t: number): number[] =>
      numbers(t < 0 ? a(1 + t / left.length, 3 + 0.4 * t) : b(1 - t / right.length, 3 + 0.4 * t));
    const h = 1e-3;
    const bend = (t: number): number[] => {
      const [p, q, r] = [along(t - h), along(t), along(t + h)];
      return q.map((v, i) => (p[i]! - 2 * v + r[i]!) / (h * h));
    };
    const [before, after] = [bend(-2 * h), bend(2 * h)];
    before.forEach((v, i) => expect(Math.abs(v - after[i]!)).toBeLessThan(2e-3));
    const [on, just] = [bend(0), bend(h)];
    on.forEach((v, i) => expect(Math.abs(v - just[i]!)).toBeLessThan(2e-3));
  });

  it('is what it is where both sides are the same', () => {
    const same = goingOver(left, left);
    for (let s = 0; s <= 1; s += 0.01)
      numbers(same(s, 150 * (1 - s))).forEach((v, i) =>
        expect(v).toBeCloseTo(numbers(left.asked(s, 150 * (1 - s)))[i]!, 14),
      );
  });
});

describe('the rail of two sides that are the same', () => {
  it.each([
    ['a squash', shortboard],
    ['a swallow', swallow],
    ['a round tail', roundTail],
    ['a winger', winger],
  ])('is that of one, hard edges and all: %s', (_, board) => {
    const shape = shapeOf({
      ...board,
      edges: [
        { seam: 'bottom', hard: 1, places: [0, 0, 0.16, 0.24] },
        { seam: 'deck', hard: 0.6, places: [0, 0, 1, 1] },
      ],
    });
    const one = chooseRing(shape.plan, shape.section);
    const asked = { ...shape, notch: false };
    const two = chooseRings(asked, asked);
    const edged = ringWithEdges(one.band, shape.edges, shape);
    const both = ringsWithEdges(two.map(({ band }) => ({ ...shape, smooth: band })));
    for (const [want, got] of [
      [one.band, two.map((q) => q.band)],
      [edged.band, both.map((q) => q.band)],
    ] as const)
      for (const band of got) {
        expect(band.cw.length).toBe(want.cw.length);
        band.cw.forEach((v, i) => expect(Math.abs(v - want.cw[i]!)).toBeLessThan(1e-10));
      }
  });
});
