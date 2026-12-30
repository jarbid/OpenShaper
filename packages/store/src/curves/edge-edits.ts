// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The hard lines of a board of curves, as pure functions like those of `edits.ts`: the hard edge under the tail, and the
 * more lines a shaper puts anywhere on the rail, under it or where it meets the deck. A line of the second kind is known by
 * its number among those (`moreEdges`), so that the tail edge coming and going shifts nothing. Two lines of one seam on one
 * side never lie over each other. A tail edge that is not hard is a record the shaper cannot see: it gives way.
 */
import type { CurvesBoard, HardEdge, Places } from '@openshaper/board2/core';
import { hold } from './edits';
import { movePlace, pullEnd, type PlaceName, type PlaceRules, type PlacesEnd } from './places';
import { EDGE_FADE, usualEdgeEnd } from './rail-numbers';

/** The shortest fade a hand can make, cm. The engine takes half of that. */
const LEAST_FADE = 2;

/** A line under the rail that starts at the tail is a tail edge: no other goes there. */
const atTail = (e: HardEdge): boolean =>
  e.seam === 'bottom' && e.places[0] === 0 && e.places[1] === 0;

/** The hard edge under the rail that starts at the tail, if there is a record of one. */
export const tailEdge = ({ edges }: CurvesBoard): HardEdge | undefined => edges.find(atTail);

/** The hard lines besides the tail edge, or the two sides' tail edges. */
export const moreEdges = ({ edges }: CurvesBoard): readonly HardEdge[] =>
  edges.filter((e) => !atTail(e));

/** Whether two lines can meet: one without a side is on both. */
const sharing = (a: Pick<HardEdge, 'seam' | 'side'>, b: Pick<HardEdge, 'seam' | 'side'>): boolean =>
  a.seam === b.seam && (!a.side || !b.side || a.side === b.side);

/** Whether they lie over each other. */
const over = (a: Places, b: Places): boolean => a[0] < b[3] && b[0] < a[3];

const middle = ([from, , , to]: Places): number => from + to;

/**
 * The shares of the length that `edge`, where it now is, has between its neighbours. A tail edge that is not hard is none:
 * it gives way.
 */
function roomBeside(board: CurvesBoard, edge: HardEdge): [number, number] {
  const tail = tailEdge(board);
  let [low, high] = [0, 1];
  for (const n of board.edges) {
    if (n === edge || !sharing(n, edge) || (n === tail && !(n.hard > 0))) continue;
    if (middle(n.places) < middle(edge.places)) low = Math.max(low, n.places[3]);
    else high = Math.min(high, n.places[0]);
  }
  return [low, high];
}

/** Where the front fins end, cm from the tail: the front of the forwardmost pair's base. Null with no pair. */
function frontFins({ fins, length }: CurvesBoard): number | null {
  const ends = (fins?.fins ?? [])
    .filter((f) => f.where !== 'centre')
    .map((f) => f.at * length + f.base);
  return ends.length ? Math.max(...ends) : null;
}

/** A tail edge's places when it fades from `x` cm on, over the usual length. */
function fadingFrom(x: number, length: number): Places {
  const fade = hold(x / length, { min: 0, max: 1 - LEAST_FADE / length });
  return [0, 0, fade, Math.min(1, fade + EDGE_FADE / length)];
}

/** Where the next line begins that the tail edge could run into, as a share. */
function nextStart(board: CurvesBoard, edge: HardEdge): number {
  const tail = tailEdge(board);
  const lines = board.edges.filter((n) => n !== tail && sharing(n, edge));
  return Math.min(1, ...lines.map((n) => n.places[0]));
}

/** The places of a tail edge held in front of the next line, or null where that leaves it no room. */
function heldTail(board: CurvesBoard, edge: HardEdge): Places | null {
  const next = nextStart(board, edge);
  const [, , fade, end] = edge.places;
  if (end <= next) return edge.places;
  const room = LEAST_FADE / board.length;
  return next < room ? null : [0, 0, Math.min(fade, next - room), next];
}

/** The board's tail edge, or the usual one, which is as hard as nothing until it is made hard. */
export function edgeOr(board: CurvesBoard): HardEdge {
  const { length } = board;
  const was = tailEdge(board);
  if (was) return was;
  const usual: HardEdge = {
    seam: 'bottom',
    hard: 0,
    places: fadingFrom(frontFins(board) ?? usualEdgeEnd(length), length),
    follows: 'fins',
  };
  return { ...usual, places: heldTail(board, usual) ?? usual.places };
}

const withEdge = (board: CurvesBoard, edge: HardEdge): CurvesBoard => {
  const was = tailEdge(board);
  return {
    ...board,
    edges: was ? board.edges.map((e) => (e === was ? edge : e)) : [...board.edges, edge],
  };
};

