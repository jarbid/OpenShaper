// SPDX-License-Identifier: GPL-3.0-or-later
import { basisFunction, clampedBasis, createScratch, surfaceEvalInto } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CURVES_BUDGET } from '../clean/budget';
import { measureClean } from '../clean/measure';
import { cutClean } from '../clean/section';
import { buildCurves, draftCurves } from './build';
import type { CurvesDraft, CurvesSurface } from './build';
import { alongBoard, readerOf } from './curve';
import { contoursOf, liftOf } from './heights';
import { lineWidthAt, railAt } from './reading';
import { plank, roundTail, shortboard, swallow, winger } from './test-support/boards';
import type { Contour, CurvePoints, CurvesBoard, Places } from './types';

const all = (value: number): CurvePoints => [
  [0, value],
  [1, value],
];
const ALONG: Places = [0, 0, 1, 1];
const concave = (depth: number, places = ALONG, out = 0.9): Contour => ({
  ...{ kind: 'concave', out, places },
  depth: all(depth),
});
const double = (depth: number, places = ALONG, from = 0.05, to = 0.75): Contour => ({
  ...{ kind: 'double', from, to, places },
  depth: all(depth),
});
const vee = (depth: number, places = ALONG, keel = 0.3): Contour => ({
  ...{ kind: 'vee', keel, places },
  depth: all(depth),
});

function built(board: CurvesBoard): CurvesSurface {
  const r = buildCurves(board);
  if (!r.ok) throw new Error(r.message);
  return r.value;
}

/** What contours add at x and at the share g, read alone. */
const added = (contours: readonly Contour[], length: number) => {
  const at = contoursOf(contours, length);
  return (x: number, g: number): readonly [value: number, along: number, across: number] => {
    const out = new Float64Array(3);
    at(x, g, out);
    return [out[0]!, out[1]!, out[2]!];
  };
};

