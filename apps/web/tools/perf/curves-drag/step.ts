// SPDX-License-Identifier: GPL-3.0-or-later
/** One step of a drag as a worker does it: the board as it is now, solved from the step before, and its triangles. */
import { DRAG_DISPLAY, meshClean } from '@openshaper/board2/clean';
import type { CleanMesh } from '@openshaper/board2/clean';
import { buildCurves, draftCurves } from '@openshaper/board2/core';
import type { CurvesBoard, CurvesDraft } from '@openshaper/board2/core';

export interface Step {
  readonly board: CurvesBoard;
  /** The board is let go of: it is built afresh, checked and drawn in full. */
  readonly done: boolean;
}

export interface Drawn {
  readonly mesh: CleanMesh | null;
  /** Why it could not be built. */
  readonly refused: string | null;
  readonly solveMs: number;
  readonly meshMs: number;
}

let last: CurvesDraft | undefined;

export function draw({ board, done }: Step): Drawn {
  const t0 = performance.now();
  const r = done ? buildCurves(board) : draftCurves(board, last);
  const t1 = performance.now();
  if (!r.ok) return { mesh: null, refused: r.message, solveMs: t1 - t0, meshMs: 0 };
  last = r.value;
  const mesh = meshClean(r.value, done ? {} : { detail: DRAG_DISPLAY });
  return { mesh, refused: null, solveMs: t1 - t0, meshMs: performance.now() - t1 };
}

/** A fixed piece of work, about 10 ms of it, and how long it took: how fast and how even the thread it runs on is. */
export function spin(): number {
  const t = performance.now();
  let x = 0;
  for (let i = 0; i < 2e6; i++) x = (x * 31 + i) % 1000003;
  return performance.now() - t + (x < 0 ? 1 : 0);
}