/**
 * The board with a tail edge that follows the fins faded from the front fins, or as near as the next line lets it. An edge a
 * hand has moved stays, and so does one on a board with no pair of fins.
 */
export function followFins(board: CurvesBoard): CurvesBoard {
  const edge = tailEdge(board);
  const front = frontFins(board);
  if (edge?.follows !== 'fins' || front === null) return board;
  const places = heldTail(board, { ...edge, places: fadingFrom(front, board.length) });
  return !places || places.every((p, i) => p === edge.places[i])
    ? board
    : withEdge(board, { ...edge, places });
}

/** The board with its tail edge as hard as `hard`, 0 to 1. At 0 where it fades is kept, for when it is wanted again. */
export function setEdgeHard(board: CurvesBoard, hard: number): CurvesBoard {
  if (!Number.isFinite(hard)) return board;
  const edge = edgeOr(board);
  const to = hold(hard, { min: 0, max: 1 });
  const places = heldTail(board, edge);
  return to === edge.hard || !places ? board : withEdge(board, { ...edge, hard: to, places });
}

/** The two places of the tail edge that are taken hold of: where it begins to fade, and where it is gone. */
export type EdgeEnd = 'fade' | 'end';

/** The board with one of them `x` cm from the tail, or as near as the other and the next line let it. */
export function moveEdge(board: CurvesBoard, which: EdgeEnd, x: number): CurvesBoard {
  if (!Number.isFinite(x)) return board;
  const edge = edgeOr(board);
  const held = heldTail(board, edge);
  if (!held) return board;
  const [start, full, fade, end] = held;
  const room = LEAST_FADE / board.length;
  const next = nextStart(board, edge);
  const at = x / board.length;
  const places: Places =
    which === 'fade'
      ? [start, full, hold(at, { min: full, max: Math.max(full, end - room) }), end]
      : [start, full, fade, hold(at, { min: Math.min(next, fade + room), max: next })];
  if (places.every((p, i) => p === edge.places[i])) return board;
  // a hand on an end of it ends its following the fins
  const { follows: _, ...own } = edge;
  return withEdge(board, { ...own, places });
}

const INCH = 2.54;
/**
 * Where a line on the deck is usually gone, cm in from the tail and the nose, and how long it fades inside that. From a
 * forum builder's stepped deck (excerpt, seen in a search result only): "They blend together at about 1' from nose and
 * 6\" from tail points".
 */
const DECK_GONE = { tail: 6 * INCH, nose: 12 * INCH } as const;
const DECK_FADE = 6 * INCH;
/** The shortest free stretch that takes one more line, cm. */
const LEAST_STRETCH = 10;
/** Pulled this near to an end of the board, a line on the deck goes round it, and one under the rail round the nose, cm. */
const ROUND_WITHIN = 4;

/** The stretches of a seam that no line lies on, as shares. A tail edge that is not hard takes none. */
function freeStretches(board: CurvesBoard, seam: HardEdge['seam']): [number, number][] {
  const tail = tailEdge(board);
  const taken = board.edges
    .filter((e) => e.seam === seam && !(e === tail && !(e.hard > 0)))
    .map((e): [number, number] => [e.places[0], e.places[3]])
    .sort((a, b) => a[0] - b[0]);
  const free: [number, number][] = [];
  let from = 0;
  for (const [a, b] of [...taken, [1, 1] as [number, number]]) {
    if (a > from) free.push([from, a]);
    from = Math.max(from, b);
  }
  return free;
}

/**
 * Where one more line on a seam would lie: on a deck with none the usual stretch, else the middle half of the largest free
 * one. Null where no stretch of 10 cm is free.
 */
export function roomForEdge(board: CurvesBoard, seam: HardEdge['seam']): Places | null {
  const { length } = board;
  const [from, to] = freeStretches(board, seam).reduce(
    (most, s) => (s[1] - s[0] > most[1] - most[0] ? s : most),
    [0, 0],
  );
  const width = (to - from) * length;
  if (width < LEAST_STRETCH) return null;
  if (seam === 'deck' && !board.edges.some((e) => e.seam === 'deck')) {
    const [a, b] = [DECK_GONE.tail, length - DECK_GONE.nose];
    if (b - a >= 2 * DECK_FADE)
      return [a, a + DECK_FADE, b - DECK_FADE, b].map((x) => x / length) as unknown as Places;
  }
  const [a, b] = [from * length + width / 4, to * length - width / 4];
  const fade = Math.min(EDGE_FADE, width / 4);
  // at a quarter of the stretch the two fades meet: rounding may not put them past each other
  return [a, a + fade, Math.max(a + fade, b - fade), b].map((x) => x / length) as unknown as Places;
}

