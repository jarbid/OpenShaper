// SPDX-License-Identifier: GPL-3.0-or-later
/** The side in hand of a board whose two differ, as the panels and the drawings read it. */
import type { CurvesBoard, Side } from '@openshaper/board2/core';
import type { CurvesStore, Sided } from '@openshaper/store/curves';
import { useMemo } from 'react';
import { useStore } from 'zustand';
import { differs, READER } from './engine';

/** The side whose numbers are shown: the left one stands for both. */
export const shownSide = (side: Sided): Side => (side === 'right' ? 'right' : 'left');

/** The board with that side's outline, rail and hard edges as its own; the board itself where the sides are one. */
export function halfOf(board: CurvesBoard, side: Sided): CurvesBoard {
  if (!differs(board)) return board;
  const { outline, rail, edges } = READER.sideOf(board, shownSide(side));
  return { ...board, outline, rail, edges };
}

/** `halfOf` of a board and the side in hand, the same object while neither changes. */
export function useHalfOf(store: CurvesStore, board: CurvesBoard): CurvesBoard {
  const side = useStore(store, (s) => s.side);
  return useMemo(() => halfOf(board, side), [board, side]);
}

export const useHalf = (store: CurvesStore): CurvesBoard =>
  useHalfOf(
    store,
    useStore(store, (s) => s.board),
  );
