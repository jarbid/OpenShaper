// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type CurvesBoard } from '@openshaper/board2/core';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import { createCurvesStore, edgeOr, moveEdge, RAIL_NUMBERS, sectionValue, tailEdge } from './index';
import { reader } from './test-support/reader';

const named = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;
const [short, long] = [named('Shortboard'), named('Longboard')];
const numbers = (board: CurvesBoard, at: number) =>
  RAIL_NUMBERS.map((name) => sectionValue(board, { part: 'rail', name }, at, reader));

/** A store with a rail copied off `from` at `at`, and `to` opened after. */
function copied(from: CurvesBoard, at: number, to: CurvesBoard) {
  const store = createCurvesStore({ name: 'From', board: from }, reader);
  store.getState().copyRail(at);
  store.getState().open('To', to);
  return store;
}

describe('copying a rail', () => {
  it('keeps it while another board is opened, and gives a place there the same numbers', () => {
    const store = copied(long, 0.3, short);
    expect(store.getState().copied).toMatchObject({ from: 'From', x: 0.3 * long.length });
    store.getState().pasteRail(0.62);
    const { board, past } = store.getState();
    numbers(board, 0.62).forEach((v, k) => expect(v).toBeCloseTo(numbers(long, 0.3)[k]!, 9));
    expect(past).toHaveLength(2);
    buildCurves(board);
    store.getState().undo();
    expect(store.getState().board).toBe(short);
    expect(store.getState().copied?.from).toBe('From');
  });

  it('gives a board all of the rail, with its edges or without', () => {
    const own = moveEdge(long, 'end', 80);
    const store = copied({ ...own, edges: [{ ...edgeOr(own), hard: 0.4 }] }, 0.5, short);
    store.getState().pasteWholeRail(false);
    expect(store.getState().board.rail).toBe(own.rail);
    expect(store.getState().board.edges).toBe(short.edges);
    store.getState().undo();
    store.getState().pasteWholeRail(true);
    const { board } = store.getState();
    expect(board.rail).toBe(own.rail);
    expect(tailEdge(board)?.hard).toBe(0.4);
    buildCurves(board);
    // once more changes nothing
    const steps = store.getState().past.length;
    store.getState().pasteWholeRail(true);
    expect(store.getState().past).toHaveLength(steps);
  });

  it('lets an edge that follows the fins follow those of the board it is on', () => {
    const follows = { ...edgeOr(long), follows: 'fins' as const };
    const store = copied({ ...long, edges: [follows] }, 0.5, short);
    store.getState().pasteWholeRail(true);
    const edge = tailEdge(store.getState().board)!;
    expect(edge.follows).toBe('fins');
    const ends = short
      .fins!.fins.filter((f) => f.where === 'pair')
      .map((f) => f.at * short.length + f.base);
    expect(edge.places[2] * short.length).toBeCloseTo(Math.max(...ends), 9);
  });

  it('keeps the copied places of such an edge on a board with no pair of fins', () => {
    const follows = { ...edgeOr(long), follows: 'fins' as const };
    const { fins: _, ...bare } = short;
    const store = copied({ ...long, edges: [follows] }, 0.5, bare);
    store.getState().pasteWholeRail(true);
    expect(tailEdge(store.getState().board)).toEqual(follows);
  });
});
