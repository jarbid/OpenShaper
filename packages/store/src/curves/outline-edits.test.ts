// SPDX-License-Identifier: GPL-3.0-or-later
import { alongBoard, rangeOf, readerOf } from '@openshaper/board2/core/curve';
import { buildCurves, type CurvesBoard } from '@openshaper/board2/core';
import { readOutline } from '@openshaper/board2/core/outline-reader';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import {
  addOutlinePoint,
  APART,
  boardWidth,
  canRemoveOutlinePoint,
  createCurvesStore,
  END_WIDTH,
  endWidth,
  moveOutlinePoint,
  nearestWidth,
  placeForOutlinePoint,
  removeOutlinePoint,
  SAME_WIDTH,
  SOFT_BUMP,
  setCorner,
  setEndWidth,
  setLength,
  setWidth,
  spoiltWidths,
  WIDTH_CHOICES,
  type CurveReader,
  type WidthPresetId,
} from './index';

const reader: CurveReader = {
  read: (points, length) => {
    const at = readerOf(alongBoard(points, length));
    const d = new Float64Array(3);
    return (t) => (at(t * length, d), d[0]!);
  },
  lowest: (points, length) => {
    const { least } = rangeOf(alongBoard(points, length));
    return [least[0] / length, least[1]];
  },
  outline: readOutline,
};
const board = STARTERS[0]!.board;
const fish = STARTERS.find((s) => s.name === 'Fish')!.board;
const outs = (b: CurvesBoard): number[] => b.outline.points.map((p) => p.out);
const apart = (a: readonly number[], b: readonly number[]): number =>
  Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
/** The farthest any place of one board's outline is from the other's, but beside a corner, which only the first is read with. */
const between = (a: CurvesBoard, b: CurvesBoard): number => {
  const read = readOutline(b.outline, b.length);
  const corners = b.outline.points.filter((p) => p.corner);
  const clear = readOutline(a.outline, a.length)
    .line(0.5)
    .filter((p) =>
      corners.every((c) => Math.hypot(p.x - c.at * b.length, p.y - c.out) > 4 * c.corner!),
    );
  return Math.max(...clear.map((p) => read.nearest(p.x, p.y).off));
};
/** The most the rail's bend goes back up on its way to its least, and back down on its way up again, 1/cm. */
const bump = (b: CurvesBoard): number => {
  const bends = readOutline(b.outline, b.length)
    .bends(0.5)
    .flat()
    .map((p) => p.k);
  const least = bends.indexOf(Math.min(...bends));
  const rises = (run: readonly number[]): number => {
    let [low, most] = [Infinity, 0];
    for (const v of run) [low, most] = [Math.min(low, v), Math.max(most, v - low)];
    return most;
  };
  return Math.max(rises(bends.slice(0, least + 1)), rises(bends.slice(least).reverse()));
};

describe('an outline point', () => {
  it('goes where it is pulled, and takes nothing else of the board with it', () => {
    const next = moveOutlinePoint(board, 3, [0.45, 25]);
    expect(next.outline.points[3]).toEqual({ at: 0.45, out: 25 });
    expect({ ...next, outline: board.outline }).toEqual(board);
    expect(moveOutlinePoint(next, 3, [0.45, 25])).toBe(next);
    expect(moveOutlinePoint(board, 99, [0.5, 1])).toBe(board);
    expect(moveOutlinePoint(board, 4, [NaN, 1])).toBe(board);
  });

  it('stays between its neighbours, on its side of the board, and the ends on the stringer', () => {
    const { points } = board.outline;
    const room = APART / board.length;
    expect(moveOutlinePoint(board, 4, [0, 20]).outline.points[4]!.at).toBeCloseTo(
      points[3]!.at + room,
      12,
    );
    expect(moveOutlinePoint(board, 4, [1, 20]).outline.points[4]!.at).toBeCloseTo(
      points[5]!.at - room,
      12,
    );
    expect(moveOutlinePoint(board, 4, [0.4, -9]).outline.points[4]!.out).toBe(APART);
    const nose = points.length - 1;
    expect(moveOutlinePoint(board, nose, [0.97, 4]).outline.points[nose]).toEqual({
      at: 0.97,
      out: 0,
    });
  });

  it('that alone makes the board as long as it is stays at its end', () => {
    // the fish's tips, and the tip of a round tail
    const tip = fish.outline.points.findIndex((p) => p.at === 0);
    expect(moveOutlinePoint(fish, tip, [0.05, 10]).outline.points[tip]).toMatchObject({
      at: 0,
      out: 10,
    });
    const round = STARTERS.find((s) => s.name === 'Mid length')!.board;
    expect(moveOutlinePoint(round, 0, [0.05, 3])).toBe(round);
    // a squash's corner may go, for its middle is there too
    expect(moveOutlinePoint(board, 1, [0.01, 7]).outline.points[1]!.at).toBe(0.01);
  });

  it('on the edge of a notch stays between the crotch and the tip, and the crotch slides along the stringer', () => {
    const { points } = fish.outline;
    expect(moveOutlinePoint(fish, 1, [0.03, 40]).outline.points[1]!.out).toBeCloseTo(
      points[2]!.out - APART,
      12,
    );
    expect(moveOutlinePoint(fish, 1, [0.06, 4]).outline.points[1]!.at).toBe(0.06);
    expect(moveOutlinePoint(fish, 0, [0.08, 4]).outline.points[0]).toMatchObject({
      at: 0.08,
      out: 0,
    });
  });
});

