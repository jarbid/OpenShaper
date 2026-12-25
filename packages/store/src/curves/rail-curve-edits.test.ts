// SPDX-License-Identifier: GPL-3.0-or-later
import type { CurvesBoard } from '@openshaper/board2/core';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import { addRailPoint, moveRailPoint, removeRailPoint } from './rail-curve-edits';
import { RAIL_RANGE } from './section-edits';
import { reader } from './test-support/reader';

const board: CurvesBoard = STARTERS.find((s) => s.name === 'Shortboard')!.board;
const read = (b: CurvesBoard, at: number) => reader.read(b.rail.band, b.length)(at);

describe('a rail number point by point', () => {
  it('gets a point on its curve, and leaves the other numbers alone', () => {
    const more = addRailPoint(board, 'band', 0.37, reader);
    expect(more.rail.band).toHaveLength(board.rail.band.length + 1);
    expect(read(more, 0.37)).toBeCloseTo(read(board, 0.37), 12);
    expect(more.rail.apex).toBe(board.rail.apex);
    const i = more.rail.band.findIndex((p) => p[0] === 0.37);
    expect(removeRailPoint(more, 'band', i).rail.band).toEqual(board.rail.band);
    expect(removeRailPoint(more, 'band', 0)).toBe(more);
  });

  it('stops at the range and at its neighbours, and an end keeps its place', () => {
    const more = addRailPoint(board, 'band', 0.37, reader);
    const i = more.rail.band.findIndex((p) => p[0] === 0.37);
    const far = moveRailPoint(more, 'band', i, [2, 99]).rail.band;
    expect(far[i]![1]).toBe(RAIL_RANGE.band.max);
    expect(far[i]![0]).toBeLessThan(far[i + 1]![0]);
    expect(moveRailPoint(more, 'band', i, [0.37, -5]).rail.band[i]).toEqual([
      0.37,
      RAIL_RANGE.band.min,
    ]);
    expect(moveRailPoint(more, 'band', 0, [0.5, 2]).rail.band[0]).toEqual([0, 2]);
    // up and down only, with the rounding of a hand: the same place to the last bit
    expect(moveRailPoint(more, 'band', i, [0.37 + 1e-12, 2]).rail.band[i]![0]).toBe(0.37);
  });
});
