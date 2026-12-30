// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The more hard lines on the small outline, each where it is on the board: one on the deck in from the outline by the
 * rail's width there, one under the rail by the tuck. Heavy where it is fully there, faint where it comes in or goes.
 */
import type { CurvesBoard, HardEdge } from '@openshaper/board2/core';
import { moreEdges } from '@openshaper/store/curves';
import { stretchOf, type RailLine } from './ContourBands';
import type { Paper } from './CutPlan';
import { READER } from './engine';

/** How far in from the outline a line of a seam lies at a place along the board, 0 to 1, cm. */
export function insetOf(board: CurvesBoard, seam: HardEdge['seam']): (at: number) => number {
  const read = READER.read(board.rail[seam === 'deck' ? 'band' : 'tuck'], board.length);
  return (at) => Math.max(0, read(at));
}

export function EdgeLines({
  board,
  halves,
  hand,
  rail,
  paper,
  chosen,
}: {
  board: CurvesBoard;
  /** Each side's own board, the left first, and the one in hand. */
  halves: readonly [CurvesBoard, CurvesBoard];
  hand: CurvesBoard;
  rail: RailLine;
  paper: Paper;
  chosen: number;
}) {
  return moreEdges(board).map((edge, i) => {
    const of = edge.side ? halves[edge.side === 'left' ? 0 : 1] : hand;
    const inset = insetOf(of, edge.seam);
    const [start, full, fade, end] = edge.places;
    // one that goes round the tail runs across it, as far in as beside it
    const across = inset(0) / board.length;
    const spot = (at: number, out: number, side: 1 | -1) =>
      paper
        .at(at * board.length, side * Math.max(0, out - inset(at)))
        .map((v) => v.toFixed(1))
        .join(' ');
    const sides = ([1, -1] as const).filter(
      (s) => !edge.side || s === (edge.side === 'left' ? 1 : -1),
    );
    const path = (from: number, to: number): string => {
      const a = full === 0 ? Math.max(from, across) : from;
      if (!(to > a)) return '';
      const along = stretchOf(rail, a, to);
      const runs = sides.map((s) => `M${along.map(([at, out]) => spot(at, out, s)).join('L')}`);
      if (full === 0 && from === 0 && sides.length === 2)
        runs.push(`M${sides.map((s) => spot(a, along[0]![1], s)).join('L')}`);
      return runs.join('');
    };
    const wide = i === chosen ? 3 : 1.75;
    return (
      <g
        key={i}
        data-testid={`edge-line-${i}`}
        className={i === chosen ? 'text-primary' : 'text-muted-foreground'}
        stroke="currentColor"
      >
        <path d={path(start, end)} strokeWidth={wide} strokeOpacity={0.45} />
        <path d={path(full, fade)} strokeWidth={wide} />
      </g>
    );
  });
}
