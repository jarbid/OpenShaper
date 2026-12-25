// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type CurvesBoard, type HardEdge } from '@openshaper/board2/core';
import { readBoardFile, writeBoardFile } from '@openshaper/board2/core/board-file';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import { createCurvesStore } from './curves-store';
import {
  addEdge,
  edgeOr,
  followFins,
  moreEdges,
  moveEdge,
  moveMoreEdge,
  pullMoreEdge,
  removeMoreEdge,
  roomForEdge,
  roundEnd,
  setEdgeHard,
  setMoreEdgeHard,
  tailEdge,
} from './edge-edits';
import { moveFin, setFins } from './fin-edits';
import { readRails, setRails } from './rail-edits';
import { reader } from './test-support/reader';

const start = setRails(STARTERS[0]!.board, '60-40-hard');
const IN = 2.54;

const cm = (board: CurvesBoard, e: HardEdge): number[] => e.places.map((p) => p * board.length);
const line = (board: CurvesBoard, i = 0): number[] => cm(board, moreEdges(board)[i]!);
const near = (got: number[], want: number[]): void =>
  want.forEach((w, k) => expect(got[k], `place ${k}`).toBeCloseTo(w, 9));
/** What the file's own check says of a board: null where it takes it. */
function refusal(board: CurvesBoard): string | null {
  const got = readBoardFile(writeBoardFile('Board', board));
  return got.ok ? null : got.why;
}

describe('a line on the deck', () => {
  const deck = addEdge(start, 'deck');
  const L = start.length;

  it('is added where a stepped deck has it, fully hard', () => {
    expect(moreEdges(deck)).toHaveLength(1);
    expect(moreEdges(deck)[0]!.hard).toBe(1);
    near(line(deck), [6 * IN, 12 * IN, L - 18 * IN, L - 12 * IN]);
    expect(tailEdge(deck)).toBe(tailEdge(start));
    expect(refusal(deck)).toBeNull();
    expect(buildCurves(deck).ok).toBe(true);
  });

  it('has a second beside it in the middle of what is free', () => {
    const two = addEdge(deck, 'deck');
    expect(moreEdges(two)).toHaveLength(2);
    const free = 12 * IN;
    near(line(two, 1), [L - 0.75 * free, L - 0.5 * free, L - 0.5 * free, L - 0.25 * free]);
    expect(refusal(two)).toBeNull();
  });

  it('goes round an end it is pulled to, and comes back from it', () => {
    const tail = pullMoreEdge(deck, 0, 'tail', 3);
    near(line(tail), [0, 0, L - 18 * IN, L - 12 * IN]);
    const both = pullMoreEdge(tail, 0, 'nose', L - 3);
    near(line(both), [0, 0, L, L]);
    expect(buildCurves(both).ok).toBe(true);
    expect(roundEnd(roundEnd(deck, 0, 'tail', true), 0, 'nose', true).edges).toEqual(both.edges);
    const back = roundEnd(roundEnd(both, 0, 'tail', false), 0, 'nose', false);
    near(line(back), line(deck));
    expect(roundEnd(deck, 0, 'tail', false)).toBe(deck);
    // a neighbour is in the way
    const two = addEdge(deck, 'deck');
    expect(roundEnd(two, 0, 'nose', true)).toBe(two);
  });

  it('never lies over its neighbour', () => {
    const two = addEdge(deck, 'deck');
    const [from] = line(two, 1);
    expect(line(pullMoreEdge(two, 0, 'nose', L), 0)[3]).toBeCloseTo(from!, 9);
    expect(line(moveMoreEdge(two, 0, 'end', L), 0)[3]).toBeCloseTo(from!, 9);
    const end = line(two, 0)[3]!;
    expect(line(pullMoreEdge(two, 1, 'tail', 0), 1)[0]).toBeCloseTo(end, 9);
    expect(line(moveMoreEdge(two, 1, 'start', 0), 1)[0]).toBeCloseTo(end, 9);
  });

  it('keeps what it has that this editor does not know', () => {
    const edge = { ...moreEdges(deck)[0]!, side: 'left', note: 'mine' } as HardEdge;
    const sided: CurvesBoard = { ...start, edges: [...start.edges, edge] };
    for (const next of [
      moveMoreEdge(sided, 0, 'start', 30),
      pullMoreEdge(sided, 0, 'nose', 100),
      setMoreEdgeHard(sided, 0, 0.5),
    ])
      expect(moreEdges(next)[0]).toMatchObject({ side: 'left', note: 'mine' });
    // one on each side may lie over each other
    const right: CurvesBoard = { ...sided, edges: [...sided.edges, { ...edge, side: 'right' }] };
    near(line(moveMoreEdge(right, 1, 'start', 0), 1), [0, ...line(right, 1).slice(1)]);
  });

  it('is as hard as it is put, and can be taken off', () => {
    expect(moreEdges(setMoreEdgeHard(deck, 0, 0.5))[0]!.hard).toBe(0.5);
    expect(setMoreEdgeHard(deck, 0, 3)).toBe(deck);
    expect(setMoreEdgeHard(deck, 0, NaN)).toBe(deck);
    expect(removeMoreEdge(deck, 0).edges).toEqual(start.edges);
    expect(removeMoreEdge(deck, 1)).toBe(deck);
    expect(moveMoreEdge(deck, 1, 'end', 90)).toBe(deck);
  });
});

