// SPDX-License-Identifier: GPL-3.0-or-later
import type { CurvesBoard } from '@openshaper/board2/core';
import { expect, it } from 'vitest';
import { STARTERS } from '../curves/engine';
import { widened } from '../curves/timed-drag';
import { buffersOf, createDraw } from './nurbs-curves';

const { board } = STARTERS[0]!;
/** What a worker gets: the page's board, copied. */
const copy = (b: CurvesBoard): CurvesBoard => structuredClone(b);

it('cuts a board that is on screen already without building it again', () => {
  const draw = createDraw();
  expect(draw({ board: copy(board), done: true }).cut).toBeNull();
  const again = draw({ board: copy(board), done: true, cut: 0.3 });
  expect([again.mesh, again.refused, again.volume, again.solveMs]).toEqual([null, null, null, 0]);
  const fresh = createDraw()({ board, done: true, cut: 0.3 });
  expect(fresh.mesh).not.toBeNull();
  expect(again.cut).toEqual(fresh.cut);
  // and as many times as it is slid
  expect(draw({ board: copy(board), done: true, cut: 0.31 }).cut!.at).toBe(0.31);
});

it('draws a board in full that was last seen in a drag, or is another', () => {
  const draw = createDraw();
  draw({ board, done: true, cut: 0.5 });
  const wider = widened(board, 1);
  const step = draw({ board: wider, done: false, cut: 0.5 });
  const done = draw({ board: wider, done: true, cut: 0.5 });
  expect(step.volume).toBeNull();
  expect(done.volume).toBeGreaterThan(0);
  expect(done.mesh!.indices.length).toBeGreaterThan(step.mesh!.indices.length);
  expect(draw({ board, done: true }).mesh).not.toBeNull();
});

it('draws a board in full that comes back after a step of a drag: undone, or refused when it was let go of', () => {
  const draw = createDraw();
  const whole = draw({ board, done: true, cut: 0.5 }).mesh!.indices.length;
  expect(draw({ board: widened(board, 1), done: false, cut: 0.5 }).mesh).not.toBeNull();
  // let go of, it is one that cannot be
  expect(draw({ board: { ...board, length: -1 }, done: true, cut: 0.5 }).refused).not.toBeNull();
  expect(draw({ board: copy(board), done: true, cut: 0.5 }).mesh!.indices.length).toBe(whole);
});

it('cuts the board under the hand, not the one before', () => {
  const draw = createDraw();
  const wide = (b: CurvesBoard, done: boolean): number =>
    Math.max(...draw({ board: b, done, cut: 0.5 }).cut!.line.filter((_, i) => i % 2 === 0));
  const was = wide(board, true);
  expect(wide(widened(board, 1), false)).toBeCloseTo(was + 1, 1);
  // a board that cannot be has no cut, and the next one that can has its own
  const none = draw({ board: { ...board, length: -1 }, done: false, cut: 0.5 });
  expect([none.cut, none.mesh]).toEqual([null, null]);
  expect(none.refused).not.toBeNull();
  expect(wide(board, true)).toBe(was);
});

/** The board with the outline by its side fins pulled in to `out` cm: narrower than the fins stand. */
const waisted = (out: number): CurvesBoard => {
  const points = board.outline.points.map((p) =>
    Math.abs(p.at - 0.19) < 0.01 ? { ...p, out } : p,
  );
  expect(points).not.toEqual(board.outline.points);
  return { ...board, outline: { ...board.outline, points } };
};

it('answers every step of a pull that ends in a board that cannot be', () => {
  const draw = createDraw();
  draw({ board, done: true });
  // the boxes of the fins are beside the board here, where it has no deck to measure their foam to
  const narrow = draw({ board: waisted(2.5), done: false });
  expect(narrow.refused).toBeNull();
  expect(narrow.fins!.warnings.map((w) => w.text)).toContain(
    'The side fins: their bases hang over the rail.',
  );
  expect(draw({ board: waisted(1), done: false }).refused).toMatch(/crosses the stringer/);
  expect(draw({ board, done: false }).refused).toBeNull();
});

it('answers a step that goes wrong after the board is built, and draws the next afresh', () => {
  const draw = createDraw();
  const whole = draw({ board, done: true }).mesh!.indices.length;
  const broken = { ...board, fins: { ...board.fins!, system: 'none such' as 'futures' } };
  const step = draw({ board: broken, done: true, cut: 0.5 });
  expect([step.mesh, step.cut, step.fins]).toEqual([null, null, null]);
  expect(step.refused).not.toBeNull();
  expect(draw({ board: copy(board), done: true }).mesh!.indices.length).toBe(whole);
});

it('hands every buffer over once, the cut’s too', () => {
  const draw = createDraw();
  const whole = draw({ board, done: true, cut: 0.5 });
  const buffers = buffersOf(whole);
  expect(new Set(buffers).size).toBe(buffers.length);
  expect(buffers).toContain(whole.cut!.line.buffer);
  const cutOnly = draw({ board, done: true, cut: 0.6 });
  expect(buffersOf(cutOnly)).toEqual([cutOnly.cut!.line.buffer]);
  expect(buffersOf(draw({ board, done: true }))).toEqual([]);
});

it('says where the volume is when asked, of a board let go of, also without building it again', () => {
  const draw = createDraw();
  const plain = draw({ board, done: true });
  expect(plain.along).toBeNull();
  const asked = draw({ board: copy(board), done: true, along: true });
  expect(asked.mesh).toBeNull();
  expect(asked.along!.centreAt).toBe(plain.measured!.centreAt);
  expect(asked.along!.line.length).toBeGreaterThan(20);
  expect(draw({ board: widened(board, 1), done: false, along: true }).along).toBeNull();
});

it('works out the heights only for the look that draws by them, also of a board already drawn', () => {
  const draw = createDraw();
  expect(draw({ board, done: true }).mesh!.heights).toBeUndefined();
  const { mesh } = draw({ board, done: true, heights: true });
  expect(mesh!.heights).toHaveLength(mesh!.positions.length / 3);
});
