// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual rails of a board of curves and its hard edge, as pure functions like those of `edits.ts`. */
import type { CurvePoints, CurvesBoard, HardEdge, RailCurves } from '@openshaper/board2/core';
import type { RailPresetId } from '../rail-choices';
import { hold, type CurveReader } from './edits';
import {
  EDGE_FADE,
  RAIL_CHOICES,
  RAIL_PLACES,
  USUAL_RAILS,
  usualEdgeEnd,
  type RailRow,
} from './rail-numbers';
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

/** The shortest fade a hand can make, cm. The engine takes half of that. */
const LEAST_FADE = 2;

/** The hard edge under the rail that starts at the tail, if there is a record of one. */
export const tailEdge = ({ edges }: CurvesBoard): HardEdge | undefined =>
  edges.find((e) => e.seam === 'bottom' && e.places[0] === 0 && e.places[1] === 0);

/** Where the front fins end, cm from the tail: the front of the forwardmost pair's base. Null with no pair. */
function frontFins({ fins, length }: CurvesBoard): number | null {
  const ends = (fins?.fins ?? [])
    .filter((f) => f.where === 'pair')
    .map((f) => f.at * length + f.base);
  return ends.length ? Math.max(...ends) : null;
}

/** An edge's places when it fades from `x` cm on, over the usual length. */
function fadingFrom(x: number, length: number): HardEdge['places'] {
  const fade = hold(x / length, { min: 0, max: 1 - LEAST_FADE / length });
  return [0, 0, fade, Math.min(1, fade + EDGE_FADE / length)];
}

/** The board's tail edge, or the usual one, which is as hard as nothing until it is made hard. */
export function edgeOr(board: CurvesBoard): HardEdge {
  const { length } = board;
  return (
    tailEdge(board) ?? {
      seam: 'bottom',
      hard: 0,
      places: fadingFrom(frontFins(board) ?? usualEdgeEnd(length), length),
      follows: 'fins',
    }
  );
}

/**
 * The board with a tail edge that follows the fins faded from the front fins. An edge a hand has moved stays, and so does
 * one on a board with no pair of fins.
 */
export function followFins(board: CurvesBoard): CurvesBoard {
  const edge = tailEdge(board);
  const front = frontFins(board);
  if (edge?.follows !== 'fins' || front === null) return board;
  const places = fadingFrom(front, board.length);
  return places.every((p, i) => p === edge.places[i])
    ? board
    : withEdge(board, { ...edge, places });
}

const withEdge = (board: CurvesBoard, edge: HardEdge): CurvesBoard => {
  const was = tailEdge(board);
  return {
    ...board,
    edges: was ? board.edges.map((e) => (e === was ? edge : e)) : [...board.edges, edge],
  };
};

/** The board with its tail edge as hard as `hard`, 0 to 1. At 0 where it fades is kept, for when it is wanted again. */
export function setEdgeHard(board: CurvesBoard, hard: number): CurvesBoard {
  if (!Number.isFinite(hard)) return board;
  const edge = edgeOr(board);
  const to = hold(hard, { min: 0, max: 1 });
  return to === edge.hard ? board : withEdge(board, { ...edge, hard: to });
}

/** The two places of the tail edge that are taken hold of: where it begins to fade, and where it is gone. */
export type EdgeEnd = 'fade' | 'end';

/** The board with one of them `x` cm from the tail, or as near as the other lets it. */
export function moveEdge(board: CurvesBoard, which: EdgeEnd, x: number): CurvesBoard {
  if (!Number.isFinite(x)) return board;
  const edge = edgeOr(board);
  const [start, full, fade, end] = edge.places;
  const room = LEAST_FADE / board.length;
  const at = x / board.length;
  const places: HardEdge['places'] =
    which === 'fade'
      ? [start, full, hold(at, { min: full, max: Math.max(full, end - room) }), end]
      : [start, full, fade, hold(at, { min: Math.min(1, fade + room), max: 1 })];
  if (places.every((p, i) => p === edge.places[i])) return board;
  // a hand on an end of it ends its following the fins
  const { follows: _, ...own } = edge;
  return withEdge(board, { ...own, places });
}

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
  // an edge anywhere else is the shaper's own
  if (board.edges.some((e) => e !== edge && e.hard > 0)) return { id: null, usual: false };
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
    usual:
      known !== null &&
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
