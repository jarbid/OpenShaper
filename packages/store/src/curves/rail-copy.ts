// SPDX-License-Identifier: GPL-3.0-or-later
/** A rail copied off one board, to give to a place of a board or to all of it: that board or another. */
import type { CurvesBoard, HardEdge, RailCurves } from '@openshaper/board2/core';
import type { CurveReader } from './edits';
import { followFins } from './edge-edits';
import { RAIL_NUMBERS, sectionValue, setSectionValue, type RailNumber } from './section-edits';

export interface CopiedRail {
  /** The board it was taken from, and where the numbers were read, cm from its tail. */
  readonly from: string;
  readonly x: number;
  readonly numbers: Readonly<Record<RailNumber, number>>;
  /** All of that board's rail, and its hard edges. */
  readonly rail: RailCurves;
  readonly edges: readonly HardEdge[];
}

export function copyRail(
  from: string,
  board: CurvesBoard,
  at: number,
  reader: Pick<CurveReader, 'read'>,
): CopiedRail {
  const numbers = Object.fromEntries(
    RAIL_NUMBERS.map((name) => [name, sectionValue(board, { part: 'rail', name }, at, reader)]),
  ) as Record<RailNumber, number>;
  return { from, x: at * board.length, numbers, rail: board.rail, edges: board.edges };
}

/** The board with the copied numbers where it is cut at `at`, each set as a typed number is. */
export const pasteRailAt = (
  board: CurvesBoard,
  { numbers }: CopiedRail,
  at: number,
  reader: Pick<CurveReader, 'read'>,
): CurvesBoard =>
  RAIL_NUMBERS.reduce(
    (b, name) => setSectionValue(b, { part: 'rail', name }, at, numbers[name], reader),
    board,
  );

/**
 * The board with all of the copied rail along its length, and its hard edges too if asked. Places are shares of the
 * length, so it fits a board of any length. An edge that follows the fins follows this board's.
 */
export function pasteWholeRail(
  board: CurvesBoard,
  { rail, edges }: CopiedRail,
  withEdges: boolean,
): CurvesBoard {
  const next = withEdges ? followFins({ ...board, rail, edges }) : { ...board, rail };
  // nothing new is no step to undo
  return JSON.stringify([next.rail, next.edges]) === JSON.stringify([board.rail, board.edges])
    ? board
    : next;
}
