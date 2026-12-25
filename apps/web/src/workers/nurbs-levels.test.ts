// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type CurvesBoard } from '@openshaper/board2/core';
import { cutClean, meshClean } from '@openshaper/board2/clean';
import { STARTERS } from '@openshaper/board2/starters';
import { createCurvesStore } from '@openshaper/store/curves';
import { describe, expect, it } from 'vitest';
import { READER } from '../curves/engine';
import { levelHeights } from './nurbs-levels';

const starter = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;

function concave(): CurvesBoard {
  const store = createCurvesStore({ name: 'Shortboard', board: starter('Shortboard') }, READER);
  store.getState().chooseBottom('single');
  return store.getState().board;
}

describe('the heights of the level lines', () => {
  it.each([
    ['Shortboard', starter('Shortboard')],
    ['a concave', concave()],
    ['Fish', starter('Fish')],
  ])('%s: counts from the centre of the board’s own section', (_, board) => {
    const built = buildCurves(board);
    if (!built.ok) throw new Error(built.message);
    for (const share of [0.2, 0.5, 0.8]) {
      const x = share * board.length;
      // the section goes from the bottom's centre round to the deck's
      const { line } = cutClean(built.value, x);
      const ends = Float32Array.of(x, 0, line[1]!, x, 0, line.at(-1)!);
      const [bottom, deck] = levelHeights(board, ends, Uint8Array.of(1, 0));
      expect(bottom).toBeCloseTo(0, 3);
      expect(deck).toBeCloseTo(0, 3);
    }
  });

  it('is below the centre on a domed deck and above it beside a concave', () => {
    const board = concave();
    const built = buildCurves(board);
    if (!built.ok) throw new Error(built.message);
    const { line } = cutClean(built.value, board.length / 2);
    const mesh = meshClean(built.value);
    const heights = levelHeights(board, mesh.positions, mesh.face);
    const near = (face: number) =>
      Array.from(heights).filter(
        (_, i) =>
          mesh.face[i] === face &&
          Math.abs(mesh.positions[3 * i]! - board.length / 2) < 3 &&
          Math.abs(mesh.positions[3 * i + 1]! - line[0]! - 12) < 1,
      );
    expect(Math.max(...near(0))).toBeLessThan(-0.1);
    expect(Math.min(...near(1))).toBeLessThan(-0.05);
  });
});
