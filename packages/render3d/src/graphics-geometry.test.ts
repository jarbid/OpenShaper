import { describe, expect, it } from 'vitest';
import { planMap, stripeLine } from './graphics-geometry';

describe('planMap', () => {
  it('maps the rect to the texture with equal px/cm and the right aspect', () => {
    const m = planMap({ minX: 0, maxX: 200, minY: -25, maxY: 25 }, 2000);
    expect(m.pxPerCm).toBe(10);
    expect(m.width).toBe(2000);
    expect(m.height).toBe(500);
    // Deck: +y is up on screen, so the +y rail is at the top of the texture.
    expect(m.toPx(0, 25)).toEqual({ x: 0, y: 0 });
    expect(m.toPx(200, -25)).toEqual({ x: 2000, y: 500 });
    expect(m.toPx(100, 0)).toEqual({ x: 1000, y: 250 });
    // Bottom (viewed from below, nose right): −y is up.
    const b = planMap({ minX: 0, maxX: 200, minY: -25, maxY: 25 }, 2000, 'bottom');
    expect(b.toPx(0, -25)).toEqual({ x: 0, y: 0 });
    expect(b.toPx(200, 25)).toEqual({ x: 2000, y: 500 });
  });
});

describe('stripeLine', () => {
  it('moves each rail inward by exactly the inset and never past the stringer', () => {
    const right = [
      { x: 0, y: 1 },
      { x: 10, y: 20 },
      { x: 20, y: 25 },
    ];
    const s = stripeLine(right, 3);
    // y = 1 would cross the centreline: dropped.
    expect(s.map((p) => p.x)).toEqual([10, 20]);
    expect(s.map((p) => p.y)).toEqual([17, 22]);
    const left = right.map((p) => ({ x: p.x, y: -p.y }));
    expect(stripeLine(left, 3).map((p) => p.y)).toEqual([-17, -22]);
  });
  it('a zero inset follows the apex itself', () => {
    expect(stripeLine([{ x: 1, y: 5 }], 0)).toEqual([{ x: 1, y: 5 }]);
  });
});