describe.each(STARTERS)('one more point on the outline of the $name', ({ board }) => {
  it('hardly moves it, and is taken away again', () => {
    const { points } = board.outline;
    for (let i = 0; i < points.length - 1; i++) {
      const next = addOutlinePoint(board, placeForOutlinePoint(board, i, reader));
      if (next === board) continue;
      expect(next.outline.points).toHaveLength(points.length + 1);
      // the points are spaced by their chords, so one more moves the line between them a little
      expect(between(next, board)).toBeLessThan(0.03);
      expect(removeOutlinePoint(next, i + 1)).toEqual(board);
    }
    const spot = placeForOutlinePoint(board, null, reader);
    const once = addOutlinePoint(board, spot);
    expect(once).not.toBe(board);
    expect(addOutlinePoint(once, spot)).toBe(once);
  });

  it('is no end and no corner', () => {
    board.outline.points.forEach((p, i) => {
      const can = i > 0 && i < board.outline.points.length - 1 && !p.corner;
      expect(canRemoveOutlinePoint(board, i)).toBe(can);
      expect(removeOutlinePoint(board, i) === board).toBe(!can);
    });
  });
});

/** What each board opens on, nose then tail, and the usual widths it has no clean outline for. */
type Widths = readonly WidthPresetId[];
const OPENS: Readonly<Record<string, { on: Widths; not: readonly [nose: Widths, tail: Widths] }>> =
  {
    Shortboard: { on: ['narrow', 'medium'], not: [['extraWide'], []] },
    'Mid length': { on: ['medium', 'narrow'], not: [[], []] },
    'Mini Simmons': {
      on: ['extraWide', 'extraWide'],
      not: [[], ['narrow', 'medium', 'wide']],
    },
    Longboard: { on: ['wide', 'narrow'], not: [[], ['extraWide']] },
    Fish: { on: ['wide', 'wide'], not: [['narrow'], []] },
    Groveler: { on: ['medium', 'wide'], not: [['extraWide'], []] },
  };

