// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The handles of a step on the board in 3D: the places its drawing lets a hand pull, on the lines of the board that is on
 * screen. The dots go along lines read off its triangles, and a pull is the drawing's own edit.
 */
import type { CurvesBoard, HardEdge } from '@openshaper/board2/core';
import type { BoardSurface } from '@openshaper/render3d/looks';
import type { Outward, Pull, SurfaceHandle } from '@openshaper/render3d/surface-view';
import {
  contoursIn,
  edgeOr,
  moreEdges,
  tailEdge,
  type CurvesStore,
} from '@openshaper/store/curves';
import { INK } from './paper';
import { slideCut, tapeOf, type CutPart } from './section-view';
import type { CutView } from './use-curves-surface';

const UP: Outward = [0, 0, 1];
const DOWN: Outward = [0, 0, -1];
/** A vertex this near the middle lies on the stringer, cm: the panels have a column there. */
const ON_STRINGER = 1e-3;
/** A line that comes back this far toward the nose has turned, cm: at the nose itself its x trembles. */
const TURNED = 0.05;

const lineOf = (points: readonly (readonly [number, number, number])[]): Float32Array =>
  Float32Array.from(points.flat());

/** The line of the deck or the bottom along the stringer, tail to nose. */
export function stringerOf({ mesh }: BoardSurface, face: 1 | -1): Float32Array {
  const { positions: p, normals: n } = mesh;
  const found = new Map<number, readonly [number, number, number]>();
  for (let i = 0; i < p.length; i += 3)
    if (Math.abs(p[i + 1]!) < ON_STRINGER && face * n[i + 2]! > 0.5)
      found.set(p[i]!, [p[i]!, 0, p[i + 2]!]);
  return lineOf([...found.values()].sort((a, b) => a[0] - b[0]));
}

/**
 * The line where the deck or the bottom meets the rail on one side, 1 the left one, tail to nose: that band edge of the
 * seams. It runs from the nose and on round the tail's end or into a notch; the line stops where it turns.
 */
export function edgeLineOf(
  { seams }: BoardSurface,
  side: 1 | -1,
  seam: HardEdge['seam'] = 'bottom',
): Float32Array {
  if (!seams) return new Float32Array(0);
  // segments of two places each: the deck's edge then the tuck's, and of each the left side then the right
  const each = seams.bandEdges / 4;
  const first = (seam === 'deck' ? 0 : 2 * each) + (side === 1 ? 0 : each);
  const at = (segment: number, end: 0 | 1): [number, number, number] => {
    const i = 6 * segment + 3 * end;
    return [seams.positions[i]!, seams.positions[i + 1]!, seams.positions[i + 2]!];
  };
  const line = [at(first, 0)];
  for (let k = first; k < first + each; k++) {
    const [next, last] = [at(k, 1), line.at(-1)!];
    if (next[0] > last[0] + TURNED) break;
    // round the end of the nose it goes across the board for a while
    if (next[0] < last[0]) line.push(next);
  }
  return lineOf(line.reverse());
}

export function boardHandles(
  surface: BoardSurface,
  board: CurvesBoard,
  cut: CutView | null,
  part: CutPart,
  /** The chosen contour of the bottom, by its number in the board's list. */
  contour: number,
  /** The chosen one of the more hard lines, by its number among them. */
  chosenLine = 0,
  /** Where the sides differ, the one the tail edge's handles are on: 1 the left one. */
  only?: 1 | -1,
  /** The board with the lines of both sides, which the more hard lines are numbered on. */
  all = board,
): SurfaceHandle[] {
  const { length } = board;
  const handles: SurfaceHandle[] = [];
  const dot = (
    id: string,
    share: number,
    line: Float32Array,
    face: Outward,
    color: string = INK.line,
    grip?: SurfaceHandle['grip'],
  ): void => {
    if (line.length >= 6)
      handles.push({ id, x: share * length, color, line, faces: [face], ...(grip && { grip }) });
  };
  if (part === 'rail' && (tailEdge(board)?.hard ?? 0) > 0) {
    const [, , fade, end] = edgeOr(board).places;
    for (const side of only ? [only] : ([1, -1] as const)) {
      const line = edgeLineOf(surface, side);
      dot('edge-fade', fade, line, DOWN);
      dot('edge-end', end, line, DOWN);
    }
  }
  const more = part === 'rail' ? moreEdges(all)[chosenLine] : undefined;
  if (more) {
    const [start, full, fade, end] = more.places;
    const face = more.seam === 'deck' ? UP : DOWN;
    for (const side of [1, -1] as const) {
      if (more.side && side !== (more.side === 'left' ? 1 : -1)) continue;
      const line = edgeLineOf(surface, side, more.seam);
      dot('line-tail', full === 0 ? 0 : start, line, face);
      dot('line-nose', fade === 1 ? 1 : end, line, face);
    }
  }
  const c = part === 'bottom' ? contoursIn(board)[contour] : undefined;
  if (c) {
    const line = stringerOf(surface, -1);
    const [start, full, fade, end] = c.places;
    // one that runs off an end has a dot there, to pull it back in by, as on the drawing: channels have none there
    if (full === 0) {
      if (c.kind !== 'channels') dot('tail', 0, line, DOWN);
    } else {
      dot('start', start, line, DOWN);
      dot('full', full, line, DOWN);
    }
    if (fade === 1) dot('nose', 1, line, DOWN);
    else {
      dot('fade', fade, line, DOWN);
      dot('end', end, line, DOWN);
    }
  }
  const tape = cut && tapeOf(cut);
  if (tape) {
    const grip = { points: tape.positions, faces: tape.faces };
    // after the others, so that a dot wins over it
    dot('cut', cut.at, stringerOf(surface, 1), UP, INK.chosen, grip);
    dot('cut', cut.at, stringerOf(surface, -1), DOWN, INK.chosen);
  }
  return handles;
}

/** A pull of one of them that begins now. All of it is one step to undo. */
export function grabHandle(
  store: CurvesStore,
  id: string,
  part: CutPart,
  contour: number,
  onCut: (at: number) => void,
  chosenLine = 0,
): Pull {
  if (id === 'cut') {
    const { board } = store.getState();
    return { move: (x) => onCut(slideCut(board, part, x / board.length)), release: () => {} };
  }
  const s = store.getState();
  s.beginEdit();
  // what the pull does is settled here: one pulled back in from an end does not turn into another under the hand
  const move: Pull['move'] =
    id === 'line-tail' || id === 'line-nose'
      ? (x) => s.pullMoreEdge(chosenLine, id === 'line-tail' ? 'tail' : 'nose', x)
      : id === 'edge-fade' || id === 'edge-end'
        ? (x) => s.moveEdge(id === 'edge-fade' ? 'fade' : 'end', x)
        : id === 'tail' || id === 'nose'
          ? (x) => s.moveContourEnd(contour, id, x)
          : (x) => s.moveContour(contour, id as 'start' | 'full' | 'fade' | 'end', x);
  return { move, release: () => store.getState().editing && store.getState().endEdit() };
}
