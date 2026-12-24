// SPDX-License-Identifier: GPL-3.0-or-later
import { surfacePoint } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CURVES, CURVES_BUDGET } from '../clean/budget';
import { buildCurves } from './build';
import type { CurvesSurface } from './build';
import { cutOf, fitsIn, fitted, gradeOn, notchOn } from './notch';
import { planOf, planPoint } from './outline';
import { limitOf, roomAt, samplesOf } from './room';
import type { RailAsked } from './section';
import { swallow } from './test-support/boards';
import { edgeAngles, skinOf, widestLine } from './test-support/read';
import type { CurvesBoard, HardEdge, NotchEdge, OutlinePoint } from './types';

const EDGE: NotchEdge = { reach: [1, 2], hardness: 0.41, line: 0, upright: 0.15 };
const L = swallow.length;
/** The swallow with other points from the stringer out to its tips, which are `out` cm from it, and a wider tail. */
const tail = (
  middle: readonly OutlinePoint[],
  [out, corner]: readonly [number, number],
  wide = 14,
): CurvesBoard => ({
  ...swallow,
  outline: {
    ...swallow.outline,
    points: [
      ...middle,
      { at: 0, out, corner },
      { at: 0.08, out: wide },
      ...swallow.outline.points.slice(3),
    ],
  },
});
const TAILS = {
  'a swallow': swallow,
  'a narrow swallow': tail([{ at: 5 / L, out: 0, corner: 0.2 }], [5.5, 0.4]),
  'a fish': tail([{ at: 11 / L, out: 0, corner: 0.6 }], [10.5, 1]),
  'a crescent': tail([{ at: 2.5 / L, out: 0 }], [10, 0.7]),
  'a bat': tail(
    [
      { at: 0, out: 0, corner: 1 },
      { at: 3 / L, out: 6 },
    ],
    [12, 1],
    17,
  ),
};

/** The rail beside a cut, before the cut has a say. */
const RAIL: RailAsked = {
  ...{ band: 3, hardness: 0.6, tuck: 0.8, tuckShape: 0.5, apex: 0.3 },
  ...{ share: CURVES.room.share, hard: { deck: 0.2, bottom: 0.5 } },
};
function cutInto({ outline, length }: CurvesBoard, edge: NotchEdge) {
  const plan = planOf(outline, length);
  const samples = samplesOf(plan);
  const cut = cutOf(plan, samples);
  const room = limitOf(samples, roomAt(samples), gradeOn(cut));
  const { on } = notchOn(edge, cut, fitsIn(cut, samples, room), plan);
  return { plan, cut, room, at: (l: number): RailAsked => on(l / plan.length, RAIL) };
}

describe('what the rail is asked to be on a cut', () => {
  it('knows where the cut is deepest: on the stringer, or where the outline runs straight across', () => {
    const { plan, cut } = cutInto(TAILS['a bat'], EDGE);
    const p = planPoint();
    plan.at(cut.deepest, p);
    expect(Math.abs(p.tx)).toBeLessThan(1e-9);
    expect(p.x).toBeGreaterThan(2.9);
    expect(cut.deepest).toBeLessThan(cut.end);
    const middle = cutInto(swallow, EDGE);
    expect(middle.cut.deepest).toBe(middle.plan.length);
  });

  it('takes the widest slope that has room, of those that go evenly from the tips to the middle', () => {
    const fits = [
      { deep: 0.5, width: 2 },
      { deep: 1, width: 3.5 },
    ];
    expect(fitted([1, 2], fits)).toEqual([1, 2]);
    // it goes through 2 half way
    expect(fitted([1, 10], fits)).toEqual([1, 3]);
    expect(fitted([0.5, 10], fits)).toEqual([0.5, 3.5]);
    expect(fitted([3, 1], fits)).toEqual([2, 1]);
  });

  it.each(Object.entries(TAILS))('is no more than has room, whatever is asked for: %s', (_, b) => {
    const { cut, room, at } = cutInto(b, { ...EDGE, reach: [50, 50] });
    // in the deeper half, and where the rail has no say any more: nearer to the tips it is narrowed as a rail is
    const from = Math.max(0.5 * (cut.tip[1] + cut.deepest), cut.tip[1] + CURVES.notch.goes);
    const to = 0.5 * (cut.deepest + cut.end);
    for (let i = 0; i <= 300; i++) {
      const l = from + ((to - from) * i) / 300;
      // between two samples of the outline the room bends a little
      expect(at(l).band).toBeLessThanOrEqual(at(l).share * room(l) + 1e-3);
    }
  });

  it('is the rail as far as the tip, and the cut’s own edge from 4 cm behind it', () => {
    const { plan, cut, at } = cutInto(TAILS['a fish'], EDGE);
    expect(at(0)).toEqual(RAIL);
    expect(at(cut.tip[0])).toEqual(RAIL);
    // round the tip only its hard lines come in
    expect(at(cut.tip[1])).toEqual({ ...RAIL, hard: { deck: 0, bottom: 1 } });
    expect(at(cut.tip[1] + 4)).toMatchObject({
      ...{ hardness: 0.41, tuck: 0.05, tuckShape: 0.65, apex: 0.15 },
      hard: { deck: 0, bottom: 1 },
    });
    expect(at(plan.length).band).toBeCloseTo(2, 12);
  });

  it.each(['a fish', 'a bat'] as const)(
    'goes over with no step, kink or jump in the bend: %s',
    (name) => {
      const { plan, cut, at } = cutInto(TAILS[name], EDGE);
      const numbers = (l: number): number[] => {
        // past the stringer it is the other side's
        const { hard, ...rest } = at(Math.min(l, 2 * plan.length - l));
        return [...Object.values(rest), hard.deck, hard.bottom] as number[];
      };
      const h = 1e-3;
      const bend = (l: number): number[] => {
        const [a, b, c] = [l - h, l, l + h].map(numbers);
        return b!.map((v, i) => (a![i]! - 2 * v + c![i]!) / h ** 2);
      };
      for (const l of [...cut.tip, cut.tip[1] + CURVES.notch.goes, cut.deepest, cut.end]) {
        const [before, there, after] = [l - h, l, l + h].map(bend);
        // a kink of a thousandth would be 1 here
        there!.forEach((v, i) => {
          expect(Math.abs(before![i]! - v)).toBeLessThan(0.3);
          expect(Math.abs(after![i]! - v)).toBeLessThan(0.3);
        });
      }
    },
  );
});

