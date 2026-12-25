// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { handlesAt, placeOnLine, seen, xNearest, type SurfaceHandle } from './handles';

const line = Float32Array.from([0, 0, 0, 10, 0, 0, 30, 0, 0]);
/** Seen from above: x to the right, 2 px a cm. */
const project = (x: number, y: number): [number, number] => [2 * x, -2 * y];
const handle = (id: string, x: number, up = 1): SurfaceHandle => ({
  id,
  x,
  color: 'red',
  line,
  faces: [[0, 0, up]],
});
const ABOVE = [0, 0, 1] as const;

describe('handles on the board', () => {
  it('goes along its line to where the pointer is nearest, and no further than its ends', () => {
    const screen = [0, 0, 20, 0, 60, 0];
    expect(xNearest(line, screen, [34, 9])).toBeCloseTo(17, 6);
    expect(xNearest(line, screen, [90, -4])).toBeCloseTo(30, 6);
    expect(placeOnLine(line, 20)).toEqual([20, 0, 0]);
    expect(placeOnLine(line, -5)).toEqual([0, 0, 0]);
  });

  it('takes none on the far side of the board', () => {
    expect(seen([0, 0, -1], ABOVE)).toBe(false);
    expect(handlesAt([handle('a', 10, -1)], project, ABOVE, [20, 0], 12)).toEqual([]);
    // nor from behind, where the whole length is one place
    expect(handlesAt([handle('a', 10)], project, [-1, 0, 0], [20, 0], 12)).toEqual([]);
  });

  it('takes the nearest dot within reach, and both of two that lie on one another', () => {
    const three = [handle('full', 10), handle('fade', 10.5), handle('end', 14)];
    const ids = (u: number) => handlesAt(three, project, ABOVE, [u, 0], 12).map((h) => h.id);
    expect(ids(20.4)).toEqual(['full', 'fade']);
    expect(ids(27)).toEqual(['end']);
    expect(ids(60)).toEqual([]);
  });
});
