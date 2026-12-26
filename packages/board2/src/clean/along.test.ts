// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { buildCurves } from '../core/build';
import { halfSwallow, plank } from '../core/test-support/boards';
import type { CurvesBoard } from '../core/types';
import { STARTERS } from '../starters';
import { measureClean } from './measure';
import { areaClean, sectionClean, traceClean, volumeAlong } from './section';

const built = (board: CurvesBoard) => {
  const r = buildCurves(board);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

/** The area under the line, by the trapezoid rule. */
function under(line: readonly number[]): number {
  let sum = 0;
  for (let i = 2; i < line.length; i += 2)
    sum += ((line[i]! - line[i - 2]!) * (line[i + 1]! + line[i - 1]!)) / 2;
  return sum;
}

/** The area of the section's own points joined by straight lines, both halves. */
function straight(points: readonly number[]): number {
  let sum = 0;
  for (let i = 2; i < points.length; i += 2)
    sum += ((points[i]! + points[i - 2]!) * (points[i + 1]! - points[i - 1]!)) / 2;
  return 2 * Math.abs(sum);
}

describe('the volume along the board', () => {
  it('is the same at every place of a plank, and what its section holds', () => {
    const c = built(plank());
    const [a, b, d] = [30, 90, 150].map((x) => areaClean(c, x));
    expect(b! / a!).toBeCloseTo(1, 4);
    expect(d! / a!).toBeCloseTo(1, 4);
    // 48 by 6 with round rails
    expect(a!).toBeLessThan(48 * 6);
    expect(a!).toBeGreaterThan(0.8 * 48 * 6);
    // against the straight lines through points of the surface, 0.1 µm from it at most
    expect(straight(traceClean(c, 90, 1e-5)) / b!).toBeCloseTo(1, 5);
    // a drawing's points are further apart: its lines cut the corners
    expect(straight(sectionClean(c, 90))).toBeLessThan(b!);
  });

  it.each([
    ...STARTERS.map((s) => [s.name, s.board] as const),
    ['half swallow beside half a round tail', halfSwallow] as const,
  ])('holds the volume of the %s under its line', (_, board) => {
    const c = built(board);
    const line = volumeAlong(c);
    // the line is drawn through 49 places: straight lines between them
    expect(under(line) / measureClean(c).volume).toBeCloseTo(1, 2);
  });
});
