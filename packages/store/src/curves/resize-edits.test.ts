// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type CurvesBoard } from '@openshaper/board2/core';
import { measureClean, shapeNumbers } from '@openshaper/board2/clean';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import { createCurvesStore, resizeBoard, type Resize } from './index';
import { reader } from './test-support/reader';

const measure = (board: CurvesBoard) => {
  const built = buildCurves(board);
  if (!built.ok) throw new Error(built.message);
  return { ...shapeNumbers(built.value), volume: measureClean(built.value).volume };
};

const all = (f: number): Resize => ({ length: f, width: f, thickness: f });
const SIZES = (f: number): readonly Resize[] => [
  { ...all(1), length: f },
  { ...all(1), width: f },
  { ...all(1), thickness: f },
  all(f),
];

describe('a board in another size', () => {
  it.each(STARTERS.map((s) => [s.name, s.board] as const))(
    '%s is the size asked for, 5 percent up and down',
    (_, board) => {
      const was = measure(board);
      for (const by of [...SIZES(1.05), ...SIZES(0.95)]) {
        const now = measure(resizeBoard(board, by, reader));
        const label = JSON.stringify(by);
        expect(now.length, label).toBeCloseTo(was.length * by.length, 9);
        expect(now.width, label).toBeCloseTo(was.width * by.width, 2);
        expect(now.thickness, label).toBeCloseTo(was.thickness * by.thickness, 2);
        const volume = was.volume * by.length * by.width * by.thickness;
        const similar = by.length === by.width && by.width === by.thickness;
        // the same shape bigger or smaller: the litres go by the cube
        expect(now.volume / volume, label).toBeCloseTo(1, similar ? 4 : 2);
      }
    },
  );

  it('has the edge of a cut start as much further in as the board is wider', () => {
    const fish = STARTERS.find((s) => s.name === 'Fish')!.board;
    const [tips, middle] = fish.notch!.reach;
    const { notch } = resizeBoard(fish, { length: 1, width: 1.1, thickness: 1 }, reader);
    expect(notch).toEqual({ ...fish.notch, reach: [tips * 1.1, middle * 1.1] });
  });

  it('keeps every place along the board, and is one step to undo', () => {
    const { name, board } = STARTERS[0]!;
    const store = createCurvesStore({ name, board }, reader);
    store.getState().resize({ length: 1.05, width: 1.05, thickness: 1.05 });
    const places = (b: CurvesBoard) => [
      b.outline.points.map((p) => p.at),
      b.rocker.map(([at]) => at),
      b.deck.map(([at]) => at),
      // an edge that follows the fins goes with their bases, which are bought and stay
      b.edges.filter((e) => e.follows !== 'fins').map((e) => e.places),
      b.fins?.fins.map((f) => f.at),
    ];
    expect(places(store.getState().board)).toEqual(places(board));
    store.getState().undo();
    expect(store.getState().board).toBe(board);
  });
});
