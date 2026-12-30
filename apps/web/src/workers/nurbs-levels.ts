// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * How high each vertex of the board's mesh is over the centre line at its place along the board: the deck's side over the
 * deck's line on the stringer, the bottom's side over the finished bottom's there (the rocker, and what a concave lifts
 * it). Both lines are the surface's own on the stringer, and go on over the tips of a notched tail.
 */
import { CLEAN_FACE } from '@openshaper/board2/clean';
import type { CurvesBoard } from '@openshaper/board2/core';
import { READER } from '../curves/engine';

export function levelHeights(
  board: CurvesBoard,
  positions: Float32Array,
  /** The face of each vertex, as the mesh has them. */
  faces: Uint8Array,
): Float32Array {
  const { length } = board;
  const deck = READER.read(board.deck, length);
  const rocker = READER.read(board.rocker, length);
  const lift = READER.lift(board);
  return Float32Array.from(faces, (face, i) => {
    const t = Math.min(1, Math.max(0, positions[3 * i]! / length));
    // the rail's lower half is numbered past the faces themselves
    const under = face === CLEAN_FACE.bottom || face >= CLEAN_FACE.rail + CLEAN_FACE.tuck;
    return positions[3 * i + 2]! - (under ? rocker(t) + lift(t) : deck(t));
  });
}
