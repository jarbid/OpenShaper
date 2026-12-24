// SPDX-License-Identifier: GPL-3.0-or-later
import { alongBoard, rangeOf, readerOf } from '@openshaper/board2/core/curve';
import { buildCurves } from '@openshaper/board2/core';
import { readOutline } from '@openshaper/board2/core/outline-reader';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import {
  addPoint,
  APART,
  createCurvesStore,
  middleThickness,
  moveDeckPoint,
  moveRockerPoint,
  nearestRocker,
  placeForPoint,
  removePoint,
  ROCKER_CHOICES,
  rockerRise,
  SAME_HEIGHT,
  setEndRocker,
  setPointRise,
  setThickness,
  usualRocker,
  type RockerPresetId,
  type CurveReader,
  type ReadCurve,
} from './index';

const read: ReadCurve = (points, length) => {
  const at = readerOf(alongBoard(points, length));
  const d = new Float64Array(3);
  return (t) => (at(t * length, d), d[0]!);
};
const reader: CurveReader = {
  read,
  lowest: (points, length) => {
    const { least } = rangeOf(alongBoard(points, length));
    return [least[0] / length, least[1]];
  },
  outline: readOutline,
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
  it.each([0, 2, 5])(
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
    expect(moveRockerPoint(board, 5, [0.3, 5], read).rocker[5]).toEqual([1, 5]);
  });

  it.each([0, 2, 3, 5])(
    'point %i typed at a height over the lowest point is at that height',
    (i) => {
      for (const rise of [1, 9]) {
        const next = setPointRise(board, i, rise, reader);
        const low = reader.lowest(next.rocker, next.length)[1];
        expect(next.rocker[i]![1] - low).toBeCloseTo(rise, 3);
        expect(apart(thickness(next), thickness(board))).toBeLessThan(1e-9);
      }
    },
  );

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

/** What each board opens on, nose then tail. */
const ROCKERS: Readonly<Record<string, readonly [nose: RockerPresetId, tail: RockerPresetId]>> = {
  Shortboard: ['high', 'high'],
  'Mid length': ['medium', 'medium'],
  'Mini Simmons': ['low', 'flat'],
  Longboard: ['medium', 'medium'],
  Fish: ['low', 'low'],
  Groveler: ['low', 'medium'],
};

describe.each(STARTERS)('the rocker dials on the $name', ({ name, board }) => {
  it('open on the usual rocker of its kind', () => {
    for (const [k, end] of (['nose', 'tail'] as const).entries()) {
      const rise = rockerRise(board, end, reader);
      const id = nearestRocker(end, rise, board.length);
      expect(id).toBe(ROCKERS[name]![k]);
      expect(Math.abs(rise - usualRocker(end, id, board.length))).toBeLessThan(SAME_HEIGHT);
    }
  });

  const [, base] = reader.lowest(board.rocker, board.length);
  const curve = (b: typeof board) => PLACES.map(read(b.rocker, b.length));

  it.each(['nose', 'tail'] as const)(
    'every usual %s rocker is that height, keeps the thickness, the lowest place and the other end, and builds',
    (end) => {
      for (const { id } of ROCKER_CHOICES[end]) {
        const rise = usualRocker(end, id, board.length);
        const next = setEndRocker(board, end, rise, reader);
        expect(rockerRise(next, end, reader)).toBeCloseTo(rise, 3);
        expect(apart(thickness(next), thickness(board))).toBeLessThan(1e-9);
        const now = reader.lowest(next.rocker, next.length);
        // the lowest place keeps its height, and the other end its own
        expect(Math.abs(now[1] - base)).toBeLessThan(0.005);
        const other = end === 'nose' ? 'tail' : 'nose';
        const moved = rockerRise(next, other, reader) - rockerRise(board, other, reader);
        expect(Math.abs(moved)).toBeLessThan(0.005);
        // no hump: from the lowest place the rocker only rises, both ways
        const z = curve(next);
        PLACES.forEach((at, k) => {
          if (k === 0 || Math.abs(at - now[0]) < 0.02) return;
          const [a, b] = [z[k - 1]!, z[k]!];
          expect(at > now[0] ? b - a : a - b).toBeGreaterThan(0);
        });
        const built = buildCurves(next);
        expect(built.ok, built.ok ? '' : built.message).toBe(true);
        // the same choice again changes nothing
        expect(setEndRocker(next, end, rise, reader)).toBe(next);
      }
    },
  );

  it('is held to its range, and so is the thickness', () => {
    expect(rockerRise(setEndRocker(board, 'nose', 99, reader), 'nose', reader)).toBeCloseTo(
      0.12 * board.length,
      3,
    );
    expect(setEndRocker(board, 'nose', NaN, reader)).toBe(board);
    expect(middleThickness(setThickness(board, 99, reader), reader)).toBeCloseTo(12, 9);
  });

  it('a thickness is the thickness at the middle, and every place by the same share', () => {
    const was = middleThickness(board, reader);
    for (const to of [0.8 * was, 1.25 * was]) {
      const next = setThickness(board, to, reader);
      expect(next.rocker).toBe(board.rocker);
      const share = thickness(board).map((t) => (t * to) / was);
      expect(apart(thickness(next), share)).toBeLessThan(1e-9);
      const built = buildCurves(next);
      expect(built.ok, built.ok ? '' : built.message).toBe(true);
    }
  });

  it('a point added anywhere changes neither curve, and is taken off again with the deck’s over it', () => {
    // in every gap, the first and the last included, off its middle
    for (const [k, [from]] of board.rocker.slice(0, -1).entries()) {
      const at = from + 0.4 * (board.rocker[k + 1]![0] - from);
      const next = addPoint(board, at, reader);
      expect(next.rocker).toHaveLength(board.rocker.length + 1);
      expect(next.deck.map((p) => p[0])).toEqual(next.rocker.map((p) => p[0]));
      expect(apart(curve(next), curve(board))).toBeLessThan(1e-9);
      expect(apart(thickness(next), thickness(board))).toBeLessThan(1e-9);
      const i = next.rocker.findIndex((p) => p[0] === at);
      expect(removePoint(next, i)).toEqual(board);
    }
  });
});

