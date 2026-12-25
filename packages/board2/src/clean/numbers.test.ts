// SPDX-License-Identifier: GPL-3.0-or-later
import { createScratch, surfaceEvalInto } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { buildCurves, draftCurves } from '../core/build';
import { box, halfSwallow, plank, slanted, swallow } from '../core/test-support/boards';
import { alongBoard, rangeOf, readerOf } from '../core/curve';
import type { CurvesBoard } from '../core/types';
import { STARTERS } from '../starters';
import { DRAWN } from '../study/test-support/starters';
import { CURVES_BUDGET } from './budget';
import { measuredNumbers, numbersAt, shapeNumbers, stringerOf } from './numbers';

const built = (board: CurvesBoard) => {
  const r = buildCurves(board);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

describe('the numbers of a plank', () => {
  const c = built(plank());

  it('are its sizes', () => {
    const n = shapeNumbers(c);
    expect(n.length).toBeCloseTo(180, 6);
    expect(n.width).toBeCloseTo(48, 2);
    expect(n.noseWidth).toBeCloseTo(48, 2);
    expect(n.tailWidth).toBeCloseTo(48, 2);
    expect(n.middleThickness).toBeCloseTo(6, 2);
    expect(n.thickness).toBeCloseTo(6, 2);
  });

  it('are read at a place as for the whole board', () => {
    expect(numbersAt(c, [0, 60])).toEqual([
      { rocker: expect.closeTo(0, 2) },
      {
        width: expect.closeTo(48, 2),
        thickness: expect.closeTo(6, 2),
        rocker: expect.closeTo(0, 2),
      },
    ]);
  });

  it('lie flat on a table, their centre in the middle', () => {
    const m = measuredNumbers(c);
    expect([m.noseRocker, m.tailRocker, m.noseOnTable, m.tailOnTable]).toEqual(
      [0, 0, 0, 0].map((v) => expect.closeTo(v, 2)),
    );
    expect(m.centreAt).toBeCloseTo(90, 3);
  });
});

it('reads the rocker and the thickest place of a bent and foiled plank', () => {
  const board: CurvesBoard = {
    ...plank(),
    rocker: [
      [0, 4],
      [0.5, 0],
      [1, 10],
    ],
    deck: [
      [0, 9],
      [0.5, 6],
      [0.7, 8],
      [1, 13],
    ],
  };
  const c = built(board);
  const m = measuredNumbers(c);
  // the curve through these points dips a little under its middle one
  const lowest = rangeOf(alongBoard(board.rocker, board.length)).least[1];
  expect(m.noseRocker).toBeCloseTo(10 - lowest, 2);
  expect(m.tailRocker).toBeCloseTo(4 - lowest, 2);
  const n = shapeNumbers(c);
  expect(n.thickness).toBeGreaterThan(n.middleThickness);
  expect(n.thickestAt).toBeGreaterThan(90);
});

describe('a plank with a concave the whole length', () => {
  const c = built({
    ...plank(),
    contours: [
      {
        kind: 'concave',
        out: 0.9,
        places: [0, 0, 1, 1],
        depth: [
          [0, 0.4],
          [1, 0.4],
        ],
      },
    ],
  });

  it('keeps the rocker that was typed', () => {
    const m = measuredNumbers(c);
    expect(m.noseRocker).toBeCloseTo(0, 6);
    expect(m.tailRocker).toBeCloseTo(0, 6);
  });

  it('is as thin on the stringer as a calliper finds it', () => {
    expect(shapeNumbers(c).middleThickness).toBeCloseTo(6 - 0.4, 2);
  });
});

describe('the numbers of a board whose sides differ', () => {
  it('are those of both sides together', () => {
    const c = built({ ...plank({ outline: box(24, 14) }), right: { outline: box(17, 9) } });
    const n = shapeNumbers(c);
    for (const width of [n.width, n.noseWidth, n.tailWidth]) expect(width).toBeCloseTo(41, 2);
    expect(n.thickness).toBeCloseTo(6, 2);
    const m = measuredNumbers(c);
    expect([m.noseOnTable, m.tailOnTable]).toEqual([0, 0].map((v) => expect.closeTo(v, 2)));
  });

  it.each([
    ['half a swallow beside half a round tail', halfSwallow],
    ['a tail edge at a slant', slanted],
  ])('have the stored thickness on the stringer up to the very ends, on %s', (_, board) => {
    const c = built(board);
    const [deck, bottom] = [c.parts.deck, c.parts.bottom].map(stringerOf);
    const [from, to] = [Math.max(deck!.from, bottom!.from), Math.min(deck!.to, bottom!.to)];
    const xs = Array.from({ length: 81 }, (_, i) => from + ((to - from) * (i + 0.5)) / 81);
    const [high, low] = [board.deck, board.rocker].map((p) =>
      readerOf(alongBoard(p, board.length)),
    );
    const [h, l] = [new Float64Array(3), new Float64Array(3)];
    numbersAt(c, xs).forEach(({ thickness }, i) => {
      high!(xs[i]!, h);
      low!(xs[i]!, l);
      expect(Math.abs(thickness! - h[0]! + l[0]!)).toBeLessThan(2 * CURVES_BUDGET.panel);
    });
  });

  it('have one side alone where the other does not reach', () => {
    const [left, both] = numbersAt(built(halfSwallow), [2, 6]);
    const one = numbersAt(built(swallow), [2, 6]);
    expect(left!.width).toBeCloseTo(one[0]!.width! / 2, 1);
    expect(left!.thickness).toBeUndefined();
    expect(both!.width).toBeGreaterThan(one[1]!.width! / 2);
  });
});

describe.each(STARTERS.map((s) => [s.name, s.board] as const))('the %s', (name, board) => {
  const size = DRAWN.find((s) => s.name === name)!;
  const c = built(board);
  const n = shapeNumbers(c);

  it('has the size it was drawn to', () => {
    expect(n.length).toBeCloseTo(size.length, 2);
    expect(Math.abs(n.width - size.width)).toBeLessThan(0.15);
    expect(Math.abs(n.thickness - size.thickness)).toBeLessThan(0.15);
    const m = measuredNumbers(c);
    expect(Math.abs(m.noseRocker - size.rocker.nose)).toBeLessThan(0.15);
    expect(Math.abs(m.tailRocker - size.rocker.tail)).toBeLessThan(0.15);
  });

  it('reads the same off a step of a drag', () => {
    const r = draftCurves(board);
    if (!r.ok) throw new Error(r.message);
    const d = shapeNumbers(r.value);
    for (const key of Object.keys(n) as (keyof typeof n)[])
      // where a flat greatest is may wander
      if (!key.endsWith('At')) expect(d[key]).toBeCloseTo(n[key], 1);
  });

  it('has its bottom on the rocker line up to where a tip is rounded', () => {
    const p = new Float64Array(3);
    const scratch = createScratch({ maxDegree: 3, maxDerivs: 0 });
    // the ring's two ends, at the bottom's edge
    for (const s of [0, 1]) {
      surfaceEvalInto(c.parts.ring.band, s, 3, 0, p, 0, scratch);
      expect(Math.abs(p[2]! - c.rocker(p[0]!))).toBeLessThan(CURVES_BUDGET.panel);
    }
  });
});
