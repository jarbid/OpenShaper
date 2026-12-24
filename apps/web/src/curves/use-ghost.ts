// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board to compare with: a starting board or this one as it was opened. It has a worker of its own, so that the one
 * of the board on screen goes on solving each step from the step before.
 */
import type { CurvesStore } from '@openshaper/store/curves';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { CurvesBoard } from '@openshaper/board2/core';
import type { Numbers } from './BoardNumbers';
import { createCurvesDrawer, type CurvesDrawer, type SpawnCurvesWorker } from './drawer';
import { STARTERS } from './engine';
import type { CutView } from './use-curves-surface';

export const AS_OPENED = 'As it was opened';
export const COMPARE_WITH: readonly string[] = [AS_OPENED, ...STARTERS.map((s) => s.name)];

export interface Ghost {
  readonly name: string;
  readonly board: CurvesBoard;
  /** Both null until its worker has answered. */
  readonly numbers: Numbers | null;
  readonly cut: CutView | null;
}

export function useGhost(
  store: CurvesStore,
  /** One of {@link COMPARE_WITH}, or nothing. */
  choice: string,
  /** The board on screen as it was opened. */
  opened: CurvesBoard,
  /** Where the drawing on screen cuts its own board, 0 to 1, or null: it does not. */
  cutAt: number | null,
  spawn: SpawnCurvesWorker,
): Ghost | null {
  const board = choice === AS_OPENED ? opened : STARTERS.find((s) => s.name === choice)?.board;
  // cut as far from the tail as this board is, where the other reaches so far
  const length = useStore(store, (s) => s.board.length);
  const at = board && cutAt !== null ? (cutAt * length) / board.length : null;
  const [answer, setAnswer] = useState<{
    board: CurvesBoard;
    numbers: Numbers | null;
    cut: CutView | null;
  } | null>(null);
  const drawer = useRef<CurvesDrawer | null>(null);
  useEffect(() => {
    if (!board) return;
    const own = createCurvesDrawer(
      spawn,
      ({ step, shape, measured, cut }) =>
        setAnswer((was) => ({
          board: step.board,
          // a board that was only cut again is not measured again
          numbers: shape
            ? { ...shape, ...measured }
            : was?.board === step.board
              ? was.numbers
              : null,
          cut: cut && { ...cut, board: step.board },
        })),
      // the worker of the board on screen says so if the engine does not start
      () => {},
    );
    drawer.current = own;
    return () => {
      drawer.current = null;
      own.close();
    };
  }, [board, spawn]);
  useEffect(() => {
    if (board)
      drawer.current?.draw({ board, done: true, ...(at !== null && at <= 1 && { cut: at }) });
  }, [board, at, spawn]);
  return useMemo(() => {
    if (!board) return null;
    const got = answer?.board === board ? answer : null;
    return {
      name: choice,
      board,
      numbers: got?.numbers ?? null,
      cut: at !== null && at <= 1 ? (got?.cut ?? null) : null,
    };
  }, [choice, board, at, answer]);
}
