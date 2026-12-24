// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: one of today's rails boards as stored curves, so that the engine of the stored curves can be tried
 * on boards we know (docs/design/core-design.md, 3.4). Every curve gets its points one at a time, where it is
 * farthest off, until it is within a tolerance.
 *
 * It is not the app's one-time conversion: that one, with its report and fairer curves, is a later step
 * (docs/design/engine-requirements.md, 2). Bottom features and the rail's two edge angles are left out, so the
 * board has no hard edge.
 */
import { createScratch, curveEvalInto } from '@openshaper/geom';
import { chainEval, compileChain } from '../../chain';
import { sectionOf } from '../../clean/source';
import { alongBoard, planThrough, readerOf } from '../../core/curve';
import { lineWidthOf } from '../../core/line-width';
import { planOf } from '../../core/outline';
import type {
  CurvePoints,
  CurvesBoard,
  OutlineCurve,
  OutlinePart,
  OutlinePoint,
  RailCurves,
} from '../../core/types';
import { RAIL_LIMITS } from '../../defaults';
import type { RailsBoard } from '../../trim/board';
import { railsAlong } from '../../trim/keys';

type XY = readonly [x: number, y: number];

/** How far a curve may be from the board's own, cm: 0.3 mm. */
export const CURVE_KEPT = 0.03;
/** The rail's plain numbers (0 to 1) are kept this near. */
const SHAPE_KEPT = 0.01;
/** The lines beside the centre, as shares of the line width. */
const SHARES = [0.5, 0.75, 0.9] as const;
/** Nearer an end than this, cm, the lines run on straight: the board is too narrow there to have one. */
const TIP = 2;
/** How many places a curve along the board is compared at, closer together at the ends. */
const ALONG = 1500;
/** The same for the outline: places on the board's own between two knots, and steps of the new piece's polyline. */
const PER_KNOT = 200;
const STEPS = 600;

const ascending = (s: ReadonlySet<number>): number[] => [...s].sort((a, b) => a - b);

/**
 * Points of `f` whose curve is within `kept` of it, at least `apart` cm from each other. With `range`, a curve
 * that leaves it between two points gets one there as well. `size`: what one of `f` is on the board there, cm.
 */
function pointsOf(
  f: (x: number) => number,
  length: number,
  kept: number,
  apart: number,
  range: readonly [number, number] = [-Infinity, Infinity],
  size: (x: number) => number = () => 1,
): CurvePoints {
  const X = Array.from(
    { length: ALONG + 1 },
    (_, i) => 0.5 * length * (1 - Math.cos((Math.PI * i) / ALONG)),
  );
  const Y = X.map(f);
  const third = (k: number): number => X.findIndex((x) => x >= (k * length) / 3);
  const picked = new Set([0, third(1), third(2), ALONG]);
  const d = new Float64Array(3);
  for (;;) {
    const at = ascending(picked);
    const points = at.map((i) => [i === ALONG ? 1 : X[i]! / length, Y[i]!] as const);
    const read = readerOf(alongBoard(points, length));
    let [worst, next] = [0, -1];
    X.forEach((x, i) => {
      read(x, d);
      const past = Math.max(range[0] - d[0]!, d[0]! - range[1], 0);
      const e = Math.max(size(x) * Math.abs(d[0]! - Y[i]!) - kept, past);
      if (e > worst && at.every((j) => Math.abs(X[j]! - x) > apart)) [worst, next] = [e, i];
    });
    if (next < 0) return points;
    picked.add(next);
  }
}

/** The distance from a place to a polyline. */
function distanceTo(line: readonly XY[], [x, y]: XY): number {
  let least = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!;
    const [dx, dy] = [line[i]![0] - ax, line[i]![1] - ay];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2);
  }
  return Math.sqrt(least);
}

/** Points of one smooth piece of the outline, given densely. Two are enough for a straight line. */
function piecePoints(
  dense: readonly XY[],
  square: readonly [boolean, boolean],
  kept: number,
): XY[] {
  const last = dense.length - 1;
  const run = [0];
  for (let i = 1; i <= last; i++)
    run.push(
      run[i - 1]! + Math.hypot(dense[i]![0] - dense[i - 1]![0], dense[i]![1] - dense[i - 1]![1]),
    );
  const third = (k: number): number => run.findIndex((r) => r >= (k * run[last]!) / 3);
  const straight = dense.every((p) => distanceTo([dense[0]!, dense[last]!], p) < kept / 100);
  const picked = new Set(straight ? [0, last] : [0, third(1), third(2), last]);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 0 });
  const d = new Float64Array(2);
  for (;;) {
    const points = ascending(picked).map((i) => dense[i]!);
    const c = planThrough(points, square);
    const line = Array.from({ length: STEPS + 1 }, (_, i): XY => {
      curveEvalInto(c, (c.basis.domain[1] * i) / STEPS, 0, d, 0, sc);
      return [d[0]!, d[1]!];
    });
    let [worst, next] = [kept, -1];
    dense.forEach((p, i) => {
      const e = distanceTo(line, p);
      if (e > worst && !picked.has(i)) [worst, next] = [e, i];
    });
    if (next < 0) return points;
    picked.add(next);
  }
}