describe('adding and deleting', () => {
  it('no point goes on top of another, nor off the board, and the two ends stay', () => {
    const at = board.rocker[2]![0];
    expect(addPoint(board, at + APART / board.length / 2, reader)).toBe(board);
    expect(addPoint(board, 0, reader)).toBe(board);
    expect(addPoint(board, 1.2, reader)).toBe(board);
    expect(removePoint(board, 0)).toBe(board);
    expect(removePoint(board, board.rocker.length - 1)).toBe(board);
  });

  it('halfway to the next point, before the last from the last, or in the widest gap', () => {
    const at = board.rocker.map((p) => p[0]);
    expect(placeForPoint(board, 1)).toBeCloseTo((at[1]! + at[2]!) / 2, 12);
    expect(placeForPoint(board, 5)).toBeCloseTo((at[4]! + at[5]!) / 2, 12);
    const widest = Math.max(...at.slice(1).map((v, k) => v - at[k]!));
    const place = placeForPoint(board, null);
    const after = at.findIndex((v) => v > place);
    expect(at[after]! - at[after - 1]!).toBe(widest);
  });

  it('down to the two ends the board stays a board of curves', () => {
    let b = board;
    while (b.rocker.length > 2) b = removePoint(b, 1);
    expect(b.rocker).toEqual([board.rocker[0], board.rocker.at(-1)]);
    // flat from end to end: nothing to scale, so the dial leaves it
    const flat = {
      ...b,
      rocker: [
        [0, 1],
        [1, 1],
      ] as const,
    };
    expect(setEndRocker(flat, 'nose', 12, reader)).toBe(flat);
  });
});

describe('the store', () => {
  it('names the step after the choice', () => {
    const store = createCurvesStore(first, reader);
    store.getState().chooseRocker('tail', 'high');
    store.getState().setThickness(6.5);
    store.getState().addPoint(0.4);
    store.getState().removePoint(1);
    expect(store.getState().past.map((s) => s.label)).toEqual([
      'Tail rocker: High',
      'Thickness',
      'Add point',
      'Delete point',
    ]);
  });

  const at = board.rocker[0]![0];

  it('makes one step of a drag, each move from where the drag began', () => {
    const store = createCurvesStore(first, reader);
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
    const store = createCurvesStore(first, reader);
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
    const store = createCurvesStore(first, reader);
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
    const store = createCurvesStore(first, reader);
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
