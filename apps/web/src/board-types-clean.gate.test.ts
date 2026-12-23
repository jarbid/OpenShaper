// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The gallery's gate for the new geometry engine: every kind of board builds at the least and at the greatest
 * size it allows, without a fold, with the deck and the bottom meeting the rail inside the smoothness budget and
 * the volume the scale predicts. `board-types.gate.test.ts` holds today's engine to the same corners. Bottom
 * features are left out, as the preview does not build them yet.
 */
import { buildClean, CLEAN_BUDGET, measureClean, meshClean } from '@openshaper/board2/clean';
import { applyTailShape, tailWidthRange } from '@openshaper/store/rails';
import { describe, expect, it } from 'vitest';
import { measureRails, sizeRailsBoard } from './board-sizing';
import { BOARD_TYPES, greatestSize, leastSize } from './board-types';
import { templateRails } from './test/template-rails';

/** How far the volume may be from the scale's prediction (`board-types.gate.test.ts`). */
const VOLUME_TOLERANCE = 0.03;

describe('every kind of board builds in the new engine at the least and the greatest size it allows', () => {
  it.each(
    BOARD_TYPES.flatMap((type) => [
      [type.name, 'least', leastSize(type)] as const,
      [type.name, 'greatest', greatestSize(type)] as const,
    ]),
  )('%s at its %s size', async (name, _end, size) => {
    const plain = { ...(await templateRails(name)), features: [] };
    const from = measureRails(plain);
    const [drawn, sized] = [buildClean(plain), buildClean(sizeRailsBoard(plain, size))];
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
  it.each(BOARD_TYPES.map((type) => type.name))('%s', async (name) => {
    const plain = { ...(await templateRails(name)), features: [] };
    const widest = tailWidthRange(plain, 'pin').max;
    for (const request of [{ shape: 'diamond' }, { shape: 'pin', width: widest }] as const) {
      const r = buildClean(applyTailShape(plain, request));
      expect(r.ok ? '' : `${request.shape}: ${r.message}`).toBe('');
    }
  });
});