/** The plus side's outline: a smooth piece from each corner knot to the next, the longest one the rail. */
function outlineOf(board: RailsBoard, length: number, kept: number): OutlineCurve {
  const chain = compileChain(board.outline.plus);
  const { knots } = board.outline.plus;
  const cuts = [
    0,
    ...knots.flatMap((k, i) => (i > 0 && i < knots.length - 1 && !k.smooth ? [i] : [])),
    chain.segments,
  ];
  const d = new Float64Array(2);
  const dense = cuts.slice(1).map((to, k) => {
    const [from, n] = [cuts[k]!, PER_KNOT * (to - cuts[k]!)];
    return Array.from({ length: n + 1 }, (_, i): XY => {
      chainEval(chain, from + (to - from) * (0.5 - 0.5 * Math.cos((Math.PI * i) / n)), 0, d, 0);
      return [d[0]!, d[1]!];
    });
  });
  /** Whether the outline leaves the stringer squarely at an end. */
  const squareAt = (piece: readonly XY[], end: number, near: number): boolean => {
    const [a, b] = [piece.at(end)!, piece.at(near)!];
    return Math.abs(a[0] - b[0]) < 0.03 * Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  const [tail, nose] = [squareAt(dense[0]!, 0, 3), squareAt(dense.at(-1)!, -1, -4)];
  const pieces = dense.map((piece, i) =>
    piecePoints(piece, [i === 0 && tail, i === dense.length - 1 && nose], kept),
  );
  const sizes = dense.map((p) =>
    p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i]![0], q[1] - p[i]![1]), 0),
  );
  const rail = sizes.indexOf(Math.max(...sizes));
  const points = pieces.flatMap((piece, i): OutlinePoint[] =>
    piece.slice(i === 0 ? 0 : 1).map(([x, y], k, all) => {
      const corner = k === all.length - 1 ? board.corners.plus[i] : undefined;
      return { at: x / length, out: y, ...(corner === undefined ? {} : { corner }) };
    }),
  );
  const ends = { out: 0 };
  points[0] = { ...points[0]!, ...ends, ...(tail ? {} : { corner: board.corners.tail }) };
  points[points.length - 1] = {
    at: 1,
    ...ends,
    ...(nose ? {} : { corner: board.corners.nose }),
  };
  return {
    points,
    parts: pieces.map((_, i): OutlinePart => (i === rail ? 'rail' : i < rail ? 'tail' : 'nose')),
  };
}

/** A mirror board as stored curves, each within `kept` cm of the board's own. */
export function curvesFrom(board: RailsBoard, kept = CURVE_KEPT): CurvesBoard {
  const length = Math.max(...board.outline.plus.knots.map((k) => k.p[0]));
  const outline = outlineOf(board, length, kept);
  const lineWidth = lineWidthOf(planOf(outline, length).rails);
  const section = sectionOf({ ...board, features: [] }, 0, length);
  const laws = railsAlong(board.rails.plus);
  const w = new Float64Array(2);

  /** The panel's height, straight on past where the rail starts: beyond it the authored curve is not the board. */
  const heightAt = (which: 'deck' | 'bottom', x: number, y: number): number => {
    const half = section.width(x);
    const edge = Math.max(0.3 * half, half - (which === 'deck' ? laws.band(x) : laws.tuck(x)));
    if (y <= edge) return section.height(which, x, y);
    const [z, h] = [section.height(which, x, edge), 0.02 * edge];
    return z + ((z - section.height(which, x, edge - h)) / h) * (y - edge);
  };
  const thick = (x: number): number => section.deck(x) - section.rocker(x);
  /** How far the line at this share lies from the centre line: down for the deck, as a share of the thickness, and up for the bottom. */
  const lineOf = (which: 'deck' | 'bottom', share: number) => {
    const read = (x: number): number => {
      lineWidth(x, w);
      const rise = heightAt(which, x, share * w[0]!) - section.height(which, x, 0);
      return which === 'deck' ? -rise / thick(x) : rise;
    };
    const step = 0.5;
    const ends = [TIP, length - TIP].map((x) => read(x)) as [number, number];
    const slopes = [
      (read(TIP + step) - ends[0]) / step,
      (ends[1] - read(length - TIP - step)) / step,
    ] as const;
    return (x: number): number =>
      x < TIP
        ? ends[0] + slopes[0] * (x - TIP)
        : x > length - TIP
          ? ends[1] + slopes[1] * (x - length + TIP)
          : read(x);
  };
  const lines = (which: 'deck' | 'bottom') =>
    SHARES.map((share) => ({
      share,
      points: pointsOf(
        lineOf(which, share),
        length,
        kept,
        3,
        undefined,
        which === 'deck' ? thick : undefined,
      ),
    }));
  const rail = (name: keyof RailCurves, near: number): CurvePoints =>
    pointsOf(laws[name], length, near, 4, RAIL_LIMITS[name]);
  return {
    model: 'curves',
    length,
    outline,
    rocker: pointsOf(section.rocker, length, kept, 2),
    deck: pointsOf(section.deck, length, kept, 2),
    deckLines: lines('deck'),
    bottomLines: lines('bottom'),
    rail: {
      band: rail('band', kept),
      hardness: rail('hardness', SHAPE_KEPT),
      tuck: rail('tuck', kept),
      tuckShape: rail('tuckShape', SHAPE_KEPT),
      apex: rail('apex', SHAPE_KEPT),
    },
    edges: [],
  };
}
