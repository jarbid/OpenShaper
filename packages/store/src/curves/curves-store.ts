// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The store of the board of curves, the document of the new engine (docs/design/core-design.md, 2). It holds the board,
 * its undo history, and what the engine said of an edit it refused.
 *
 * The engine answers later than the edit, and from a worker. A board it refuses is taken back to the one before the
 * edit, and the edit leaves no step: `refuse` names the board it is about, so an answer that comes when another board
 * is already there changes nothing.
 */
import type { CurvePoint, CurvesBoard } from '@openshaper/board2/core';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { createHistory, type HistoryFields } from '../history';
import { moveDeckPoint, moveRockerPoint, type ReadCurve } from './edits';

export interface CurvesHistoryEntry {
  readonly board: CurvesBoard;
  readonly name: string;
  readonly label: string;
}

export interface CurvesState extends HistoryFields<CurvesHistoryEntry> {
  readonly board: CurvesBoard;
  /** What the board started from. */
  readonly name: string;
  /** Why the last edit was taken back, until the next one. */
  readonly refusal: string | null;
  /** Another board in place of this one: a step like any other, so what was drawn is an undo away. */
  open(name: string, board: CurvesBoard): void;
  /** Move a point, the first being 0 at the tail. In a drag every call starts from the board the drag began with. */
  moveRocker(i: number, to: CurvePoint): void;
  moveDeck(i: number, height: number): void;
  beginEdit(): void;
  endEdit(): void;
  undo(): void;
  redo(): void;
  /** The engine refuses `board`. */
  refuse(board: CurvesBoard, why: string): void;
}

export type CurvesStore = StoreApi<CurvesState>;

export function createCurvesStore(
  first: { readonly name: string; readonly board: CurvesBoard },
  read: ReadCurve,
): CurvesStore {
  return createStore<CurvesState>((set, get) => {
    const history = createHistory<CurvesState, CurvesHistoryEntry>(get, (patch) => set(patch), {
      snapshot: ({ board, name }, label) => ({ board, name, label }),
      restore: (_, { board, name }) => ({ board, name, refusal: null }),
    });
    let origin: CurvesBoard | null = null;
    const edit = (change: (from: CurvesBoard) => CurvesBoard, label: string): void => {
      const { board, editing } = get();
      const next = change((editing ? origin : null) ?? board);
      if (next !== board) history.commit({ board: next, refusal: null }, label);
    };
    return {
      ...first,
      refusal: null,
      past: [],
      future: [],
      editing: false,
      open: (name, board) => history.commit({ name, board, refusal: null }, `Open ${name}`),
      moveRocker: (i, to) => edit((b) => moveRockerPoint(b, i, to, read), 'Move rocker point'),
      moveDeck: (i, height) => edit((b) => moveDeckPoint(b, i, height), 'Move deck point'),
      beginEdit: () => {
        if (!get().editing) origin = get().board;
        history.beginEdit();
      },
      endEdit: () => {
        origin = null;
        history.endEdit();
      },
      undo: () => history.undo(),
      redo: () => history.redo(),
      refuse: (board, why) => {
        const { board: now, past, editing } = get();
        // a drag that goes on is judged when it ends
        if (now !== board || editing) return;
        const before = past.at(-1);
        set({
          refusal: why,
          ...(before && {
            board: before.board,
            name: before.name,
            past: past.slice(0, -1),
            future: [],
          }),
        });
      },
    };
  });
}
