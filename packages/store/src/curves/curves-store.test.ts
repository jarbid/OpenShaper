// SPDX-License-Identifier: GPL-3.0-or-later
import { alongBoard, readerOf } from '@openshaper/board2/core/curve';
import { buildCurves } from '@openshaper/board2/core';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import { APART, createCurvesStore, moveDeckPoint, moveRockerPoint, type ReadCurve } from './index';

const read: ReadCurve = (points, length) => {
  const at = readerOf(alongBoard(points, length));
  const d = new Float64Array(3);
  return (t) => (at(t * length, d), d[0]!);
};
const first = STARTERS[0]!;
const { board } = first;
const PLACES = Array.from({ length: 201 }, (_, i) => i / 200);
const thickness = (b: typeof board): number[] => {
  const [rocker, deck] = [read(b.rocker, b.length), read(b.deck, b.length)];
  return PLACES.map((t) => deck(t) - rocker(t));
};
const apart = (a: readonly number[], b: readonly number[]): number =>
  Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

describe('a rocker point', () => {
  it.each([0, 3, 6])(
    'point %i moved up bends the board and keeps its thickness everywhere',
    (i) => {
      const [at, z] = board.rocker[i]!;
      const next = moveRockerPoint(board, i, [at, z + 2], read);
      expect(next.rocker[i]).toEqual([at, z + 2]);
      expect(apart(thickness(next), thickness(board))).toBeLessThan(1e-9);
      expect(next.outline).toBe(board.outline);
    },
  );

  it('moved along the board takes the deck point over it with it, and keeps the thickness at every point', () => {
    const [at, z] = board.rocker[3]!;
    const next = moveRockerPoint(board, 3, [at + 0.05, z], read);
    expect(next.deck.map((p) => p[0])).toEqual(next.rocker.map((p) => p[0]));
    const [was, now] = [board, next].map((b) => {
      const [rocker, deck] = [read(b.rocker, b.length), read(b.deck, b.length)];
      return next.rocker.map(([t]) => deck(t) - rocker(t));
    });
    expect(apart(was!, now!)).toBeLessThan(1e-9);
    // and between them within a millimetre
    expect(apart(thickness(next), thickness(board))).toBeLessThan(0.1);
  });

  it('stays between its neighbours, and an end stays at the end', () => {
    const { length, rocker } = board;
    const far = moveRockerPoint(board, 2, [0.99, 1], read);
    expect(far.rocker[2]![0]).toBeCloseTo(rocker[3]![0] - APART / length, 12);
    expect(moveRockerPoint(board, 0, [0.3, 5], read).rocker[0]).toEqual([0, 5]);
    expect(moveRockerPoint(board, 6, [0.3, 5], read).rocker[6]).toEqual([1, 5]);
  });

  it('put where it is gives the same board', () => {
    expect(moveRockerPoint(board, 2, board.rocker[2]!, read)).toBe(board);
    expect(moveDeckPoint(board, 2, board.deck[2]![1])).toBe(board);
  });
});

it('a deck point moves the deck and nothing else', () => {
  const next = moveDeckPoint(board, 3, 7);
  expect(next.deck[3]).toEqual([board.deck[3]![0], 7]);
  expect({ ...next, deck: board.deck }).toEqual(board);
});

describe('the store', () => {
  const at = board.rocker[0]![0];

  it('makes one step of a drag, each move from where the drag began', () => {
    const store = createCurvesStore(first, read);
    store.getState().beginEdit();
    for (const z of [7, 8, 9]) store.getState().moveRocker(0, [at, z]);
    store.getState().endEdit();
    expect(store.getState().past).toHaveLength(1);
    expect(store.getState().board).toEqual(moveRockerPoint(board, 0, [at, 9], read));
    store.getState().undo();
    expect(store.getState().board).toBe(board);
    store.getState().redo();
    expect(store.getState().board.rocker[0]).toEqual([at, 9]);
  });

  it('takes a refused board back and leaves no step of it', () => {
    const store = createCurvesStore(first, read);
    store.getState().moveDeck(3, 7);
    const good = store.getState().board;
    store.getState().moveDeck(3, -7);
    store.getState().refuse(store.getState().board, 'The deck meets the bottom.');
    expect(store.getState()).toMatchObject({ board: good, refusal: 'The deck meets the bottom.' });
    expect(store.getState().past).toHaveLength(1);
    expect(store.getState().future).toEqual([]);
    store.getState().moveDeck(3, 6.5);
    expect(store.getState().refusal).toBeNull();
  });

  it('leaves the board alone when the answer is about one that is gone, or a drag has begun', () => {
    const store = createCurvesStore(first, read);
    store.getState().moveDeck(3, -7);
    const bad = store.getState().board;
    store.getState().beginEdit();
    store.getState().refuse(bad, 'no');
    expect(store.getState().board).toBe(bad);
    store.getState().moveDeck(3, 6.5);
    store.getState().endEdit();
    store.getState().refuse(bad, 'no');
    expect(store.getState().board.deck[3]![1]).toBe(6.5);
    expect(store.getState().refusal).toBeNull();
  });

  it('opens another board as a step', () => {
    const store = createCurvesStore(first, read);
    const other = STARTERS[2]!;
    store.getState().open(other.name, other.board);
    expect(store.getState().name).toBe(other.name);
    store.getState().undo();
    expect(store.getState()).toMatchObject({ name: first.name, board });
  });
});

it.each(STARTERS.map((s) => [s.name, s.board] as const))(
  '%s builds after 3 cm more or less rocker at either end and 1 cm more or less in the middle',
  (_, b) => {
    const n = b.rocker.length;
    for (const [i, by] of [
      [0, 3],
      [0, -3],
      [n - 1, 3],
      [n - 1, -3],
      [n >> 1, 1],
      [n >> 1, -1],
    ] as const) {
      const [t, z] = b.rocker[i]!;
      const r = buildCurves(moveRockerPoint(b, i, [t, z + by], read));
      expect(r.ok ? null : `${i} ${by}: ${r.message}`).toBeNull();
    }
  },
);