describe.each(STARTERS)('the sizes of the $name', ({ name, board }) => {
  it('open on the usual widths of its kind', () => {
    for (const end of ['nose', 'tail'] as const) {
      const share = endWidth(board, end, reader);
      expect(Math.abs(share - END_WIDTH[nearestWidth(share)])).toBeLessThan(SAME_WIDTH);
    }
    const { on, not } = OPENS[name]!;
    const ends = ['nose', 'tail'] as const;
    expect(ends.map((end) => nearestWidth(endWidth(board, end, reader)))).toEqual(on);
    expect(ends.map((end) => spoiltWidths(board, end, reader))).toEqual(not);
  });

  it('take a width and a length exactly, each without the other', () => {
    const wide = setWidth(board, 55, reader);
    expect(boardWidth(wide, reader)).toBeCloseTo(55, 3);
    expect(endWidth(wide, 'nose', reader)).toBeCloseTo(endWidth(board, 'nose', reader), 2);
    const long = setLength(board, 230, reader);
    expect(long.length).toBe(230);
    expect([long.rocker, long.deck, long.rail]).toEqual([board.rocker, board.deck, board.rail]);
    expect(buildCurves(wide).ok && buildCurves(long).ok).toBe(true);
    expect(boardWidth(setWidth(board, 500, reader), reader)).toBeCloseTo(80, 3);
    expect(setLength(board, 5, reader).length).toBe(120);
    expect(setWidth(board, NaN, reader)).toBe(board);
  });

  it('keep the board as wide at its widest and at its ends when it is made longer or shorter', () => {
    for (const by of [-15, 5, 40]) {
      const next = setLength(board, board.length + by, reader);
      expect(boardWidth(next, reader)).toBeCloseTo(boardWidth(board, reader), 3);
      for (const end of ['nose', 'tail'] as const)
        expect(endWidth(next, end, reader)).toBeCloseTo(endWidth(board, end, reader), 3);
      expect(buildCurves(next).ok).toBe(true);
      expect(bump(next)).toBeLessThan(5e-4);
      expect(apart(outs(setLength(next, board.length, reader)), outs(board))).toBeLessThan(0.05);
    }
  });

  it('take every nose they are offered, and every tail then: as wide as asked, no bump, no hollow, and they build', () => {
    for (const { id: nose } of WIDTH_CHOICES.nose) {
      if (spoiltWidths(board, 'nose', reader).includes(nose)) continue;
      const nosed = setEndWidth(board, 'nose', END_WIDTH[nose], reader);
      const not = spoiltWidths(nosed, 'tail', reader);
      for (const { id: tail } of WIDTH_CHOICES.tail) {
        if (not.includes(tail)) continue;
        const next = setEndWidth(nosed, 'tail', END_WIDTH[tail], reader);
        expect(Math.abs(endWidth(next, 'nose', reader) - END_WIDTH[nose])).toBeLessThan(SAME_WIDTH);
        expect(endWidth(next, 'tail', reader)).toBeCloseTo(END_WIDTH[tail], 3);
        expect(boardWidth(next, reader)).toBeCloseTo(boardWidth(board, reader), 3);
        // no point of the rail moves along the board
        const places = (b: CurvesBoard) =>
          b.outline.points.slice(b.outline.parts[0] === 'tail' ? -7 : 0).map((p) => p.at);
        expect(places(next)).toEqual(places(board));
        // the outline bends by 0.003 where it is straightest and 0.02 near a pointed nose: 0.0005 is a flat nobody sees.
        // Two boards have a soft shoulder (core-design.md, 5)
        const soft =
          (name === 'Mini Simmons' && (tail === 'wide' || nose === 'narrow')) ||
          (name === 'Longboard' && nose === 'extraWide');
        expect(bump(next)).toBeLessThan(soft ? SOFT_BUMP : 5e-4);
        const rail = readOutline(next.outline, next.length).bends(1).flat();
        expect(Math.min(...rail.map((p) => p.k))).toBeGreaterThan(0);
        const built = buildCurves(next);
        expect(built.ok, built.ok ? '' : built.message).toBe(true);
        expect(setEndWidth(next, 'tail', END_WIDTH[tail], reader)).toBe(next);
      }
    }
  });

  it('come back to where they were after another choice', () => {
    for (const end of ['nose', 'tail'] as const) {
      const share = endWidth(board, end, reader);
      const there = setEndWidth(board, end, END_WIDTH.wide, reader);
      const back = setEndWidth(
        setEndWidth(there, end, END_WIDTH.narrow, reader),
        end,
        share,
        reader,
      );
      expect(apart(outs(back), outs(board))).toBeLessThan(0.05);
    }
  });
});

it('an outline no board can have, as a hand may leave one, is still asked about and edited', () => {
  for (const { board } of STARTERS.filter((s) => ['Shortboard', 'Fish'].includes(s.name)))
    for (const [i, p] of board.outline.points.entries())
      for (const out of [0, 80]) {
        const odd = moveOutlinePoint(board, i, [p.at, out]);
        for (const end of ['nose', 'tail'] as const) {
          expect(spoiltWidths(odd, end, reader).length).toBeLessThanOrEqual(
            WIDTH_CHOICES[end].length,
          );
          for (const next of [setLength(odd, 230, reader), setWidth(odd, 50, reader)])
            for (const q of next.outline.points) expect(Math.abs(q.out)).toBeLessThan(2000);
        }
      }
});

it('the radius of a corner is set where there is a corner', () => {
  expect(setCorner(board, 1, 1.5).outline.points[1]!.corner).toBe(1.5);
  expect(setCorner(board, 3, 1.5)).toBe(board);
  expect(setCorner(board, 1, 0)).toBe(board);
});

it('every edit of the outline is one step to undo, by its name', () => {
  const store = createCurvesStore(STARTERS[0]!, reader);
  const { getState } = store;
  getState().moveOutline(4, [0.45, 25]);
  getState().setWidth(50);
  getState().setLength(190);
  getState().chooseWidth('nose', 'wide');
  getState().setEndWidth('tail', 0.7);
  getState().setCorner(1, 2);
  getState().addOutlinePoint(placeForOutlinePoint(getState().board, null, reader));
  expect(getState().past.map((p) => p.label)).toEqual([
    'Move outline point',
    'Width',
    'Length',
    'Nose width: Wide',
    'Tail width',
    'Corner radius',
    'Add outline point',
  ]);
  getState().removeOutlinePoint(3);
  while (getState().past.length) getState().undo();
  expect(getState().board).toBe(board);
});
