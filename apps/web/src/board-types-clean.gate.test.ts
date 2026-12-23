// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The gallery's gate for the new geometry engine: every kind of board builds at the least and at the greatest
 * size it allows, without a fold, with the deck and the bottom meeting the rail inside the smoothness budget and
 * the volume the scale predicts. `board-types.gate.test.ts` holds today's engine to the same corners. The boards are
 * the ones the app opens, less the hard edge of their rails and their bottom shapes, which the new engine does not
 * build yet.
 */
import type { RailsBoard } from '@openshaper/board2';
import { buildClean, CLEAN_BUDGET, measureClean, meshClean } from '@openshaper/board2/clean';
import { applyTailShape, tailWidthRange } from '@openshaper/store/rails';
import { describe, expect, it } from 'vitest';
import { measureRails } from './board-sizing';
import {
  BOARD_TYPES,
  greatestSize,
  leastSize,
  type BoardSize,
  type BoardType,
} from './board-types';
import { openedRails } from './test/template-rails';

/** How far the volume may be from the scale's prediction (`board-types.gate.test.ts`). */
const VOLUME_TOLERANCE = 0.03;

/** The board a kind opens as at `size`, with what the new engine does not build yet taken off it. */
async function softBoard(type: BoardType, size?: BoardSize): Promise<RailsBoard> {
  const board = await openedRails(type, size);
  const plus = board.rails.plus.map(({ x, rail }) => ({
    x,
    rail: { ...rail, bottomEdge: 0, deckEdge: 0 },
  }));
  return { ...board, rails: { ...board.rails, plus }, features: [] };
}

describe('every kind of board builds in the new engine at the least and the greatest size it allows', () => {
  it.each(
    BOARD_TYPES.flatMap((type) => [
      [type.name, 'least', leastSize(type), type] as const,
      [type.name, 'greatest', greatestSize(type), type] as const,
    ]),
  )('%s at its %s size', async (_name, _end, size, type) => {
    const plain = await softBoard(type);
    const from = measureRails(plain);
    const [drawn, sized] = [buildClean(plain), buildClean(await softBoard(type, size))];
    if (!drawn.ok) throw new Error(drawn.message);
    if (!sized.ok) throw new Error(sized.message);
    expect(sized.value.report.seam.degrees).toBeLessThan(CLEAN_BUDGET.g1Degrees);
    expect(meshClean(sized.value).indices.length).toBeGreaterThan(0);
    const predicted =
      measureClean(drawn.value).volume *
      (size.length / from.length) *
      (size.width / from.width) *
      (size.thickness / from.thickness);
    const { volume } = measureClean(sized.value);
    expect(Math.abs(volume / predicted - 1)).toBeLessThan(VOLUME_TOLERANCE);
  });
});

describe('every kind of board builds in the new engine with the tails whose corners are tightest for its rail', () => {
  it.each(BOARD_TYPES.map((type) => [type.name, type] as const))('%s', async (_name, type) => {
    const plain = await softBoard(type);
    const widest = tailWidthRange(plain, 'pin').max;
    for (const request of [{ shape: 'diamond' }, { shape: 'pin', width: widest }] as const) {
      const r = buildClean(applyTailShape(plain, request));
      expect(r.ok ? '' : `${request.shape}: ${r.message}`).toBe('');
    }
  });
});