describe('a contour by itself', () => {
  // one cubic B-spline over four even spans, whose middle is 2/3 high: the hollow's shape, worked out another way
  const spline = clampedBasis(3, [-1, -1, -1, -1, -0.5, 0, 0.5, 1, 1, 1, 1]);
  const bell = (t: number): number =>
    Math.abs(t) >= 1 ? 0 : 1.5 * basisFunction(spline, 3, 0.999999999999 * t);

  it('is a hollow with the shape of one cubic B-spline', () => {
    const [one, two] = [added([concave(0.4)], 100), added([double(0.3)], 100)];
    for (let g = 0; g <= 1.2; g += 0.01) {
      expect(Math.abs(one(50, g)[0] - 0.4 * bell(g / 0.9))).toBeLessThan(1e-11);
      expect(Math.abs(two(50, g)[0] - 0.3 * bell((g - 0.4) / 0.35))).toBeLessThan(1e-11);
    }
  });

  it('is a vee that rises straight from the edge of its keel, to its whole depth at the line width', () => {
    const [keel, depth] = [0.3, 0.5];
    const at = added([vee(depth)], 100);
    const slope = depth / (1 - keel / 3);
    expect(at(50, 0)).toEqual([0, 0, 0]);
    expect(at(50, 1)[0]).toBeCloseTo(depth, 14);
    for (let g = keel; g <= 1.2; g += 0.05)
      expect(Math.abs(at(50, g)[0] - (depth - slope * (1 - g)))).toBeLessThan(1e-14);
    // its bend is greatest on the stringer and falls evenly to nothing at the keel's edge
    const h = 1e-5;
    for (let g = 2 * h; g < keel - h; g += 0.02) {
      const bend = (at(50, g + h)[2] - at(50, g - h)[2]) / (2 * h);
      expect(Math.abs(bend - ((2 * slope) / keel) * (1 - g / keel))).toBeLessThan(1e-8);
    }
  });

  it('has slopes and a bend without a step anywhere, along the board and across it', () => {
    const [L, h] = [180, 1e-6];
    const deep: CurvePoints = [
      [0, 0.2],
      [0.4, 0.5],
      [1, 0.1],
    ];
    const places: Places = [0.1, 0.25, 0.5, 0.7];
    for (const c of [concave(1, places), double(1, places), vee(1, places)]) {
      const at = added([{ ...c, depth: deep }], L);
      const across = [0.025, 0.05, 0.225, 0.3, 0.4, 0.45, 0.575, 0.75, 0.9];
      for (const x of [18, 30, 45, 72, 90, 110, 126])
        for (const g of across) {
          const [value, along, over] = at(x, g);
          const [x1, x0, g1, g0] = [at(x + h, g), at(x - h, g), at(x, g + h), at(x, g - h)];
          expect(Math.abs((x1[0] - x0[0]) / (2 * h) - along)).toBeLessThan(1e-9);
          expect(Math.abs((g1[0] - g0[0]) / (2 * h) - over)).toBeLessThan(1e-8);
          // from either side the bend comes to the same, but for what it changes by over h
          expect(Math.abs(x1[1] - 2 * along + x0[1]) / h).toBeLessThan(1e-5);
          expect(Math.abs(g1[2] - 2 * over + g0[2]) / h).toBeLessThan(1e-3);
          expect(value).toBeGreaterThanOrEqual(0);
        }
    }
  });

  it('is all there between its middle two places, and gone past the outer two', () => {
    const at = added([concave(0.4, [0.1, 0.2, 0.6, 0.8])], 100);
    const tail = added([concave(0.4, [0, 0, 0.6, 0.8])], 100);
    for (const x of [-0.5, 0, 5, 10, 80, 90, 100]) expect(at(x, 0)).toEqual([0, 0, 0]);
    for (const x of [20, 35, 60]) expect(at(x, 0)[0]).toBeCloseTo(0.4, 14);
    // half way in and half way out it is half as deep
    for (const x of [15, 70]) expect(at(x, 0)[0]).toBeCloseTo(0.2, 14);
    // off the tail it is as deep as anywhere, and past it too: an outline may bulge a hair
    for (const x of [-0.5, 0, 5]) expect(tail(x, 0)[0]).toBeCloseTo(0.4, 14);
  });

  it('is on its own side only where it says so', () => {
    const own = added([{ ...double(0.3), side: 'right' } as Contour], 100);
    const both = added([double(0.3)], 100);
    for (const g of [0.1, 0.4, 0.6]) {
      expect(own(50, -g)).toEqual(both(50, g));
      expect(own(50, g)).toEqual([0, 0, 0]);
    }
  });

  it('adds to the others where they lie over each other', () => {
    const parts = [concave(0.4), double(0.3), vee(0.5)];
    const each = parts.map((c) => added([c], 100));
    const sum = added(parts, 100);
    for (const g of [0, 0.2, 0.5, 0.95])
      for (const k of [0, 2] as const)
        expect(sum(40, g)[k]).toBeCloseTo(
          each.reduce((t, one) => t + one(40, g)[k], 0),
          14,
        );
  });
});

describe('the lift of the bottom on the stringer', () => {
  it('is that of the hollows that are deep there', () => {
    const contours = [concave(0.4, [0.1, 0.2, 0.6, 0.8]), double(0.3), vee(0.5)];
    const lift = liftOf({ length: 100, contours });
    for (const [at, cm] of [
      [0, 0],
      [0.15, 0.2],
      [0.4, 0.4],
      [0.7, 0.2],
      [0.9, 0],
    ] as const)
      expect(lift(at)).toBeCloseTo(cm, 14);
    expect(liftOf({ length: 100 })(0.5)).toBe(0);
  });

  it('is where the surface is', () => {
    const c = built({ ...shortboard, contours: [concave(0.4, [0.1, 0.2, 0.55, 0.8]), vee(0.5)] });
    const { length, rocker } = c.board;
    const [lift, foot] = [liftOf(c.board), readerOf(alongBoard(rocker, length))];
    const z = new Float64Array(3);
    for (const at of [0.05, 0.15, 0.4, 0.7, 0.9]) {
      foot(at * length, z);
      const middle = cutClean(c, at * length).line[1]!;
      expect(Math.abs(middle - z[0]! - lift(at))).toBeLessThan(CURVES_BUDGET.panel);
    }
  });
});

