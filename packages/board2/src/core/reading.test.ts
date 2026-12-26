// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board cut across, as the section editors draw it and take hold of it: the line is the surface's, the marks on it are the
 * rail's own lines, and what is read there is what was stored.
 */
import { describe, expect, it } from 'vitest';
import { cutClean, DRAG_DISPLAY, sectionClean } from '../clean';
import { STARTERS } from '../starters';
import { buildCurves, draftCurves } from './build';
import type { CurvesSurface } from './build';
import { alongBoard, readerOf } from './curve';
import { readOutline } from './outline-reader';
import { lineWidthAt, notchSlope, railAt } from './reading';
import { halfSwallow, shortboard, swallow } from './test-support/boards';
import { edgeAngles } from './test-support/read';
import type { CurvePoints, CurvesBoard } from './types';

const built = (board: CurvesBoard): CurvesSurface => {
  const r = buildCurves(board);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};
const boards = STARTERS.map((s) => [s.name, built(s.board)] as const);
const board = (name: string): CurvesSurface => boards.find((b) => b[0] === name)![1];

/** A stored curve at x. */
const valueAt = ({ board: b }: CurvesSurface, points: CurvePoints, x: number): number => {
  const d = new Float64Array(3);
  readerOf(alongBoard(points, b.length))(x, d);
  return d[0]!;
};
const all = (value: number): CurvePoints => [
  [0, value],
  [1, value],
];
const pointsOf = (line: readonly number[]): (readonly [number, number])[] =>
  Array.from({ length: line.length / 2 }, (_, i) => [line[2 * i]!, line[2 * i + 1]!] as const);

/** How near the surface goes through the exact shape, cm (docs/design/core-design.md, 3.4). */
const NEAR = 0.002;

describe.each(boards)('the %s, cut across', (_, c) => {
  it.each([0.12, 0.3, 0.5, 0.8, 0.95])('at %d of its length', (at) => {
    const x = at * c.length;
    const { line, marks } = cutClean(c, x);
    const p = pointsOf(line);
    expect(marks.map((m) => m.row)).toEqual([3, 2, 1]);
    const [bottomEdge, widest, deckEdge] = marks.map((m) => m.i) as [number, number, number];

    // the deck and the bottom are the heights that the stored lines give, and the line goes round without a gap
    const z = new Float64Array(3);
    p.forEach(([y, height], i) => {
      if (i > bottomEdge && i < deckEdge) return;
      c.shape.heights[i <= bottomEdge ? 'bottom' : 'deck'](x, y, z);
      expect(Math.abs(height - z[0]!)).toBeLessThan(NEAR);
    });
    expect([p[0]![0], p.at(-1)![0]]).toEqual([expect.closeTo(0, 9), expect.closeTo(0, 9)]);
    const longest = Math.max(
      ...p.slice(1).map((q, i) => Math.hypot(q[0] - p[i]![0], q[1] - p[i]![1])),
    );
    const half = readOutline(c.board.outline, c.board.length).outAt(at);
    expect(longest).toBeLessThan(half / DRAG_DISPLAY.acrossHalf);

    // it is widest on the outline, and there as high as the stored share of the rail's height
    expect(Math.abs(p[widest]![0] - half)).toBeLessThan(NEAR);
    expect(Math.max(...p.map((q) => q[0])) - p[widest]![0]).toBeLessThan(NEAR);
    const rail = railAt(c, marks[1]!.s);
    const apex = valueAt(c, c.board.rail.apex, x);
    expect(Math.abs(p[widest]![1] - (rail.low + apex * (rail.high - rail.low)))).toBeLessThan(NEAR);
  });

  it('is the surface’s own section', () => {
    const x = 0.4 * c.length;
    const p = pointsOf(cutClean(c, x).line);
    const fine = pointsOf(sectionClean(c, x));
    // each point of the finer one lies on a side of the other
    for (const [y, z] of fine) {
      const near = Math.min(
        ...p.slice(1).map((q, i) => {
          const a = p[i]!;
          const run = [q[0] - a[0], q[1] - a[1]] as const;
          const t = ((y - a[0]) * run[0] + (z - a[1]) * run[1]) / (run[0] ** 2 + run[1] ** 2);
          const f = Math.min(1, Math.max(0, t || 0));
          return Math.hypot(a[0] + f * run[0] - y, a[1] + f * run[1] - z);
        }),
      );
      expect(near).toBeLessThan(0.02);
    }
  });
});

