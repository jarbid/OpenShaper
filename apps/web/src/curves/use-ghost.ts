// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board to compare with: a starting board, one from a file, or this one as it was opened. It never becomes the board
 * on screen. It has a worker of its own, so that the one of the board on screen goes on solving each step from the step
 * before.
 */
import type { CurvesStore } from '@openshaper/store/curves';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { CurvesBoard } from '@openshaper/board2/core';
import { readBoardFrom } from './board-desk';
import type { Numbers } from './BoardNumbers';
import { createCurvesDrawer, type CurvesDrawer, type SpawnCurvesWorker } from './drawer';
import { STARTERS } from './engine';
import type { CutView } from './use-curves-surface';

export const AS_OPENED = 'As it was opened';
export const COMPARE_WITH: readonly string[] = [AS_OPENED, ...STARTERS.map((s) => s.name)];
/** The choice that is a board read from a file; no starting board has a name with a colon. */
export const FROM_FILE = 'file:';

export interface Compare {
  /** One of {@link COMPARE_WITH}, {@link FROM_FILE}, or nothing. */
  readonly choice: string;
  /** The board last read to compare with. */
  readonly file: { readonly name: string; readonly board: CurvesBoard } | null;
  /** Why the last file was not opened. */
  readonly said: string | null;
  readonly choose: (choice: string) => void;
  /** Reads a file, or the one a picker is to give; nothing is changed where the person thought better of it. */
  readonly open: (file: File | Promise<File | undefined>) => void;
}

export function useCompare(): Compare {
  const [state, setState] = useState<Pick<Compare, 'choice' | 'file' | 'said'>>({
    choice: '',
    file: null,
    said: null,
  });
  /** Counts the choices, so that a slow reading does not undo a newer one. */
  const made = useRef(0);
  const choose = useCallback((choice: string) => {
    made.current++;
    setState((s) => ({ ...s, choice, said: null }));
  }, []);
  const open = useCallback((file: File | Promise<File | undefined>) => {
    const mine = ++made.current;
    const put = (next: Partial<Compare>) =>
      made.current === mine && setState((s) => ({ ...s, said: null, ...next }));
    const read = async () => {
      const got = await file;
      if (!got) return;
      const board = await readBoardFrom(got, () => put({ said: 'Converting…' }));
      put(board.ok ? { choice: FROM_FILE, file: board } : { said: board.why });
    };
    read().catch(() => put({ said: 'The file could not be read.' }));
  }, []);
  return useMemo(() => ({ ...state, choose, open }), [state, choose, open]);
}

export interface Ghost {
  readonly name: string;
  readonly board: CurvesBoard;
  /** Both null until its worker has answered. */
  readonly numbers: Numbers | null;
  readonly cut: CutView | null;
}

export function useGhost(
  store: CurvesStore,
  { choice, file }: Compare,
  /** The board on screen as it was opened. */
  opened: CurvesBoard,
  /** Where the drawing on screen cuts its own board, 0 to 1, or null: it does not. */
  cutAt: number | null,
  spawn: SpawnCurvesWorker,
): Ghost | null {
  const named = STARTERS.find((s) => s.name === choice);
  const found = choice === AS_OPENED ? opened : named?.board;
  const board = choice === FROM_FILE ? file?.board : found;
  const name = choice === FROM_FILE ? file?.name : choice;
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
      name: name!,
      board,
      numbers: got?.numbers ?? null,
      cut: at !== null && at <= 1 ? (got?.cut ?? null) : null,
    };
  }, [name, board, at, answer]);
}
