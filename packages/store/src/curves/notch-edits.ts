// SPDX-License-Identifier: GPL-3.0-or-later
/** The edge of a cut into the tail, as pure functions like those of `edits.ts`. A tail that is not cut has none. */
import type { CurvesBoard, NotchEdge } from '@openshaper/board2/core';
import { hold, type CurveReader } from './edits';
import { NOTCH_SHAPE, NOTCH_WIDTH, usualNotch, type NotchPresetId } from './notch-numbers';
import { readTail } from './tail-edits';
import { STRAIGHT } from './tail-numbers';

/** The two places its width is stored for. */
export type NotchEnd = 'tips' | 'middle';
/** Its three shares. */
export type NotchShape = keyof typeof NOTCH_SHAPE;

/**
 * Whether the tail is cut inward up to its first corner, which is the engine's own rule: a swallow, a fish. The two cuts of
 * a bat have a corner in them, and take no edge.
 */
export function isCut({ outline: { points, parts }, length }: CurvesBoard): boolean {
  const i = points.findIndex((p, k) => k > 0 && p.corner !== undefined);
  if (parts[0] !== 'tail' || i < 0) return false;
  const deepest = Math.max(...points.slice(0, i).map((p) => p.at));
  return (deepest - points[i]!.at) * length >= STRAIGHT;
}

const usualOn = (board: CurvesBoard, id: Exclude<NotchPresetId, 'rail'>, r: CurveReader) =>
  usualNotch(id, readTail(board, r).id === 'fish' ? 'fish' : 'swallow');

/** The same to a tenth of a millimetre, or a hundredth of a share. */
const same = (a: NotchEdge, b: NotchEdge): boolean =>
  [
    ...a.reach.map((w, i) => w - b.reach[i]!),
    ...(Object.keys(NOTCH_SHAPE) as NotchShape[]).map((name) => a[name] - b[name]),
  ].every((off) => Math.abs(off) <= 0.01);

export interface NotchRead {
  readonly id: NotchPresetId;
  /** It is at that one's usual numbers for this tail. */
  readonly usual: boolean;
}

/** What the edge of the cut is, as the list names it, or null on a tail that is not cut. */
export function readNotch(board: CurvesBoard, r: CurveReader): NotchRead | null {
  if (!isCut(board)) return null;
  const { notch } = board;
  if (!notch) return { id: 'rail', usual: true };
  const [rolled, wide] = (['rolled', 'wide'] as const).map((id) => usualOn(board, id, r).reach[1]);
  const id =
    notch.line >= 0.5 ? 'bevel' : notch.reach[1] < (rolled! + wide!) / 2 ? 'rolled' : 'wide';
  return { id, usual: same(notch, usualOn(board, id, r)) };
}

/** The board without an edge of its own on its cut: the rail runs on round it. */
function withoutNotch({ notch: _, ...board }: CurvesBoard): CurvesBoard {
  return board;
}

/** The board with one of the usual edges. The board itself where it has just that already. */
export function setNotch(board: CurvesBoard, id: NotchPresetId, r: CurveReader): CurvesBoard {
  const now = readNotch(board, r);
  if (!now || (now.id === id && now.usual)) return board;
  return id === 'rail' ? withoutNotch(board) : { ...board, notch: usualOn(board, id, r) };
}

/** The board with the slope starting `width` cm in from the cut, beside its tips or where it is deepest. */
export function setNotchWidth(board: CurvesBoard, end: NotchEnd, width: number): CurvesBoard {
  const { notch } = board;
  if (!notch || !Number.isFinite(width)) return board;
  const [tips, middle] = notch.reach;
  const to = hold(width, NOTCH_WIDTH);
  const reach: NotchEdge['reach'] = end === 'tips' ? [to, middle] : [tips, to];
  return reach.every((w, i) => w === notch.reach[i])
    ? board
    : { ...board, notch: { ...notch, reach } };
}

/** The board with one of the edge's three shares at `value`. */
export function setNotchShape(board: CurvesBoard, name: NotchShape, value: number): CurvesBoard {
  const { notch } = board;
  if (!notch || !Number.isFinite(value)) return board;
  const to = hold(value, NOTCH_SHAPE[name]);
  return to === notch[name] ? board : { ...board, notch: { ...notch, [name]: to } };
}

/** The board as an edit left it, with no edge where neither side is cut any more. */
export function keepNotch(board: CurvesBoard): CurvesBoard {
  const other = board.right?.outline;
  if (!board.notch || isCut(board) || (other && isCut({ ...board, outline: other }))) return board;
  return withoutNotch(board);
}
