// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type CurvesBoard } from '@openshaper/board2/core';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import {
  chooseWings,
  createCurvesStore,
  moveOutlinePoint,
  NOTCH_CHOICES,
  readNotch,
  setNotch,
  setTail,
  TAIL_CHOICES,
} from './index';
import { isCut, setNotchShape, setNotchWidth } from './notch-edits';
import { reader } from './test-support/reader';

const named = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;
const [shortboard, fish] = [named('Shortboard'), setTail(named('Fish'), 'fish', reader)];
const swallow = setTail(shortboard, 'swallow', reader);

describe('the edge of a cut tail', () => {
  it('comes with a swallow and a fish, and goes with every other tail', () => {
    expect(swallow.notch).toMatchObject({ reach: [1, 2], line: 0 });
    expect(setTail(shortboard, 'fish', reader).notch).toMatchObject({ reach: [1, 4], line: 0 });
    for (const { id } of TAIL_CHOICES) {
      const next = setTail(swallow, id, reader);
      // the cuts inward from two tips, a shaper's own one among them
      expect(isCut(next), id).toBe(
        ['swallow', 'fish', 'half-moon', 'crescent', 'own'].includes(id),
      );
      // a cut laid into a tail that has one is that one: the swallow's here
      expect(readNotch(next, reader)).toEqual(isCut(next) ? { id: 'rolled', usual: true } : null);
      expect('notch' in next).toBe(isCut(next));
    }
  });

  it.each([
    ['a swallow', swallow],
    ['a fish', fish],
  ])('is on %s the one that was chosen, until a hand changes it', (_, board) => {
    for (const { id } of NOTCH_CHOICES) {
      const next = setNotch(board, id, reader);
      expect(readNotch(next, reader)).toEqual({ id, usual: true });
      expect(setNotch(next, id, reader)).toBe(next);
      const r = buildCurves(next);
      expect(r.ok, r.ok ? '' : r.message).toBe(true);
      if (id === 'rail') {
        expect('notch' in next).toBe(false);
        expect(setNotchWidth(next, 'tips', 3)).toBe(next);
        continue;
      }
      const pulled = setNotchWidth(next, 'middle', next.notch!.reach[1] + 0.3);
      expect(readNotch(pulled, reader)).toEqual({ id, usual: false });
      expect(setNotch(pulled, id, reader)).toEqual(next);
      expect(setNotchWidth(next, 'middle', next.notch!.reach[1])).toBe(next);
    }
  });

  it.each([
    ['a swallow', swallow],
    ['a fish', fish],
  ])('stays on %s that gets wings, and the board builds', (_, board) => {
    for (const id of ['one', 'two'] as const) {
      const winged = chooseWings(board, id, reader);
      expect(winged).not.toBe(board);
      expect(winged.notch).toEqual(board.notch);
      expect(readNotch(winged, reader)).toEqual({ id: 'rolled', usual: true });
      const r = buildCurves(winged);
      expect(r.ok, r.ok ? '' : r.message).toBe(true);
      expect(chooseWings(winged, 'none', reader).notch).toEqual(board.notch);
    }
  });

  it('has a width for its tips and one for its middle, and three shares, each inside its range', () => {
    expect(setNotchWidth(swallow, 'tips', 2.5).notch!.reach).toEqual([2.5, 2]);
    expect(setNotchWidth(swallow, 'middle', 99).notch!.reach).toEqual([1, 15]);
    expect(setNotchShape(swallow, 'upright', 0.3).notch).toEqual({
      ...swallow.notch,
      upright: 0.3,
    });
    expect(setNotchShape(swallow, 'line', 2).notch!.line).toBe(1);
    expect(setNotchWidth(swallow, 'tips', NaN)).toBe(swallow);
  });

  it('is on a tail wherever the engine takes it, and nowhere else', () => {
    const { points } = swallow.outline;
    // up to the depth that counts as a cut, and from there on
    for (const deep of [0, 0.4, 0.6, 3]) {
      const board = moveOutlinePoint(swallow, 0, [deep / swallow.length, 0]);
      const r = buildCurves({ ...board, notch: swallow.notch! });
      expect(isCut(board)).toBe(r.ok || r.code !== 'notch');
    }
    // beside the stringer it is as deep as it is
    const bat = [{ ...points[0]!, at: 0 }, { at: 0.02, out: 3 }, ...points.slice(1)];
    expect(isCut({ ...swallow, outline: { ...swallow.outline, points: bat } })).toBe(true);
  });
});

describe('in the store', () => {
  const of = (board: CurvesBoard) => createCurvesStore({ name: 'Mine', board }, reader);

  it('each edit is one step with its name', () => {
    const store = of(swallow);
    const { chooseNotch, setNotchWidth: width, setNotchShape: shape } = store.getState();
    chooseNotch('bevel');
    width('tips', 2);
    shape('upright', 0.2);
    expect(store.getState().board.notch).toMatchObject({ reach: [2, 2], line: 1, upright: 0.2 });
    expect(store.getState().past.map((e) => e.label)).toEqual([
      'Notch: Bevelled',
      'Notch width',
      'Notch shape',
    ]);
  });

  it('it goes when a hand closes the cut, and is back when the same hand opens it again', () => {
    const store = of(swallow);
    const { beginEdit, endEdit, moveOutline } = store.getState();
    beginEdit();
    moveOutline(0, [0.001, 0]);
    expect('notch' in store.getState().board).toBe(false);
    moveOutline(0, [0.03, 0]);
    expect(store.getState().board.notch).toEqual(swallow.notch);
    moveOutline(0, [0, 0]);
    endEdit();
    expect('notch' in store.getState().board).toBe(false);
    expect(store.getState().past).toHaveLength(1);
  });
});
