// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, differs, type CurvesBoard } from '@openshaper/board2/core';
import { checkBoard } from '@openshaper/board2/core/validate';
import { shapeNumbers } from '@openshaper/board2/clean';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import { createCurvesStore, type CurvesStore } from './curves-store';
import { boardWidth, endWidth, spoiltWidths, totalWidth } from './outline-edits';
import { END_WIDTH } from './outline-numbers';
import { moreEdges, tailEdge } from './edge-edits';
import { TAIL_CHOICES } from './tail-choices';
import { reader } from './test-support/reader';
import { readSideTail } from './side-edits';
import { readTail, spoiltTails } from './tail-edits';

const shortboard = STARTERS.find((s) => s.name === 'Shortboard')!.board;
const open = (board: CurvesBoard = shortboard): CurvesStore =>
  createCurvesStore({ name: 'Test', board }, reader);
const half = (s: CurvesStore, side: 'left' | 'right'): CurvesBoard =>
  reader.sideOf(s.getState().board, side);
const tail = (s: CurvesStore, side: 'left' | 'right'): string | null =>
  readSideTail(s.getState().board, side, reader).id;
/** A store whose left side has a swallow, and the right the board's own squash. */
const swallowLeft = (): CurvesStore => {
  const s = open();
  s.getState().setSide('left');
  s.getState().chooseTail('swallow');
  return s;
};

describe('an edit of one side', () => {
  it('changes that side only, and is one step of undo', () => {
    const s = swallowLeft();
    const { board } = s.getState();
    checkBoard(board);
    expect(differs(board)).toBe(true);
    expect(tail(s, 'left')).toBe('swallow');
    expect(board.length).toBe(shortboard.length);
    // the right begins where the cut is deepest, cut off there, and ahead of its corner it is as it was
    const [right, was] = [half(s, 'right').outline.points, shortboard.outline.points];
    expect(right[0]).toEqual(board.outline.points[0]);
    expect(right[1]!.at).toBeCloseTo(was[1]!.at + right[0]!.at, 10);
    expect(right.slice(2)).toEqual(was.slice(2));
    expect(board.notch).toBeDefined();
    s.getState().undo();
    expect(s.getState().board).toBe(shortboard);
  });

  it('keeps the edge of a cut while either side is cut', () => {
    const s = open();
    s.getState().setSide('right');
    s.getState().chooseTail('swallow');
    expect(tail(s, 'right')).toBe('swallow');
    expect(s.getState().board.notch).toBeDefined();
    s.getState().chooseTail('squash');
    expect(s.getState().board.notch).toBeUndefined();
  });

  it('leaves a board it changes nothing on as it was', () => {
    const s = open();
    s.getState().setSide('right');
    s.getState().setCorner(1, shortboard.outline.points[1]!.corner!);
    expect(s.getState().board).toBe(shortboard);
    expect(s.getState().past).toHaveLength(0);
  });

  it('writes nothing twice: the same edit on the other side makes them one again', () => {
    const s = open();
    s.getState().setSide('left');
    s.getState().chooseRails('boxy-hard');
    s.getState().setSide('right');
    s.getState().chooseRails('boxy-hard');
    const { board } = s.getState();
    expect(board.right).toBeUndefined();
    expect(board.edges.every((e) => !('side' in e))).toBe(true);
  });
});

describe('half a cut beside half a tail that is not', () => {
  it('builds, with the arc in its middle no sharper than it can be there', () => {
    for (const name of ['Shortboard', 'Fish'])
      for (const id of ['swallow', 'fish'] as const) {
        const s = open(STARTERS.find((q) => q.name === name)!.board);
        s.getState().setSide('left');
        s.getState().chooseTail('round');
        s.getState().setSide('right');
        s.getState().chooseTail(id);
        const { board } = s.getState();
        expect(board.outline.points[0]!.corner).toBeGreaterThanOrEqual(1.5);
        const built = buildCurves(board);
        expect(built.ok ? '' : built.message, `${name} ${id}`).toBe('');
      }
  });
});

