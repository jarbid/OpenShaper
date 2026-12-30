// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type CurvesBoard } from '@openshaper/board2/core';
import { readOutline } from '@openshaper/board2/core/outline-reader';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import {
  addWing,
  chooseWings,
  createCurvesStore,
  moveOutlinePoint,
  readTail,
  readWingChoice,
  readWings,
  removeWing,
  setLength,
  setTail,
  setWing,
  setWings,
  spoiltTails,
  withoutWings,
} from './index';
import { reader } from './test-support/reader';

const named = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;
const board = named('Shortboard');

const expectSame = (a: CurvesBoard, b: CurvesBoard): void => {
  expect(a.outline.parts).toEqual(b.outline.parts);
  expect(a.outline.points).toHaveLength(b.outline.points.length);
  a.outline.points.forEach((p, i) => {
    const q = b.outline.points[i]!;
    expect(p.at).toBeCloseTo(q.at, 10);
    expect(p.out).toBeCloseTo(q.out, 10);
    expect(p.corner).toBe(q.corner);
  });
};

describe.each(STARTERS.map((s) => [s.name, s.board] as const))('wings on the %s', (_, own) => {
  it.each(['one', 'two'] as const)('%s: builds, reads back and comes off again', (id) => {
    const next = chooseWings(own, id, reader);
    const built = buildCurves(next);
    expect(built.ok, built.ok ? '' : built.message).toBe(true);
    expect(readWingChoice(next, reader)).toEqual({ id, usual: true });
    expectSame(withoutWings(next), own);
    // the rail ahead of them keeps its line, and behind them it is as far in as they are deep
    const [was, now] = [own, next].map((b) => readOutline(b.outline, b.length));
    const wings = readWings(next);
    for (let cm = 5; cm < own.length - 5; cm += 2) {
      if (wings.some((w) => Math.abs(w.at - cm) < 4)) continue;
      const cut = wings.reduce((sum, w) => (w.at > cm ? sum + w.depth : sum), 0);
      // a millimetre or two: the rail is held by points each side; the Mid length's tail has its own points close by
      expect(
        Math.abs(was!.outAt(cm / own.length) - cut - now!.outAt(cm / own.length)),
      ).toBeLessThan(0.7);
    }
  });
});

it('reads the tail of a winged board as the tail it has, and keeps the wings on a new one', () => {
  const winged = chooseWings(board, 'one', reader);
  expect(readTail(winged, reader)).toEqual(readTail(board, reader));
  expect(spoiltTails(winged, reader)).toEqual(spoiltTails(board, reader));
  const swallow = setTail(winged, 'swallow', reader);
  expect(readTail(swallow, reader)).toEqual({ id: 'swallow', usual: true });
  expect(readWingChoice(swallow, reader).id).toBe('one');
  expect(buildCurves(swallow).ok).toBe(true);
  expectSame(withoutWings(swallow), setTail(board, 'swallow', reader));
});

it('changes one wing, and by dragging its corner too', () => {
  const two = chooseWings(board, 'two', reader);
  const [rear, front] = readWings(two);
  const moved = readWings(setWing(two, 1, { at: front!.at + 4, depth: 1.5 }, reader));
  expect(moved[1]!.at).toBeCloseTo(front!.at + 4, 8);
  expect(moved[1]!.depth).toBeCloseTo(1.5, 8);
  expect(moved[0]!).toMatchObject({ depth: expect.closeTo(rear!.depth, 8) });
  const outer = two.outline.points[front!.point + 1]!;
  const dragged = moveOutlinePoint(
    two,
    front!.point + 1,
    [outer.at + 3 / board.length, outer.out + 0.5],
    reader,
  );
  const after = readWings(dragged);
  expect(after[1]!.at).toBeCloseTo(front!.at + 3, 8);
  expect(after[1]!.depth).toBeCloseTo(front!.depth + 0.5, 8);
  // no room: it stays as it is
  expect(setWing(two, 1, { at: rear!.at }, reader)).toBe(two);
  expect(setWings(board, [{ at: 1, depth: 1, radius: 0.3 }], reader)).toBeNull();
});

it('still finds them and takes them off a board that was made longer', () => {
  const longer = setLength(chooseWings(board, 'one', reader), 200, reader);
  expect(readWings(longer)).toHaveLength(1);
  expect(withoutWings(longer).outline.points).toHaveLength(board.outline.points.length);
});

it('is a step of the store that undoes, and a choice over a choice is the last alone', () => {
  const store = createCurvesStore({ name: 'Shortboard', board }, reader);
  store.getState().chooseWings('two');
  store.getState().chooseWings('one');
  expectSame(store.getState().board, chooseWings(board, 'one', reader));
  store.getState().chooseWings('none');
  expectSame(store.getState().board, board);
  store.getState().undo();
  expect(readWings(store.getState().board)).toHaveLength(1);
});

describe('a pair more', () => {
  it('goes on from two, ahead of them, and builds', () => {
    const two = chooseWings(board, 'two', reader);
    const three = addWing(two, reader);
    const wings = readWings(three);
    expect(wings).toHaveLength(3);
    const [a, b, c] = wings;
    expect(c!.at).toBeGreaterThan(b!.at);
    expect(c!.depth).toBeCloseTo(b!.depth, 6);
    // the gap to the wide point shrinks as it did the time before
    const wide = reader.outline(board.outline, board.length).widest[0] * board.length;
    expect((wide - c!.at) / (wide - b!.at)).toBeCloseTo((wide - b!.at) / (wide - a!.at), 6);
    expect(buildCurves(three).ok).toBe(true);
    expectSame(withoutWings(three), board);
    expect(readWingChoice(three, reader).id).toBeNull();
  });

  it('comes off again, the others as they were', () => {
    const two = chooseWings(board, 'two', reader);
    expectSame(removeWing(addWing(two, reader), reader), two);
    expect(removeWing(board, reader)).toBe(board);
  });

  it('is the usual one on a board that has none, and stops where there is no room', () => {
    expect(addWing(board, reader)).toEqual(chooseWings(board, 'one', reader));
    let full = board;
    for (let i = 0; i < 12; i++) full = addWing(full, reader);
    expect(addWing(full, reader)).toBe(full);
    expect(buildCurves(full).ok).toBe(true);
  });
});
