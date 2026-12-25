// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The whole board in another size: a factor each for its length, its width and its thickness. With all three the same it
 * is the same board bigger or smaller, but for its fins.
 *
 * Places along the board are shares of its length and lines across it shares of its width, so the hard edges, the
 * contours, the lines, the rails' fullness and apex and the fins' places need nothing. In cm are:
 * - with the length: the rocker's heights, so that the curve of it stays;
 * - with the width: the outline, its corners' radii, the rails' band and tuck, the fins' inset, a fish's cut and how far in
 *   the edge of a cut starts;
 * - with the thickness: the deck's height over the rocker, the bottom's shape across and the contours' depths;
 * - with none: the fins themselves and their angles, for a fin is bought.
 */
import type { CurvePoints, CurvesBoard } from '@openshaper/board2/core';
import { THICKNESS_RANGE } from '../rocker-numbers';
import type { CurveReader } from './edits';
import { atWidth, boardWidth } from './outline-edits';
import { LENGTH_RANGE, WIDTH_RANGE } from './outline-numbers';
import { followFins } from './edge-edits';
import { keepCut } from './tail-edits';

export interface Resize {
  readonly length: number;
  readonly width: number;
  readonly thickness: number;
}

/** The sizes that can be asked for, cm: those of the screen's dials. */
export const RESIZE_RANGE = {
  length: LENGTH_RANGE,
  width: WIDTH_RANGE,
  thickness: THICKNESS_RANGE,
} as const;

const times = (points: CurvePoints, by: number): CurvePoints =>
  points.map(([at, value]) => [at, value * by] as const);

export function resizeBoard(board: CurvesBoard, by: Resize, r: CurveReader): CurvesBoard {
  const { length: fl, width: fw, thickness: ft } = by;
  if (![fl, fw, ft].every((f) => Number.isFinite(f) && f > 0)) return board;
  if (fl === 1 && fw === 1 && ft === 1) return board;
  const old = r.read(board.rocker, board.length);
  const { rail, contours, notch, fins } = board;
  const sized: CurvesBoard = {
    ...board,
    length: board.length * fl,
    outline: {
      ...board.outline,
      points: board.outline.points.map((p) =>
        p.corner === undefined ? p : { ...p, corner: p.corner * fw },
      ),
    },
    rocker: times(board.rocker, fl),
    deck: board.deck.map(([at, z]) => [at, fl * old(at) + ft * (z - old(at))] as const),
    bottomLines: board.bottomLines.map((l) => ({ ...l, points: times(l.points, ft) })),
    ...(contours && { contours: contours.map((c) => ({ ...c, depth: times(c.depth, ft) })) }),
    rail: { ...rail, band: times(rail.band, fw), tuck: times(rail.tuck, fw) },
    ...(notch && { notch: { ...notch, reach: [notch.reach[0] * fw, notch.reach[1] * fw] } }),
    ...(fins && {
      fins: { ...fins, fins: fins.fins.map((f) => ({ ...f, inset: f.inset * fw })) },
    }),
  };
  // the curve through points so much further out is not quite so much wider: they are spaced by their chords
  const wide = atWidth(sized, fw * boardWidth(board, r), r);
  return followFins(keepCut(board, wide));
}
