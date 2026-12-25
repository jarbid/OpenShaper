// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { CURVES } from '../clean/budget';
import { chooseRings } from './ring';
import type { RailAsked } from './section';
import { shapeOf } from './build';
import { ringsWithEdges, ringWithEdges } from './edges';
import { chooseRing } from './ring';
import { differs, goingOver, sideOf } from './sides';
import type { OwnRail } from './sides';
import { roundTail, shortboard, swallow, winger } from './test-support/boards';
import type { Contour, CurvesBoard, Fin, HardEdge } from './types';
import { checkBoard } from './validate';

const { over } = CURVES.sides;

describe('one side of a board', () => {
  const fin: Fin = {
    ...{ where: 'pair', at: 0.17, inset: 3, base: 11, depth: 11, sweep: 0, toe: 3, cant: 6 },
    ...{ blade: 'side', foil: '80/20' },
  };
  const edge: HardEdge = { seam: 'bottom', hard: 1, places: [0, 0, 0.2, 0.3] };
  const double: Contour = {
    ...{ kind: 'double', from: 0.1, to: 0.7, places: [0, 0, 0.3, 0.5] },
    depth: [
      [0, 0.2],
      [1, 0.2],
    ],
  };
  const vee: Contour = { kind: 'vee', keel: 0.3, places: double.places, depth: double.depth };
  const channels: Contour = {
    ...{ kind: 'channels', each: 2, front: [0.05, 0.3], back: [0.03, 0.25], land: 0.3 },
    ...{ profile: 'wedge', wall: 0.2, depth: double.depth, places: [0, 0, 0.2, 0.35] },
  };
  const plain: CurvesBoard = {
    ...swallow,
    contours: [vee, double],
    edges: [edge],
    notch: { reach: [1, 2], hardness: 0.41, line: 0, upright: 0.15 },
    fins: { system: 'futures', fins: [fin, { ...fin, where: 'centre', inset: 0 }] },
  };

  it('is the board itself where it says nothing of sides', () => {
    for (const board of [shortboard, plain]) {
      expect(differs(board)).toBe(false);
      expect(sideOf(board, 'left')).toBe(board);
      expect(sideOf(board, 'right')).toBe(board);
    }
  });

  it('has on both sides what is on that one', () => {
    const rail = { ...shortboard.rail, apex: double.depth };
    const [middle, ...tail] = roundTail.outline.points;
    const outline = {
      ...roundTail.outline,
      points: [{ ...middle!, ...swallow.outline.points[0]! }, ...tail.slice(1)],
    };
    const board: CurvesBoard = {
      ...plain,
      right: { outline, rail },
      contours: [vee, { ...double, side: 'right' }, { ...channels, side: 'left' }],
      edges: [
        { ...edge, side: 'left' },
        { ...edge, hard: 0.5, side: 'right' },
      ],
      fins: { system: 'futures', fins: [fin, { ...fin, where: 'left', at: 0.1 }] },
    };
    expect(differs(board)).toBe(true);
    checkBoard(board);
    const { notch: _, ...round } = plain;
    const [left, right] = (['left', 'right'] as const).map((side) => sideOf(board, side));
    expect(left).toEqual({
      ...plain,
      contours: [vee, channels],
      fins: { system: 'futures', fins: [fin, { ...fin, at: 0.1 }] },
    });
    // the round side has no cut to have an edge
    expect(right).toEqual({
      ...round,
      ...{ outline, rail, edges: [{ ...edge, hard: 0.5 }] },
      fins: { system: 'futures', fins: [fin] },
    });
  });

  it('knows a fin that stands alone from a side that differs', () => {
    const board: CurvesBoard = {
      ...plain,
      fins: { system: 'futures', fins: [{ ...fin, where: 'right' }] },
    };
    expect(differs(board)).toBe(false);
    expect(sideOf(board, 'left').fins!.fins).toEqual([]);
    expect(sideOf(board, 'right').fins!.fins).toEqual([fin]);
  });
});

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
