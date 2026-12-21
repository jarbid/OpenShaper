import { describe, expect, it } from 'vitest';
import { fitImage, outlineLoop, planMap, smoothPolyline, stripeLine } from './graphics-geometry';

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

describe('planMap.fromPx', () => {
  it('is the exact inverse of toPx on both faces', () => {
    const rect = { minX: -3, maxX: 197, minY: -25, maxY: 26 };
    for (const side of ['deck', 'bottom'] as const) {
      const m = planMap(rect, 2000, side);
      for (const [x, y] of [
        [-3, -25],
        [100, 0],
        [197, 26],
        [12.5, 7.25],
      ] as const) {
        const q = m.toPx(x, y);
        const b = m.fromPx(q.x, q.y);
        expect(b.x).toBeCloseTo(x, 9);
        expect(b.y).toBeCloseTo(y, 9);
      }
    }
  });
});

describe('outlineLoop', () => {
  it('goes along the +y rail to the nose and back along the -y rail', () => {
    const right = [0, 50, 100].map((x) => ({ x, y: 20 }));
    const left = [100, 0, 50].map((x) => ({ x, y: -20 }));
    const loop = outlineLoop([left, right]);
    expect(loop.map((p) => p.x)).toEqual([0, 50, 100, 100, 50, 0]);
    expect(loop.map((p) => Math.sign(p.y))).toEqual([1, 1, 1, -1, -1, -1]);
  });
  it('returns nothing when a rail is missing', () => {
    expect(
      outlineLoop([
        [
          { x: 0, y: 1 },
          { x: 1, y: 1 },
        ],
      ]),
    ).toEqual([]);
  });
});

describe('smoothPolyline', () => {
  it('passes through every control point and is straight for two points', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 5 },
      { x: 20, y: -5 },
      { x: 30, y: 0 },
    ];
    const out = smoothPolyline(pts, 8);
    for (const [i, p] of pts.entries()) {
      const q = out[i * 8]!;
      expect(q.x).toBeCloseTo(p.x, 9);
      expect(q.y).toBeCloseTo(p.y, 9);
    }
    expect(smoothPolyline(pts.slice(0, 2))).toEqual(pts.slice(0, 2));
  });
  it('reproduces a straight line exactly (no overshoot on collinear points)', () => {
    const line = [0, 7, 19, 40].map((x) => ({ x, y: 2 * x + 1 }));
    for (const p of smoothPolyline(line, 10)) {
      expect(p.y).toBeCloseTo(2 * p.x + 1, 6);
    }
  });
});

describe('fitImage', () => {
  const rect = { minX: 0, maxX: 200, minY: -25, maxY: 25 };
  it('cover fills the rect and contain stays inside it', () => {
    // A square image on a 200 x 50 rect: cover is as wide as the rect, contain as tall.
    const cover = fitImage(rect, 1, 'cover');
    expect(cover.size).toBe(200);
    expect(cover.aspect * cover.size).toBe(200);
    const contain = fitImage(rect, 1, 'contain');
    expect(contain.size).toBe(50);
    expect(contain).toMatchObject({ x: 100, y: 0 });
  });
  it('a wide image on a wide rect: both modes agree when the aspects match', () => {
    const a = fitImage(rect, 0.25, 'cover');
    const b = fitImage(rect, 0.25, 'contain');
    expect(a.size).toBeCloseTo(b.size, 9);
    expect(a.size).toBeCloseTo(200, 9);
  });
});