describe('a line under the rail', () => {
  const L = start.length;
  const under = addEdge(start, 'bottom');
  const [, , , tailEnd] = cm(start, tailEdge(start)!);

  it('is added in the middle half of what the tail edge leaves free', () => {
    const w = L - tailEnd!;
    near(line(under), [tailEnd! + w / 4, tailEnd! + w / 4 + 15, L - w / 4 - 15, L - w / 4]);
    expect(refusal(under)).toBeNull();
  });

  it('stops at the hard tail edge, and holds it in its turn', () => {
    const pulled = pullMoreEdge(under, 0, 'tail', 0);
    expect(line(pulled)[0]).toBeCloseTo(tailEnd!, 9);
    expect(tailEdge(pulled)).toBe(tailEdge(under));
    const from = line(under)[0]!;
    expect(cm(under, tailEdge(moveEdge(under, 'end', L))!)[3]).toBeCloseTo(from, 9);
    expect(roundEnd(under, 0, 'tail', true)).toBe(under);
    near(line(roundEnd(under, 0, 'nose', true)).slice(2), [L, L]);
  });

  it('takes a soft tail edge off the list, which comes back in front of it', () => {
    const soft = setEdgeHard(under, 0);
    const pulled = pullMoreEdge(soft, 0, 'tail', 20);
    expect(tailEdge(pulled)).toBeUndefined();
    expect(line(pulled)[0]).toBeCloseTo(20, 9);
    // the number it is known by is the same without the tail edge
    expect(moreEdges(pulled)).toHaveLength(1);
    const again = setEdgeHard(pulled, 1);
    expect(cm(again, tailEdge(again)!)[3]).toBeCloseTo(20, 9);
    expect(refusal(again)).toBeNull();
    // with the line at the very tail there is no room for it
    const whole = pullMoreEdge(soft, 0, 'tail', 0);
    expect(line(whole)[0]).toBe(0);
    expect(setEdgeHard(whole, 1)).toBe(whole);
    expect(moveEdge(whole, 'end', 40)).toBe(whole);
    expect(edgeOr(whole).hard).toBe(0);
  });

  it('holds a tail edge that follows the fins, which grows again', () => {
    const held = pullMoreEdge(setEdgeHard(under, 0), 0, 'tail', 30);
    const quad = setFins(setEdgeHard(held, 1), 'quad');
    expect(cm(quad, tailEdge(quad)!)[3]).toBeCloseTo(30, 9);
    expect(tailEdge(quad)!.follows).toBe('fins');
    expect(refusal(quad)).toBeNull();
    const freed = followFins(removeMoreEdge(quad, 0));
    expect(cm(freed, tailEdge(freed)!)[3]).toBeGreaterThan(30);
  });

  it('is not offered where there is no free stretch of 10 cm', () => {
    let full = under;
    for (let k = 0; k < 12; k++) full = addEdge(full, 'bottom');
    expect(roomForEdge(full, 'bottom')).toBeNull();
    expect(addEdge(full, 'bottom')).toBe(full);
    expect(roomForEdge(full, 'deck')).not.toBeNull();
    expect(refusal(full)).toBeNull();
  });
});

it('the rails keep their name with more lines, and the same rails take them off', () => {
  const lined = addEdge(addEdge(start, 'deck'), 'bottom');
  expect(readRails(lined, reader)).toEqual({ id: '60-40-hard', usual: false });
  expect(setRails(lined, '60-40-hard').edges).toEqual(start.edges);
});

it('the store puts each on the history under its own name, and a drag starts where it began', () => {
  const store = createCurvesStore({ name: 'Shortboard', board: start }, reader);
  const s = store.getState();
  s.addEdge('deck');
  s.setMoreEdgeHard(0, 0.5);
  s.beginEdit();
  s.moveMoreEdge(0, 'start', 80);
  s.moveMoreEdge(0, 'start', 20);
  s.endEdit();
  s.pullMoreEdge(0, 'tail', 0);
  s.roundEnd(0, 'nose', true);
  s.removeMoreEdge(0);
  expect(store.getState().past.map((e) => e.label)).toEqual([
    'Add a hard line',
    'Hard line',
    'Hard line length',
    'Hard line length',
    'Hard line length',
    'Delete a hard line',
  ]);
  expect(store.getState().board.edges).toEqual(start.edges);
});

it('hundreds of edits in any order never give a board the file’s check refuses', () => {
  let seed = 1;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
  for (const { name, board: from } of STARTERS) {
    let board = from;
    for (let k = 0; k < 500; k++) {
      const i = Math.floor(random() * moreEdges(board).length);
      // well past both ends, and often at them
      const x = pick([random() * board.length, random() * board.length, -5, 2, board.length - 2]);
      const end = pick(['tail', 'nose'] as const);
      const seam = pick(['deck', 'bottom'] as const);
      board = pick<() => CurvesBoard>([
        () => addEdge(board, seam),
        () => (random() < 0.5 ? removeMoreEdge(board, i) : board),
        () => setMoreEdgeHard(board, i, random()),
        () => moveMoreEdge(board, i, pick(['start', 'full', 'fade', 'end'] as const), x),
        () => pullMoreEdge(board, i, end, x),
        () => roundEnd(board, i, end, random() < 0.5),
        () => setEdgeHard(board, pick([0, 0, 0.5, 1])),
        () => moveEdge(board, pick(['fade', 'end'] as const), x),
        () => setFins(board, pick(['thruster', 'quad', 'single'] as const)),
        () => moveFin(board, 0, x, 3, reader),
      ])();
      expect(refusal(board), `${name}, edit ${k}`).toBeNull();
    }
    const built = buildCurves(board);
    expect(built.ok ? null : built.message, name).toBeNull();
  }
});
