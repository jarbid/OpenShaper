import { describe, expect, it } from 'vitest';
import {
  board,
  crossSection,
  knot,
  splineFromKnots,
  valueAt,
  vec2,
  type RefPoint,
} from '@openshaper/kernel';
import { createBoardStore } from './board-store';
import { fitPointsFor } from './edits';

// Handles a third of the way along each span, so y(x) is a polynomial and a quadratic is exact.
const k = (ex: number, ey: number) =>
  knot(vec2(ex, ey), vec2(ex - 50 / 3, ey), vec2(ex + 50 / 3, ey));
const makeBoard = () => {
  const prof = splineFromKnots([
    knot(vec2(0, 5), vec2(0, 5), vec2(10, 5)),
    knot(vec2(10, 8), vec2(10, 6), vec2(10, 8)),
  ]);
  return board(
    splineFromKnots([k(0, 0), k(50, 20), k(100, 0)]),
    splineFromKnots([k(0, 5), k(50, 5), k(100, 5)]),
    splineFromKnots([k(0, 11), k(100, 11)]),
    [0, 50, 100].map((x) => crossSection(x, prof)),
  );
};
const loaded = (points: RefPoint[]) => {
  const store = createBoardStore();
  store.getState().load(makeBoard(), points);
  return store;
};

describe('fit to reference points', () => {
  it('fits the outline to measured half-widths as one undo step, leaving other curves alone', () => {
    // 0.008·x·(100 − x): a quadratic the knot structure can represent exactly.
    const half = (x: number) => 0.008 * x * (100 - x);
    const pts: RefPoint[] = [10, 25, 40, 60, 75, 90].map((x, i) => ({
      id: `r${i + 1}`,
      plane: 'outline',
      x,
      y: half(x),
    }));
    const store = loaded(pts);
    const before = store.getState().board!;
    const past = store.getState().past.length;

    const result = store.getState().fitToRefPoints('outline', 1);
    expect(result?.ok).toBe(true);
    const after = store.getState().board!;
    expect(store.getState().past.length).toBe(past + 1);
    expect(after.bottom).toBe(before.bottom);
    expect(after.deck).toBe(before.deck);
    for (const p of pts) expect(Math.abs(valueAt(after.outline, p.x) - p.y)).toBeLessThan(1e-6);

    store.getState().undo();
    expect(store.getState().board!.outline).toBe(before.outline);
  });

  it('reports no points and changes nothing', () => {
    const store = loaded([]);
    const before = store.getState().board;
    const past = store.getState().past.length;
    expect(store.getState().fitToRefPoints('deck', 1)).toEqual({ ok: false, reason: 'no-points' });
    expect(store.getState().board).toBe(before);
    expect(store.getState().past.length).toBe(past);
  });

  it('strength 0 commits nothing', () => {
    const store = loaded([{ id: 'r1', plane: 'outline', x: 30, y: 1 }]);
    const past = store.getState().past.length;
    store.getState().fitToRefPoints('outline', 0);
    expect(store.getState().past.length).toBe(past);
  });

  it('takes only the points that belong to the target', () => {
    const pts: RefPoint[] = [
      { id: 'a', plane: 'outline', x: 1, y: -2 },
      { id: 'b', plane: 'outline', x: 2, y: 3, side: 'minus' },
      { id: 'c', plane: 'rocker', curve: 'deck', x: 3, y: 4 },
    ];
    expect(fitPointsFor(pts, 'outline')).toEqual([{ x: 1, y: 2 }]);
    expect(fitPointsFor(pts, 'deck')).toEqual([{ x: 3, y: 4 }]);
    expect(fitPointsFor(pts, 'bottom')).toEqual([]);
  });
});
