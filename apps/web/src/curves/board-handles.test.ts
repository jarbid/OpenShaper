// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type CurvesBoard } from '@openshaper/board2/core';
import { meshClean } from '@openshaper/board2/clean';
import { STARTERS } from '@openshaper/board2/starters';
import type { BoardSurface } from '@openshaper/render3d/looks';
import { contoursIn, createCurvesStore, moreEdges } from '@openshaper/store/curves';
import { describe, expect, it } from 'vitest';
import { boardHandles, edgeLineOf, grabHandle, stringerOf } from './board-handles';
import { READER } from './engine';

const starter = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;

function surfaceOf(board: CurvesBoard): BoardSurface {
  const built = buildCurves(board);
  if (!built.ok) throw new Error(built.message);
  const { positions, normals, indices, seams } = meshClean(built.value);
  const mesh = { positions, normals, indices, curvature: null };
  return { mesh, patch: new Uint8Array(0), seams, centre: [0, 0, 0] } as unknown as BoardSurface;
}

const xs = (line: Float32Array) => Array.from(line).filter((_, i) => i % 3 === 0);
const rises = (line: Float32Array) => xs(line).every((x, i, all) => i === 0 || x > all[i - 1]!);

describe('the lines the handles go along', () => {
  it.each(['Shortboard', 'Fish'])('%s: one place for each x, along the whole board', (name) => {
    const board = starter(name);
    const surface = surfaceOf(board);
    for (const line of [
      stringerOf(surface, 1),
      stringerOf(surface, -1),
      edgeLineOf(surface, 1),
      edgeLineOf(surface, -1),
    ]) {
      expect(rises(line)).toBe(true);
      // behind the notch of a fish there is no stringer
      expect(xs(line)[0]!).toBeLessThan(20);
      expect(xs(line).at(-1)!).toBeGreaterThan(board.length - 2);
    }
    expect(edgeLineOf(surface, 1)[1]!).toBeGreaterThan(0);
    expect(edgeLineOf(surface, -1)[1]!).toBeLessThan(0);
  });
});

describe('a set of channels chosen', () => {
  it('has the dots of its card along the stringer, and none at the tail it runs off', () => {
    const store = createCurvesStore({ name: 'Shortboard', board: starter('Shortboard') }, READER);
    const surface = surfaceOf(store.getState().board);
    store.getState().chooseChannels('four');
    const { board } = store.getState();
    const i = contoursIn(board).length - 1;
    const dots = boardHandles(surface, board, null, 'bottom', i);
    expect(dots.map((h) => [h.id, h.x / board.length])).toEqual([
      ['fade', expect.closeTo(0.2, 9)],
      ['end', expect.closeTo(0.35, 9)],
    ]);
  });
});

describe('a pull', () => {
  const concave = () => {
    const store = createCurvesStore({ name: 'Shortboard', board: starter('Shortboard') }, READER);
    store.getState().chooseBottom('single');
    store.getState().setRunsOff(0, true);
    return store;
  };

  it('brings a contour in from the tail, and on past where it could first fade, as one step', () => {
    const store = concave();
    const was = store.getState().board;
    const surface = surfaceOf(was);
    const ids = boardHandles(surface, was, null, 'bottom', 0).map((h) => h.id);
    expect(ids).toContain('tail');
    expect(ids).not.toContain('full');

    const pull = grabHandle(store, 'tail', 'bottom', 0, () => {});
    pull.move(10);
    pull.move(30);
    pull.release();
    expect(contoursIn(store.getState().board)[0]!.places[0] * was.length).toBeCloseTo(30, 6);
    store.getState().undo();
    expect(store.getState().board).toBe(was);
  });
});

describe('a hard line’s dots', () => {
  it('lie on the rail’s edge of its seam, and pull its ends as one step', () => {
    const store = createCurvesStore({ name: 'Shortboard', board: starter('Shortboard') }, READER);
    store.getState().addEdge('deck');
    const was = store.getState().board;
    const surface = surfaceOf(was);
    const dots = boardHandles(surface, was, null, 'rail', 0, 0).filter((h) =>
      h.id.startsWith('line-'),
    );
    expect(dots.map((h) => h.id).sort()).toEqual([
      'line-nose',
      'line-nose',
      'line-tail',
      'line-tail',
    ]);
    // the deck's edge lies over the tuck's
    const height = (line: Float32Array) => line[3 * Math.floor(line.length / 6) + 2]!;
    expect(height(dots[0]!.line)).toBeGreaterThan(height(edgeLineOf(surface, 1)));

    const pull = grabHandle(store, 'line-nose', 'rail', 0, () => {}, 0);
    pull.move(100);
    pull.move(120);
    pull.release();
    expect(moreEdges(store.getState().board)[0]!.places[3] * was.length).toBeCloseTo(120, 6);
    store.getState().undo();
    expect(store.getState().board).toBe(was);
  });
});