/** The board without a tail edge that is not hard and that `edge` lies over. */
function givenWay(board: CurvesBoard, edge: HardEdge): readonly HardEdge[] {
  const tail = tailEdge(board);
  return tail && !(tail.hard > 0) && sharing(tail, edge) && over(tail.places, edge.places)
    ? board.edges.filter((e) => e !== tail)
    : board.edges;
}

/** The board with one more hard line on a seam, on both sides. The board itself where there is no room. */
export function addEdge(board: CurvesBoard, seam: HardEdge['seam']): CurvesBoard {
  const places = roomForEdge(board, seam);
  if (!places) return board;
  const edge: HardEdge = { seam, hard: 1, places };
  return { ...board, edges: [...givenWay(board, edge), edge] };
}

/** The board without its more line `i`. */
export function removeMoreEdge(board: CurvesBoard, i: number): CurvesBoard {
  const edge = moreEdges(board)[i];
  return edge ? { ...board, edges: board.edges.filter((e) => e !== edge) } : board;
}

/** The board with more line `i` as `change` makes it. The board itself where there is none, or nothing changes. */
function withMore(board: CurvesBoard, i: number, change: (e: HardEdge) => HardEdge): CurvesBoard {
  const was = moreEdges(board)[i];
  if (!was) return board;
  const next = change(was);
  if (next.hard === was.hard && next.places.every((p, k) => p === was.places[k])) return board;
  return { ...board, edges: givenWay(board, next).map((e) => (e === was ? next : e)) };
}

/** The board with more line `i` as hard as `hard`, 0 to 1. */
export function setMoreEdgeHard(board: CurvesBoard, i: number, hard: number): CurvesBoard {
  if (!Number.isFinite(hard)) return board;
  return withMore(board, i, (e) => ({ ...e, hard: hold(hard, { min: 0, max: 1 }) }));
}

const rules = (board: CurvesBoard, edge: HardEdge): PlaceRules => ({
  length: board.length,
  least: LEAST_FADE,
  room: roomBeside(board, edge),
});

/** The board with one of the places of more line `i` `x` cm from the tail, or as near as the others let it. */
export function moveMoreEdge(
  board: CurvesBoard,
  i: number,
  which: PlaceName,
  x: number,
): CurvesBoard {
  if (!Number.isFinite(x)) return board;
  return withMore(board, i, (e) => ({
    ...e,
    places: movePlace(e.places, which, x, rules(board, e)),
  }));
}

/** How long one comes in or fades that did not before, cm. */
const usualFade = (edge: HardEdge, length: number): number =>
  edge.seam === 'deck' ? DECK_FADE : Math.min(EDGE_FADE, length / 4);

/**
 * The board with an end of more line `i` pulled to `x` cm from the tail. On the deck an end pulled to the tail or the nose
 * goes round it; under the rail only the nose end does.
 */
export function pullMoreEdge(
  board: CurvesBoard,
  i: number,
  which: PlacesEnd,
  x: number,
): CurvesBoard {
  if (!Number.isFinite(x)) return board;
  return withMore(board, i, (e) => ({
    ...e,
    places: pullEnd(e.places, which, x, {
      ...rules(board, e),
      usual: usualFade(e, board.length) / board.length,
      off: { tail: e.seam === 'deck' ? ROUND_WITHIN : 0, nose: ROUND_WITHIN },
    }),
  }));
}

/**
 * The board with more line `i` going round the tail or the nose, or gone before it. The board itself where a neighbour is in
 * the way, and for the tail of a line under the rail.
 */
export function roundEnd(
  board: CurvesBoard,
  i: number,
  which: PlacesEnd,
  on: boolean,
): CurvesBoard {
  return withMore(board, i, (e) => {
    const [low, high] = roomBeside(board, e);
    const [start, full, fade, end] = e.places;
    const tail = which === 'tail';
    if (tail && e.seam === 'bottom') return e;
    if (on === (tail ? full === 0 : fade === 1)) return e;
    if (on) {
      if (tail) return low > 0 ? e : { ...e, places: [0, 0, fade, end] };
      return high < 1 ? e : { ...e, places: [start, full, 1, 1] };
    }
    const [least, long] = [LEAST_FADE / board.length, usualFade(e, board.length) / board.length];
    const gone = DECK_GONE[which] / board.length;
    if (tail) {
      const from = Math.max(0, Math.min(gone, end - 3 * least));
      const there = Math.min(from + long, end - 2 * least);
      return { ...e, places: [from, there, Math.max(there, fade), end] };
    }
    const to = Math.min(1, Math.max(1 - gone, start + 3 * least));
    const going = Math.max(to - long, start + 2 * least);
    return { ...e, places: [start, Math.min(going, full), going, to] };
  });
}
