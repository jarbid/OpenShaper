// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * How fast this computer draws a board as it is dragged: the widest point of the outline pulled out 2 cm, a move a
 * frame. It is the slowest drag there is (docs/design/core-design.md, 3.4), so what it says is the worst to expect.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import { createCurvesDrawer, type SpawnCurvesWorker } from './drawer';

/** The outline's widest point on the rail, `by` cm further out. */
export function widened(b: CurvesBoard, by: number): CurvesBoard {
  const { points } = b.outline;
  const most = Math.max(...points.map((p) => p.out));
  return {
    ...b,
    outline: {
      ...b.outline,
      points: points.map((p) => (p.out === most ? { ...p, out: p.out + by } : p)),
    },
  };
}

/** Times from a move of the hand to the new shape, ms: the usual one, and the one 99 in 100 keep to. */
export interface DragTimes {
  readonly usual: number;
  readonly slow: number;
  readonly steps: number;
}

export function timesOf(ages: readonly number[]): DragTimes | null {
  if (ages.length === 0) return null;
  const up = [...ages].sort((a, b) => a - b);
  const at = (share: number): number => up[Math.min(up.length - 1, Math.floor(share * up.length))]!;
  return { usual: at(0.5), slow: at(0.99), steps: up.length };
}

const PULL = 2;
const MOVES = 90;

/** Drags `board`, drawing nothing on the page. The first times are a cold start's and are left out. */
export function timeThisComputer(
  board: CurvesBoard,
  spawn: SpawnCurvesWorker,
  frame: () => Promise<unknown> = () => new Promise((done) => requestAnimationFrame(done)),
): Promise<DragTimes | null> {
  return new Promise((resolve, reject) => {
    const ages: number[] = [];
    const drawer = createCurvesDrawer(
      spawn,
      ({ step, since }) => {
        if (!step.done) ages.push(performance.now() - since);
        else if (ages.length === 0) void drag();
        else {
          drawer.close();
          resolve(timesOf(ages.slice(ages.length >> 3)));
        }
      },
      (message) => {
        drawer.close();
        reject(new Error(message));
      },
    );
    const drag = async (): Promise<void> => {
      for (let i = 1; i <= MOVES; i++) {
        await frame();
        drawer.draw({ board: widened(board, (PULL * i) / MOVES), done: false });
      }
      await frame();
      drawer.draw({ board, done: true });
    };
    drawer.draw({ board, done: true });
  });
}
