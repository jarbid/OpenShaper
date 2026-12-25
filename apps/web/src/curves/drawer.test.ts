// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { CurvesDrawn, CurvesStep } from '../workers/nurbs-curves';
import { createCurvesDrawer, type CurvesAnswer, type SpawnCurvesWorker } from './drawer';
import { STARTERS } from './engine';
import { timesOf, timeThisComputer, widened } from './timed-drag';

const { board } = STARTERS[0]!;
const DRAWN: CurvesDrawn = {
  mesh: null,
  fins: null,
  slope: null,
  refused: null,
  volume: null,
  shape: null,
  measured: null,
  foam: null,
  cut: null,
  along: null,
  solveMs: 0,
  meshMs: 0,
};

/** A worker that answers when it is told to. */
function handWorker() {
  const posted: CurvesStep[] = [];
  let answer = (): void => {};
  let closed = false;
  const spawn: SpawnCurvesWorker = ({ onDrawn }) => {
    answer = () => onDrawn(DRAWN);
    return { post: (step) => void posted.push(step), close: () => (closed = true) };
  };
  return { spawn, posted, answer: () => answer(), closed: () => closed };
}

it('draws one board at a time, and of those that come in meanwhile only the newest', () => {
  const worker = handWorker();
  const got: CurvesAnswer[] = [];
  const drawer = createCurvesDrawer(worker.spawn, (a) => got.push(a), String);
  const steps = [0, 1, 2, 3].map((by) => ({ board: widened(board, by), done: by === 3 }));
  for (const s of steps) drawer.draw(s);
  expect(worker.posted).toEqual([steps[0]]);
  worker.answer();
  expect(worker.posted).toEqual([steps[0], steps[3]]);
  worker.answer();
  expect(got.map((a) => a.step)).toEqual([steps[0], steps[3]]);
  expect(worker.posted).toHaveLength(2);
});

describe('timing this computer', () => {
  it('drags the board, times its steps and not the first or the last, and closes its worker', async () => {
    let closed = false;
    const dragged: CurvesStep[] = [];
    const times = await timeThisComputer(
      board,
      ({ onDrawn }) => ({
        post: (step) => {
          dragged.push(step);
          queueMicrotask(() => onDrawn(DRAWN));
        },
        close: () => (closed = true),
      }),
      () => new Promise((done) => setTimeout(done)),
    );
    expect(closed).toBe(true);
    expect(dragged[0]).toEqual({ board, done: true });
    expect(dragged.at(-1)).toEqual({ board, done: true });
    expect(times!.steps).toBeGreaterThan(50);
    expect(times!.slow).toBeGreaterThanOrEqual(times!.usual);
  });

  it('says so when the engine does not start', async () => {
    const failing: SpawnCurvesWorker = ({ onFailed }) => {
      queueMicrotask(() => onFailed('no worker'));
      return { post: () => {}, close: () => {} };
    };
    await expect(timeThisComputer(board, failing)).rejects.toThrow('no worker');
  });

  it('gives the usual time and the one 99 in 100 keep to', () => {
    expect(timesOf([])).toBeNull();
    expect(timesOf(Array.from({ length: 200 }, (_, i) => 200 - i))).toEqual({
      usual: 101,
      slow: 199,
      steps: 200,
    });
  });
});
