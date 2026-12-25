// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual rails of a board of curves, as pure functions like those of `edits.ts`. */
import type { CurvePoints, CurvesBoard, HardEdge, RailCurves } from '@openshaper/board2/core';
import type { RailPresetId } from '../rail-choices';
import { edgeOr, moreEdges, tailEdge } from './edge-edits';
import type { CurveReader } from './edits';
import { RAIL_CHOICES, RAIL_PLACES, USUAL_RAILS, type RailRow } from './rail-numbers';
import { RAIL_NUMBERS, sectionValue, type RailNumber } from './section-edits';

const curveOf = (rows: readonly RailRow[], k: number): CurvePoints =>
  RAIL_PLACES.map((at, i) => [at, rows[i]![k]!] as const);
const usualCurves = (id: RailPresetId): RailCurves =>
  Object.fromEntries(
    RAIL_NUMBERS.map((name, k) => [name, curveOf(USUAL_RAILS[id].rows, k)]),
  ) as Record<RailNumber, CurvePoints>;

/** Two values of the rail's numbers this near are the same: a tenth of a millimetre, or a hundredth of its fullness. */
const SAME_RAIL = 0.01;

const sameCurves = (a: RailCurves, b: RailCurves, within: number): boolean =>
  RAIL_NUMBERS.every(
    (name) =>
      a[name].length === b[name].length &&
      a[name].every(
        ([at, v], i) => at === b[name][i]![0] && Math.abs(v - b[name][i]![1]) <= within,
      ),
  );

/** A widest point lower than this share of the rail's height is a down rail, lower than the second a 60/40: halfway between the rails. */
const DOWN_BELOW = 0.31;
const SOFT_BELOW = 0.45;
/** A rail as full as this or fuller is boxy: halfway between the 50/50 and the boxy rail. */
const BOXY_FROM = 0.6;
/** An edge this hard or harder is a hard tail. */
const HARD_FROM = 0.25;

export interface RailRead {
  /** What the rails are by the middle of the board and by their tail edge, or null where they are none of the usual ones. */
  readonly id: RailPresetId | null;
  /** They are that one from tail to nose, as hard as it is; where its edge fades is the shaper's. */
  readonly usual: boolean;
}

export function readRails(board: CurvesBoard, r: CurveReader): RailRead {
  const [apex, hardness] = (['apex', 'hardness'] as const).map((name) =>
    sectionValue(board, { part: 'rail', name }, 0.5, r),
  ) as [number, number];
  const edge = tailEdge(board);
  const kind =
    apex < DOWN_BELOW
      ? 'down'
      : apex < SOFT_BELOW
        ? '60-40'
        : hardness >= BOXY_FROM
          ? 'boxy'
          : '50-50';
  const hard = edge?.hard ?? 0;
  const id = `${kind}-${hard >= HARD_FROM ? 'hard' : 'soft'}`;
  const known = RAIL_CHOICES.find((c) => c.id === id)?.id ?? null;
  return {
    id: known,
    // more lines are the shaper's own: the name says what kind the rail is
    usual:
      known !== null &&
      moreEdges(board).length === 0 &&
      sameCurves(board.rail, usualCurves(known), SAME_RAIL) &&
      hard === (USUAL_RAILS[known].hardTail ? 1 : 0),
  };
}

/** The board with usual rails, its edge fading where it did. The board itself where it has just those already. */
export function setRails(board: CurvesBoard, id: RailPresetId): CurvesBoard {
  const edge: HardEdge = { ...edgeOr(board), hard: USUAL_RAILS[id].hardTail ? 1 : 0 };
  const rail = usualCurves(id);
  const same = board.edges.length === 1 && tailEdge(board)?.hard === edge.hard;
  if (same && sameCurves(board.rail, rail, 0)) return board;
  return { ...board, rail, edges: [edge] };
}
