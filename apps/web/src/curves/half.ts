// SPDX-License-Identifier: GPL-3.0-or-later
/** The side in hand of a board whose two differ, as the panels and the drawings read it. */
import type { CurvesBoard, Side } from '@openshaper/board2/core';
import type { CurvesStore, Sided } from '@openshaper/store/curves';
import type { CutView } from './use-curves-surface';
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

/**
 * A cut of a board whose sides differ, as the side in hand has it: its half, with its board, and the other half across
 * the stringer. The cut itself where the sides are one.
 */
export function cutFor(cut: CutView, side: Sided): CutView {
  if (!differs(cut.board)) return cut;
  const view = (of: Side): CutView => {
    // its contours too: a double concave may be on one side only
    const { contours } = READER.sideOf(cut.board, of);
    const board = { ...halfOf(cut.board, of), ...(contours && { contours }) };
    const { right, ...left } = cut;
    return { ...left, ...(of === 'right' && right), board };
  };
  const hand = shownSide(side);
  const across = view(hand === 'left' ? 'right' : 'left');
  return { ...view(hand), across, mirrored: hand === 'right' };
}
