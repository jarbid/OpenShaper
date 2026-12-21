// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { TRIM } from '../params';
import { studyBoard } from '../study/test-support/boards';
import { buildLoop } from './loop';
import type { Loop } from './loop';
import { loopDefOf } from './outline';

/** The local feature size by its definition: every pair of samples. */
function everyPair({ n, x, y, nx, ny }: Loop): Float64Array {
  return Float64Array.from({ length: n }, (_, i) => {
    let size: number = TRIM.featureCap;
    for (let j = 0; j < n; j++) {
      const gap = Math.abs(j - i);
      if (gap < TRIM.featureSkip || gap > n - TRIM.featureSkip) continue;
      const dx = x[j]! - x[i]!;
      const dy = y[j]! - y[i]!;
      const inward = dx * nx[i]! + dy * ny[i]!;
      if (inward > TRIM.featureInside) size = Math.min(size, (dx * dx + dy * dy) / (2 * inward));
    }
    return size;
  });
}

describe('the local feature size', () => {
  it('is the number a search of every pair gives, bit for bit', () => {
    for (const name of ['shortboard', 'longboard', 'fish', 'swallow', 'asymmetric'] as const) {
      const board = studyBoard(name);
      for (const spacingMax of [0.15, 0.6]) {
        const loop = buildLoop(loopDefOf(board.outline, board.corners), { spacingMax });
        expect(loop.lfs, `${name} at ${spacingMax} cm`).toEqual(everyPair(loop));
      }
    }
  });

  it('is the radius, everywhere inside a circle', () => {
    const at = (a: number): [number, number] => [100 + 40 * Math.cos(a), 40 * Math.sin(a)];
    const arc = (from: number): Float64Array =>
      Float64Array.from(
        // fine enough that the polygon's own flats do not read as the board's far side
        Array.from({ length: 14401 }, (_, k) => at(from + (Math.PI * k) / 14400)).flat(),
      );
    const loop = buildLoop({
      pieces: [
        { pts: arc(0), kind: 0 },
        { pts: arc(Math.PI), kind: 0 },
      ],
      corners: [0, 0],
    });
    for (const r of loop.lfs) expect(Math.abs(r - 40)).toBeLessThan(0.01);
  });
});