describe('what is read where a board is cut', () => {
  const c = board('Shortboard');

  it('is the rail’s widths as stored where there is room', () => {
    const wide = board('Longboard');
    const x = 0.5 * wide.length;
    const { marks } = cutClean(wide, x);
    const rail = railAt(wide, marks[1]!.s);
    const { band, tuck } = wide.board.rail;
    // the room makes a rail narrower by a share that grows with its width, and never wider (rule 6)
    for (const [there, stored] of [
      [rail.band, valueAt(wide, band, x)],
      [rail.tuck, valueAt(wide, tuck, x)],
    ] as const) {
      expect(there).toBeLessThanOrEqual(stored);
      expect(there).toBeGreaterThan(0.95 * stored);
    }
  });

  it('is each side’s own where they differ', () => {
    const rail = { ...shortboard.rail, band: all(3), tuck: all(1.2) };
    const uneven = built({ ...shortboard, right: { rail } });
    const s = 0.5;
    const [left, right] = [railAt(uneven, s), railAt(uneven, s, true)];
    const { x } = uneven.shape.section(s);
    for (const of of ['band', 'tuck'] as const) {
      expect(left[of] / valueAt(uneven, shortboard.rail[of], x)).toBeCloseTo(1, 1);
      expect(right[of] / rail[of][0]![1]).toBeCloseTo(1, 1);
    }
    expect(railAt(c, s, true)).toEqual(railAt(c, s));
  });

  it('is the angle of the hard edge, and none where there is none', () => {
    const { angles } = edgeAngles(c, c.shape, 'bottom', 201);
    angles.forEach(({ x, angle }, i) => {
      const { deck, bottom } = railAt(c, i / 200).angle;
      expect(deck).toBe(0);
      expect(Math.abs(bottom - angle), `${x.toFixed(1)} cm`).toBeLessThan(0.25);
    });
    const soft = built({ ...c.board, edges: [] });
    expect(railAt(soft, 0.9).angle).toEqual({ deck: 0, bottom: 0 });
  });

  it('is the width the deck’s lines are shares of', () => {
    const x = 0.5 * c.length;
    const half = readOutline(c.board.outline, c.board.length).outAt(0.5);
    expect(Math.abs(lineWidthAt(c, x) - half)).toBeLessThan(0.1);
    // on a line the deck has fallen by its share of the thickness
    const { share, points } = c.board.deckLines[1]!;
    const z = new Float64Array(3);
    c.shape.heights.deck(x, share * lineWidthAt(c, x), z);
    const [top, foot] = [c.board.deck, c.board.rocker].map((q) => valueAt(c, q, x)) as [
      number,
      number,
    ];
    expect((top - z[0]!) / (top - foot)).toBeCloseTo(valueAt(c, points, x), 9);
  });
});

it('a step of a drag is cut as the board let go of', () => {
  const c = board('Groveler');
  const lines = c.board.deckLines.map((l) => ({
    ...l,
    points: l.points.map((p) => [p[0], p[1] + 0.05] as const),
  }));
  const moved = { ...c.board, deckLines: lines };
  const step = draftCurves(moved, c);
  if (!step.ok) throw new Error(step.message);
  const [a, b] = [step.value, built(moved)].map((q) => pointsOf(cutClean(q, 0.5 * c.length).line));
  const top = (p: typeof a): number => p!.at(-1)![1];
  expect(Math.abs(top(a) - top(b))).toBeLessThan(NEAR);
  const area = (p: typeof a): number =>
    p!.slice(1).reduce((sum, q, i) => sum + 0.5 * (p![i]![0] * q[1] - q[0] * p![i]![1]), 0);
  expect(Math.abs(area(a) / area(b) - 1)).toBeLessThan(1e-3);
});

