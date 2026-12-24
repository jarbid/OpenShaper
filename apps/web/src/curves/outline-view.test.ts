// SPDX-License-Identifier: GPL-3.0-or-later
import { fitToBounds, worldToScreen, zoomAt } from '@openshaper/render2d/viewport';
import { describe, expect, it } from 'vitest';
import { outlineOf, STARTERS } from './engine';
import { outlineBounds, outlinePointAt, outlineSpotAt, outlineTeeth } from './outline-view';

const { board } = STARTERS[0]!;
const vp = fitToBounds(outlineBounds(board), 900, 300, 36);
const { points } = board.outline;
const screen = (i: number, v = vp) =>
  worldToScreen(v, { x: points[i]!.at * board.length, y: points[i]!.out });

describe('the outline from above', () => {
  it('takes the point under the pointer, and nothing out of its reach or on the other side', () => {
    const p = screen(3);
    expect(outlinePointAt(board, vp, p, 12)).toEqual({ curve: 'outline', i: 3 });
    expect(outlinePointAt(board, vp, { x: p.x, y: p.y - 13 }, 12)).toBeNull();
    const other = worldToScreen(vp, { x: points[3]!.at * board.length, y: -points[3]!.out });
    expect(outlinePointAt(board, vp, other, 12)).toBeNull();
  });

  it('tells the two points of a narrow nose apart zoomed in', () => {
    const last = points.length - 1;
    for (const i of [last, last - 1]) {
      const near = zoomAt(vp, screen(i), 8);
      expect(outlinePointAt(board, near, screen(i, near), 12)).toEqual({ curve: 'outline', i });
    }
  });

  it('finds the place on the line under the pointer, between its two points, and none beside it', () => {
    const at = 0.4;
    const y = outlineOf(board).outAt(at);
    const on = worldToScreen(vp, { x: at * board.length, y });
    const spot = outlineSpotAt(board, vp, on, 12)!;
    expect(points[spot.after]!.at).toBeLessThan(at);
    expect(points[spot.after + 1]!.at).toBeGreaterThan(at);
    expect(spot.at).toBeCloseTo(at, 4);
    expect(spot.out).toBeCloseTo(y, 4);
    expect(outlineSpotAt(board, vp, { x: on.x, y: on.y - 30 }, 12)).toBeNull();
  });

  it('draws the comb of the rail on the outside of its bend, as long wherever the board is seen from', () => {
    const pieces = outlineTeeth(board, vp);
    expect(pieces).toHaveLength(1);
    // the middle of the board: its side is up on the screen, and so are the teeth
    const tooth = pieces[0]![Math.floor(pieces[0]!.length / 2)]!;
    expect(tooth[1].y).toBeLessThan(tooth[0].y);
    const long = (v: typeof vp) =>
      Math.max(
        ...outlineTeeth(board, v)
          .flat()
          .map(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) / v.scale),
      );
    const near = zoomAt(vp, { x: 450, y: 150 }, 2);
    expect(long(near) / long(vp)).toBeCloseTo(1, 1);
  });
});