function built(board: CurvesBoard): CurvesSurface {
  const r = buildCurves(board);
  if (!r.ok) throw new Error(r.message);
  return r.value;
}
const SLOPES: Record<string, NotchEdge> = {
  'rolled, 10 mm at the tips and 20 in the middle': EDGE,
  'rolled, 3 mm': { ...EDGE, reach: [0.3, 0.3] },
  'a bevel, as wide as has room': { ...EDGE, reach: [1, 10], line: 1 },
  'nearly flat, half a bevel over a low edge': {
    reach: [2, 4],
    hardness: 0.25,
    line: 0.5,
    upright: 0.05,
  },
  'full, over a high edge': { reach: [1, 4], hardness: 0.6, line: 0, upright: 0.4 },
};
const cm = (...at: readonly number[]): HardEdge['places'] => at.map((x) => x / L) as never;
const EDGES: HardEdge[] = [
  { seam: 'bottom', hard: 1, places: cm(0, 0, 30, 45) },
  // it comes in beside the cut, and goes over to the cut's own line
  { seam: 'deck', hard: 0.6, places: cm(1, 3, 20, 40) },
];
const BOARDS = [
  ...Object.entries(TAILS).flatMap(([name, board]) =>
    Object.entries(SLOPES).map(([slope, notch]) => [name, slope, { ...board, notch }] as const),
  ),
  ['a swallow with hard edges on its rails', 'rolled', { ...swallow, notch: EDGE, edges: EDGES }],
  ['the same', 'a bevel', { ...swallow, notch: { ...EDGE, line: 1 }, edges: EDGES }],
] as const;

describe('a board whose cut has an edge of its own', () => {
  it.each(BOARDS)('%s: %s', (_, __, board) => {
    const c = built(board);
    const { miss, seam, cornerFlips } = c.report;
    expect(miss!.ring).toBeLessThanOrEqual(CURVES_BUDGET.ring);
    expect(Math.max(miss!.deck, miss!.bottom)).toBeLessThanOrEqual(CURVES_BUDGET.panel);
    expect(miss!.edges.degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
    expect(seam.degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
    expect(cornerFlips).toBe(0);
    expect(skinOf(c)).toEqual({ open: 0, euler: 2 });
    // along the outline: a cubic whose knots are all single has continuous curvature
    const inside = Array.from(c.parts.ring.band.u.knots).slice(4, -4);
    expect(new Set(inside).size).toBe(inside.length);
    // and square to it, over the upright edge: it bends within a millimetre there, and evenly to a twentieth
    expect(widestLine(c.parts.ring.band).jump).toBeLessThan(0.05);
    // its lines are as sharp as they are asked to be, all the way round the tip and into the middle
    const [deck, bottom] = (['deck', 'bottom'] as const).map((q) => edgeAngles(c, c.shape, q));
    // the ring may lie as far off as its limit, and under the board that is over half a millimetre
    const slack = Math.atan(CURVES_BUDGET.ring / CURVES.notch.tuck) * (180 / Math.PI);
    expect(bottom!.off).toBeLessThan(slack);
    expect(deck!.off).toBeLessThan(0.2);
    // the bottom's is a crisp corner
    expect(bottom!.angles.at(-1)!.angle).toBeGreaterThan(45);
    if (board.notch.line === 0) expect(deck!.angles.at(-1)!.angle).toBeLessThan(1e-9);
    else expect(deck!.angles.at(-1)!.angle).toBeGreaterThan(5);
  });

  it('runs down over the width that is stored, where there is room', () => {
    const c = built({ ...TAILS['a fish'], notch: { ...EDGE, reach: [1, 1] } });
    const { plan } = c.shape;
    const { cut } = cutInto(TAILS['a fish'], EDGE);
    for (let i = 0; i <= 100; i++) {
      const s = (cut.tip[1] + 4 + ((plan.length - cut.tip[1] - 4) * i) / 100) / plan.length;
      const [top, out] = [1, 2].map((v) => surfacePoint(c.parts.ring.band, s, v));
      expect(Math.abs(Math.hypot(top!.x - out!.x, top!.y - out!.y) - 1)).toBeLessThan(0.03);
    }
  });
});