it('behind the bottom of a notch it goes round one tip', () => {
  const c = board('Fish');
  const { line, marks } = cutClean(c, 6);
  const p = pointsOf(line);
  expect(p[0]).toEqual(p.at(-1));
  expect(Math.min(...p.map((q) => q[0]))).toBeGreaterThan(0.5);
  expect(marks.filter((m) => m.row === 2)).toHaveLength(3);
});

describe('the slope down into a notch, from above', () => {
  const slope = (...reach: readonly [tips: number, middle: number]) =>
    notchSlope(built({ ...swallow, notch: { reach, hardness: 0.41, line: 0, upright: 0.15 } }))!;

  it('starts as far in from the cut as is stored, where that has room', () => {
    const { line, reach, deepest, holds } = slope(1, 1.5);
    expect(reach).toEqual([1, 1.5]);
    expect(deepest).toBeCloseTo(1.5, 2);
    // the cut is deepest on the stringer, and the slope starts straight ahead of it
    expect(holds.middle.y).toBeCloseTo(0, 9);
    expect(line.slice(-2)).toEqual([
      expect.closeTo(holds.middle.x + deepest, 9),
      expect.closeTo(0, 9),
    ]);
  });

  it('is taken hold of on the line that was asked for, and moves with what is stored', () => {
    for (const [tips, middle] of [
      [1, 2],
      [3, 0.5],
      [1, 30],
    ] as const) {
      const { asked, holds } = slope(tips, middle);
      for (const [{ x, y, nx, ny, from, per }, width] of [
        [holds.tips, tips],
        [holds.middle, middle],
      ] as const) {
        const [px, py] = [from + per * width].map((d) => [x + d * nx, y + d * ny])[0]!;
        const off = pointsOf(asked).map(([qx, qy]) => Math.hypot(qx - px!, qy - py!));
        expect(Math.min(...off)).toBeLessThan(1e-9);
        // a hand that pulls it is followed
        expect(per).toBeGreaterThan(0.5);
      }
    }
  });

  it('says how much has room, of more than that', () => {
    const { line, asked, reach, deepest, holds } = slope(1, 30);
    expect(reach[1]).toBeLessThan(5);
    expect(deepest).toBeLessThan(reach[1]);
    expect(line.at(-2)! - holds.middle.x).toBeCloseTo(deepest, 9);
    expect(asked.at(-2)! - holds.middle.x).toBeCloseTo(30, 9);
  });

  it('is that of the side which is cut where the two differ, and is followed there too', () => {
    const notch = { reach: [1, 1.5], hardness: 0.41, line: 0, upright: 0.15 } as const;
    const { outline, right, ...half } = halfSwallow;
    const pair = [
      { ...half, outline, right, notch },
      { ...half, outline: right.outline, right: { outline }, notch },
    ].map(built);
    const [cut, turned] = [notchSlope(pair[0]!)!, notchSlope(pair[1]!, true)!];
    expect([notchSlope(pair[0]!, true), notchSlope(pair[1]!)]).toEqual([null, null]);
    pointsOf(cut.line).forEach((p, i) => {
      const q = pointsOf(turned.line)[i]!;
      expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(1e-9);
    });
    // on the stringer the slope starts where the mean of the cut's own width and the round side's rail has it
    const { x, from, per } = cut.holds.middle;
    const band = valueAt(pair[0]!, half.rail.band, x);
    expect(per).toBeCloseTo(0.5, 9);
    expect(from + per * 1.5).toBeCloseTo((1.5 + band) / 2, 9);
    expect(cut.deepest / (from + per * 1.5)).toBeGreaterThan(0.9);
    expect(cut.deepest).toBeLessThan(from + per * 1.5);
  });

  it('is none where the rail runs on round the cut', () => {
    expect(notchSlope(built(swallow))).toBeNull();
  });
});

it('at the very ends there is a little of the rail and no more', () => {
  const c = board('Mid length');
  for (const x of [0, c.length]) {
    const { line, marks } = cutClean(c, x);
    expect(Math.max(...line.filter((_, i) => i % 2 === 0))).toBeLessThan(1);
    expect(marks.map((m) => m.row)).toEqual([2]);
  }
});