const off: readonly Contour[] = [
  concave(0.4, [0, 0, 0.55, 0.8]),
  double(0.3, [0, 0, 0.25, 0.45]),
  vee(0.5, [0, 0, 0.2, 0.4]),
];
const faded: readonly Contour[] = [
  concave(0.4, [0.1, 0.3, 0.55, 0.8]),
  double(0.3, [0.03, 0.15, 0.25, 0.45]),
  vee(0.5, [0.03, 0.12, 0.2, 0.4]),
];
const hard: CurvesBoard['edges'] = [{ seam: 'bottom', hard: 1, places: [0, 0, 0.2, 0.28] }];
const BOARDS: readonly (readonly [string, CurvesSurface])[] = (
  [
    ['a squash', shortboard],
    ['a swallow', swallow],
    ['a round tail', roundTail],
    ['a winger with a hard tail', { ...winger, edges: hard }],
  ] as const
).flatMap(([name, board]) => [
  [`${name}, all three off the tail`, built({ ...board, contours: off })] as const,
  [`${name}, all three faded`, built({ ...board, contours: faded })] as const,
]);

describe('a board with contours', () => {
  it.each(BOARDS)('keeps inside every limit: %s', (_, { report }) => {
    expect(report.miss!.ring).toBeLessThanOrEqual(CURVES_BUDGET.ring);
    expect(report.miss!.deck).toBeLessThanOrEqual(CURVES_BUDGET.panel);
    expect(report.miss!.bottom).toBeLessThanOrEqual(CURVES_BUDGET.panel);
    expect(report.seam.degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
    expect(report.cornerFlips).toBe(0);
  });

  it.each(BOARDS)('has them in its bottom as they are stored, where nothing looked: %s', (_, c) => {
    const { surface } = c.parts.bottom;
    const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
    const d = new Float64Array(9);
    const h = new Float64Array(3);
    let worst = 0;
    // steps that go with no knot
    for (let i = 0; i <= 331; i++)
      for (let j = 0; j <= 47; j++) {
        surfaceEvalInto(surface, i / 331, j / 94, 1, d, 0, sc);
        const nx = d[4]! * d[8]! - d[5]! * d[7]!;
        const ny = d[5]! * d[6]! - d[3]! * d[8]!;
        const nz = d[3]! * d[7]! - d[4]! * d[6]!;
        c.shape.heights.bottom(d[0]!, d[1]!, h);
        worst = Math.max(worst, Math.abs(((d[2]! - h[0]!) * nz) / Math.hypot(nx, ny, nz)));
      }
    expect(worst).toBeLessThan(1.5 * CURVES_BUDGET.panel);
  });

  it('is the board without them where they have no depth, to the last bit', () => {
    const numbers = (c: CurvesDraft): number[] =>
      [c.parts.ring.band, c.parts.deck.surface, c.parts.bottom.surface].flatMap((s) => [...s.cw]);
    const plain = numbers(built(shortboard));
    expect(numbers(built({ ...shortboard, contours: [] }))).toEqual(plain);
    expect(numbers(built({ ...shortboard, contours: [concave(0), vee(0)] }))).toEqual(plain);
  });

  it('loses as much foam as the closed form of its hollow has', () => {
    // well inside a plank, where the line width does not change
    const board = plank();
    const [depth, out] = [0.5, 0.9];
    const places: Places = [0.25, 0.4, 0.6, 0.75];
    const cut = built({ ...board, contours: [concave(depth, places, out)] });
    const lost = measureClean(built(board)).volume - measureClean(cut).volume;
    // half of each fade, and three quarters of the hollow's width
    const run = board.length * (0.2 + 0.15);
    const wide = out * lineWidthAt(cut, board.length / 2);
    const area = 2 * wide * 0.5 * board.length;
    expect(Math.abs(lost - 0.75 * wide * depth * run)).toBeLessThan(
      0.25 * CURVES_BUDGET.panel * area,
    );
  });

  it('has its rail’s lower edge as much higher as the vee is there, and its deck where it was', () => {
    const board = plank();
    const [plain, cut] = [built(board), built({ ...board, contours: [vee(0.5)] })];
    const [was, now] = [railAt(plain, 0.5), railAt(cut, 0.5)];
    // the side is 24 out, and the line width there hardly more
    const rise = added([vee(0.5)], board.length)(90, 24 / lineWidthAt(cut, 90))[0];
    expect(now.low - was.low).toBeCloseTo(rise, 9);
    expect(now.high).toBe(was.high);
  });

  it('is dragged with its deck left alone', () => {
    const [plain] = [built({ ...shortboard, contours: off })];
    const deeper = off.map((c) => ({ ...c, depth: all(1.5 * c.depth[0]![1]) }));
    const r = draftCurves({ ...shortboard, contours: deeper }, plain);
    if (!r.ok) throw new Error(r.message);
    expect(r.value.parts.deck).toBe(plain.parts.deck);
    expect(r.value.parts.bottom).not.toBe(plain.parts.bottom);
  });
});

describe('the foam left over a contour', () => {
  const thin = (contours: readonly Contour[], thick = 6) =>
    built({ ...plank({ thick }), contours }).report.foam;

  it('is the plank’s thickness less the hollow, in the hollow’s middle', () => {
    const { all: least, inside } = thin([concave(1, [0.2, 0.3, 0.6, 0.7])])!;
    expect(least.left).toBeCloseTo(5, 9);
    expect(least.y).toBeCloseTo(0, 9);
    expect(least.x).toBeGreaterThan(0.29 * 180);
    expect(least.x).toBeLessThan(0.61 * 180);
    expect(inside).toEqual(least);
  });

  it('is read on the right too, where only that side is hollow', () => {
    const { all: least } = thin([
      { ...double(1, [0.2, 0.3, 0.6, 0.7]), side: 'right' } as Contour,
    ])!;
    expect(least.left).toBeGreaterThan(5 - 1e-9);
    expect(least.left).toBeLessThan(5.05);
    expect(least.y).toBeLessThan(-5);
  });

  it('is less by the rail over a vee, and read apart from it short of the rail', () => {
    const c = built({ ...plank(), contours: [vee(1)] });
    const { all: least, inside } = c.report.foam!;
    const share = inside!.y / lineWidthAt(c, inside!.x);
    expect(share).toBeLessThanOrEqual(0.8);
    expect(share).toBeGreaterThan(0.6);
    expect(inside!.left).toBeCloseTo(6 - added([vee(1)], 180)(inside!.x, share)[0], 9);
    expect(least.left).toBeLessThan(inside!.left);
    expect(least.y).toBeGreaterThan(inside!.y);
  });

  it('is not said to be thin at the board’s ends, where it is so without a contour', () => {
    const tapered: CurvesBoard = {
      ...plank(),
      deck: [
        [0, 6],
        [0.8, 6],
        [1, 0.8],
      ],
      contours: [concave(0.1, [0, 0, 1, 1])],
    };
    const { all: least, inside } = built(tapered).report.foam!;
    expect(least.x).toBeGreaterThan(180 - 3);
    expect(least.left).toBeLessThan(1.2);
    expect(inside!.x).toBeLessThanOrEqual(180 - 3);
    expect(inside!.left).toBeGreaterThan(1.2);
  });

  it('is nothing to speak of on a board without contours, or with hardly any', () => {
    expect(thin([])).toBeNull();
    expect(thin([concave(0.04)])).toBeNull();
  });

  it('may be next to nothing, but the deck may not meet the bottom', () => {
    const [near, through] = [2.98, 3.02].map((depth) =>
      buildCurves({ ...plank({ thick: 3 }), contours: [concave(depth, [0.2, 0.4, 0.6, 0.8])] }),
    );
    expect(near!.ok && near!.value.report.foam!.all.left).toBeCloseTo(0.02, 9);
    expect(through).toMatchObject({ ok: false, code: 'heights' });
  });
});

it('a depth that changes along the board is its curve', () => {
  const depth: CurvePoints = [
    [0, 0.2],
    [0.5, 0.6],
    [1, 0.1],
  ];
  const read = readerOf(alongBoard(depth, 188));
  const d = new Float64Array(3);
  const at = added([{ ...concave(1), depth }], 188);
  for (const x of [0, 17, 94, 150, 188]) {
    read(x, d);
    expect(at(x, 0)).toEqual([d[0], d[1], 0]);
  }
});
