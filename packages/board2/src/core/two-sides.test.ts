// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CURVES_BUDGET, DISPLAY, DRAG_DISPLAY } from '../clean/budget';
import { measureClean } from '../clean/measure';
import { buildCurves, draftCurves } from './build';
import type { CurvesDraft, CurvesSurface } from './build';
import type { CurvesKnots } from './knots';
import { box, plank, shortboard, swallow, winger } from './test-support/boards';
import { skinOf } from './test-support/read';
import type { CurvesBoard, OutlineCurve } from './types';

function built(board: CurvesBoard, held?: CurvesKnots): CurvesSurface {
  const r = buildCurves(board, held);
  if (!r.ok) throw new Error(r.message);
  return r.value;
}
const numbersOf = ({ parts }: CurvesDraft): number[] =>
  [parts.ring.band, parts.right!.band, parts.deck.surface, parts.bottom.surface].flatMap((s) => [
    ...s.u.knots,
    ...s.v.knots,
    ...s.cw,
  ]);

// the arc in the middle has less to turn where only one side is cut, and so wants a larger radius
const middle = { at: 4 / 188, out: 0, corner: 0.5 };
const cut: CurvesBoard = {
  ...swallow,
  outline: { ...swallow.outline, points: [middle, ...swallow.outline.points.slice(1)] },
};
/** Half a round tail that ends where the swallow's cut is deepest, square to the stringer. */
const round: OutlineCurve = {
  points: [
    middle,
    { at: 0.045, out: 8 },
    { at: 0.11, out: 14.8 },
    ...shortboard.outline.points.slice(3),
  ],
  parts: ['rail'],
};
const depth = [
  [0, 0.3],
  [1, 0.3],
] as const;
const BOARDS = [
  ['half a swallow beside half a round tail', { ...cut, right: { outline: round } }],
  ['a squash with a wing on its right side', { ...shortboard, right: { outline: winger.outline } }],
  [
    'a swallow with an edge of its own beside a round tail, a hard tail on the left and a hollow on the right',
    {
      ...cut,
      right: { outline: round, rail: { ...swallow.rail, band: swallow.rail.tuck } },
      notch: { reach: [1, 2], hardness: 0.41, line: 0, upright: 0.15 },
      edges: [{ seam: 'bottom', hard: 1, places: [0, 0, 0.16, 0.24], side: 'left' }],
      contours: [
        {
          ...{ kind: 'double', from: 0.1, to: 0.7, depth, places: [0, 0, 0.25, 0.45] },
          side: 'right',
        },
      ],
    },
  ],
] as const satisfies readonly (readonly [string, CurvesBoard])[];

describe('a board whose sides differ', () => {
  it.each(BOARDS)('keeps inside every limit and is one closed skin, as %s', (_, board) => {
    const c = built(board);
    const { miss, seam, cornerFlips } = c.report;
    expect(miss!.ring).toBeLessThanOrEqual(CURVES_BUDGET.ring);
    expect(miss!.deck).toBeLessThanOrEqual(CURVES_BUDGET.panel);
    expect(miss!.bottom).toBeLessThanOrEqual(CURVES_BUDGET.panel);
    expect(seam.degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
    expect(cornerFlips).toBe(0);
    for (const detail of [DISPLAY, DRAG_DISPLAY])
      expect(skinOf(c, detail)).toEqual({ open: 0, euler: 2 });
  });

  it('holds half of each of two flat planks', () => {
    const [left, right] = [box(24, 14), box(17, 9)];
    const [both, ...own] = [
      { ...plank({ outline: left }), right: { outline: right } },
      plank({ outline: left }),
      plank({ outline: right }),
    ].map((board) => measureClean(built(board)));
    expect(both!.open).toBeLessThan(1e-9);
    expect(Math.abs(both!.centreX - 90)).toBeLessThan(1e-6);
    for (const k of ['volume', 'planArea', 'surfaceArea'] as const)
      expect(Math.abs((2 * both![k]) / (own[0]![k] + own[1]![k]) - 1)).toBeLessThan(1e-5);
  });

  it('is the board with two equal sides where both are written the same', () => {
    const [one, two] = [built(swallow), built({ ...swallow, right: { outline: swallow.outline } })];
    const { ring, right } = two.parts;
    ring.band.cw.forEach((v, i) => expect(Math.abs(v - right!.band.cw[i]!)).toBeLessThan(1e-11));
    const [m, n] = [measureClean(one), measureClean(two)];
    for (const k of ['volume', 'planArea', 'surfaceArea', 'centreX'] as const)
      expect(Math.abs(n[k] / m[k] - 1)).toBeLessThan(1e-9);
  });

  it('is in a drag what is built without the step before, to the last bit', () => {
    let last: CurvesDraft = built(BOARDS[2][1]);
    const wider = (outline: OutlineCurve): OutlineCurve => ({
      ...outline,
      points: outline.points.map((p, i) => (i === 3 ? { ...p, out: p.out + 0.05 } : p)),
    });
    const edits: readonly ((b: CurvesBoard) => CurvesBoard)[] = [
      (b) => ({ ...b, right: { ...b.right, outline: wider(b.right!.outline!) } }),
      (b) => ({ ...b, outline: wider(b.outline) }),
      (b) => ({ ...b, rocker: b.rocker.map(([at, z], i) => (i ? [at, z] : [at, z + 0.05])) }),
      (b) => ({ ...b, right: { ...b.right, rail: b.rail } }),
      (b) => ({ ...b, edges: b.edges.map((e) => ({ ...e, hard: 0.9 })) }),
    ];
    for (const edit of edits) {
      const board = structuredClone(edit(last.board));
      const step = draftCurves(board, last);
      if (!step.ok) throw new Error(step.message);
      const whole = built(board, last.knots);
      expect(numbersOf(step.value)).toEqual(numbersOf(whole));
      expect(step.value.knots).toEqual(whole.knots);
      last = step.value;
    }
  });

  it('chooses its knots anew when the two sides begin to differ, and when they are the same again', () => {
    const plain = built(cut);
    const uneven = draftCurves(BOARDS[0][1], plain);
    expect(uneven.ok && numbersOf(uneven.value)).toEqual(numbersOf(built(BOARDS[0][1])));
    const again = draftCurves(cut, uneven.ok ? uneven.value : undefined);
    expect(again.ok && again.value.parts).toEqual(plain.parts);
  });

  it('says on which side it cannot be made', () => {
    const tight = (outline: OutlineCurve): OutlineCurve => ({
      ...outline,
      points: outline.points.map((p, i) => (i === 3 ? { ...p, corner: 0.05 } : p)),
    });
    const why = (board: CurvesBoard): string => {
      const r = buildCurves(board);
      return r.ok ? '' : r.message;
    };
    const board = BOARDS[1][1];
    expect(why({ ...board, right: { outline: tight(winger.outline) } })).toMatch(
      /^On the right side, the radius of the corner/,
    );
    expect(why({ ...plank(), right: { outline: box(7, 5) } })).toMatch(
      /^The left side is more than three times as wide as the right .* cm from the tail\. Bring the two nearer/,
    );
  });
});
