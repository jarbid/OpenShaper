// SPDX-License-Identifier: GPL-3.0-or-later
/** How evenly a rail bends: what a usual width or tail has to leave it as to be offered. */
import type { CurvesBoard } from '@openshaper/board2/core';
import type { CurveReader } from './edits';
import { withoutWings } from './wing-edits';

/** The steps a rail is looked along in for a lump, cm. */
const LOOK = 1;

/**
 * The most a rail's bend may go up and back down again between an end and its straightest place, 1/cm, for a usual width
 * or tail to be offered: a soft shoulder. More is a lump that shows.
 */
export const SOFT_BUMP = 2e-3;

/** The most the rail's bend goes back up on its way to its straightest place and back down again after it, and its least. */
export function railBends(
  { outline, length }: CurvesBoard,
  r: CurveReader,
): { bump: number; least: number } {
  const bends = r
    .outline(outline, length)
    .bends(LOOK)
    .flat()
    .map((p) => p.k);
  const least = Math.min(...bends);
  const rises = (run: readonly number[]): number => {
    let [low, most] = [Infinity, 0];
    for (const k of run) [low, most] = [Math.min(low, k), Math.max(most, k - low)];
    return most;
  };
  const i = bends.indexOf(least);
  return { bump: Math.max(rises(bends.slice(0, i + 1)), rises(bends.slice(i).reverse())), least };
}

/** The rail is nowhere hollow and has no lump that shows. */
export function evenRail(board: CurvesBoard, r: CurveReader): boolean {
  // a wing is a step that was asked for, and no lump
  const { bump, least } = railBends(withoutWings(board), r);
  return least > 0 && bump <= SOFT_BUMP;
}