describe('an edit for both', () => {
  it('is made while the two are the same in what it changes, and says so where they are not', () => {
    const s = swallowLeft();
    s.getState().setSide('both');
    s.getState().chooseRails('boxy-hard');
    expect(s.getState().board.right?.rail).toBeUndefined();
    const { board } = s.getState();
    s.getState().setCorner(1, 2);
    expect(s.getState().board).toBe(board);
    expect(s.getState().refusal).toMatch(/choose Left or Right/);
  });

  it('of length and width takes each side through by itself', () => {
    const s = swallowLeft();
    const before = s.getState().board;
    s.getState().setLength(before.length * 1.05);
    checkBoard(s.getState().board);
    expect(tail(s, 'left')).toBe('swallow');
    const widths = (): number[] =>
      (['left', 'right'] as const).map((side) => boardWidth(half(s, side), reader));
    const [l, r] = widths();
    s.getState().setWidth((l! + r!) / 2 + 2);
    const [left, right] = widths();
    expect((left! + right!) / 2).toBeCloseTo((l! + r!) / 2 + 2, 2);
    expect(left! / right!).toBeCloseTo(l! / r!, 3);
    checkBoard(s.getState().board);
  });
});

describe('making the sides one again', () => {
  it('copies one side to the other, a part at a time', () => {
    const s = swallowLeft();
    s.getState().setSide('right');
    s.getState().chooseRails('boxy-hard');
    s.getState().copySide('outline', 'left');
    expect(tail(s, 'right')).toBe('swallow');
    expect(s.getState().board.right?.rail).toBeDefined();
    s.getState().copySide('rail', 'right');
    expect(s.getState().board.right).toBeUndefined();
  });

  it('keeps the side asked for, and a side that began at the cut reaches the tail again', () => {
    const s = swallowLeft();
    s.getState().makeSame('right');
    const { board } = s.getState();
    checkBoard(board);
    expect(differs(board)).toBe(false);
    expect(board.outline.points[0]!.at).toBe(0);
    // cut off beside the swallow and run out again, it is the tail it was
    expect(board.outline.points[0]!.corner).toBeUndefined();
    expect(board.outline.points[1]!.at).toBeCloseTo(shortboard.outline.points[1]!.at, 10);
    const built = buildCurves(board);
    expect(built.ok ? '' : built.message).toBe('');
    expect(readTail(board, reader).id).toBe('squash');
    expect(board.notch).toBeUndefined();
  });

  it('puts a double concave on one side and back', () => {
    const s = open();
    s.getState().chooseBottom('single-double');
    const i = s.getState().board.contours!.findIndex((c) => c.kind === 'double');
    s.getState().setContourSide(i, 'right');
    checkBoard(s.getState().board);
    expect(half(s, 'left').contours!.some((c) => c.kind === 'double')).toBe(false);
    s.getState().makeSame('right');
    expect(s.getState().board.contours![i]).not.toHaveProperty('side');
  });
});

describe('a tail beside a swallow', () => {
  it.each(['pin', 'rounded-pin', 'round'] as const)('reads as the %s that was chosen', (id) => {
    const s = swallowLeft();
    s.getState().setSide('right');
    s.getState().chooseTail(id);
    checkBoard(s.getState().board);
    expect(tail(s, 'right')).toBe(id);
  });

  it('is as usual as it can be there, until its corner is moved', () => {
    const usual = (s: CurvesStore): boolean =>
      readSideTail(s.getState().board, 'right', reader).usual;
    for (const { id } of TAIL_CHOICES.filter((c) => c.id !== 'own')) {
      const s = swallowLeft();
      s.getState().setSide('right');
      s.getState().chooseTail(id);
      expect([id, tail(s, 'right'), usual(s)]).toEqual([id, id, true]);
    }
    const s = swallowLeft();
    s.getState().setSide('right');
    s.getState().chooseTail('squash');
    s.getState().setCorner(1, 6);
    expect([tail(s, 'right'), usual(s)]).toEqual(['squash', false]);
  });

  it('keeps the kind of cut it had when the notch they share moves', () => {
    const s = open();
    s.getState().chooseTail('fish');
    const was = half(s, 'right').outline.points;
    s.getState().setSide('left');
    s.getState().chooseTail('swallow');
    checkBoard(s.getState().board);
    const { points } = half(s, 'right').outline;
    const by = points[0]!.at / was[0]!.at;
    expect(by).toBeLessThan(0.7);
    // every point of the cut as much shallower as the notch, and no further in or out
    const tip = was.findIndex((p) => p.at === 0);
    for (let i = 1; i <= tip; i++) {
      expect(points[i]!.at).toBeCloseTo(was[i]!.at * by, 12);
      expect(points[i]!.out).toBe(was[i]!.out);
    }
    expect(points.slice(tip)).toEqual(was.slice(tip));
  });
});

describe('hard lines of a board with two rails', () => {
  const twoRails = (): CurvesStore => {
    const s = open();
    s.getState().setSide('right');
    s.getState().chooseRails('boxy-hard');
    s.getState().setEdgeHard(0.5);
    return s;
  };

  it('counts neither side’s tail edge as one of the more lines', () => {
    const { board } = twoRails().getState();
    expect(board.edges.filter((e) => e.side)).not.toHaveLength(0);
    expect(tailEdge(board)).toBeDefined();
    expect(moreEdges(board)).toHaveLength(0);
  });

  it('adds a line for both sides when both are in hand', () => {
    const s = twoRails();
    s.getState().setSide('both');
    s.getState().addEdge('deck');
    const lines = moreEdges(s.getState().board);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.side).toBeUndefined();
    checkBoard(s.getState().board);
  });
});

describe('the width of a board with two outlines', () => {
  /** The right side widest well behind where the left one is. */
  const apart = (): CurvesStore => {
    const s = open();
    s.getState().setSide('right');
    const { points } = half(s, 'right').outline;
    const i = points.findIndex((p) => p.at > 0.1 && p.at < 0.3);
    s.getState().moveOutline(i, [points[i]!.at, points[i]!.out * 1.12]);
    return s;
  };
  const card = (board: CurvesBoard): number => {
    const built = buildCurves(board);
    if (!built.ok) throw new Error(built.message);
    return shapeNumbers(built.value).width;
  };

  it('is what the surface measures, and a typed width is read back', () => {
    const s = apart();
    const { board } = s.getState();
    const [left, right] = (['left', 'right'] as const).map((side) =>
      boardWidth(half(s, side), reader),
    );
    expect(totalWidth(board, reader).width).toBeLessThan((left! + right!) / 2 - 0.02);
    expect(totalWidth(board, reader).width).toBeCloseTo(card(board), 2);
    s.getState().setWidth(52);
    expect(totalWidth(s.getState().board, reader).width).toBeCloseTo(52, 1);
    expect(card(s.getState().board)).toBeCloseTo(52, 1);
  });
});

describe('what is offered for the half beside a cut', () => {
  it('greys no width or tail for a flaw that half has already', () => {
    const s = swallowLeft();
    s.getState().setSide('right');
    s.getState().chooseTail('round');
    const right = half(s, 'right');
    for (const end of ['nose', 'tail'] as const)
      expect(spoiltWidths(right, end, reader)).toEqual([]);
    expect(spoiltTails(right, reader)).not.toContain('squash');
    // and a width offered there is had
    s.getState().chooseWidth('nose', 'medium');
    expect(endWidth(half(s, 'right'), 'nose', reader)).toBeCloseTo(END_WIDTH.medium, 3);
  });
});
