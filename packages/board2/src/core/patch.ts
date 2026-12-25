// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * One surface between four given edges (docs/design/core-design.md, 3.1). In plan it is spread between them as it is
 * asked to be, and its height is a cubic spline both ways through the exact heights where the stations of the two
 * directions cross. Each edge is a curve that the surface beyond it has too, and beside it this one lies in a given
 * plane.
 *
 * Its rows run across, from w = 0 to 1, and follow each other along u. No edge is taken to be like another one, but a
 * surface that goes over the stringer may have its second half as the mirror of its first.
 */
import {
  clampedBasis,
  controlPointsInto,
  createScratch,
  curveEvalInto,
  makeCurve,
  makeSurface,
  normalizeDomain,
  prepareInterpolation,
  refineKnots,
  surfaceEvalGridInto,
  surfaceEvalInto,
} from '@openshaper/geom';
import type {
  ClampedBasis,
  ClampedCurve,
  InterpolationSite,
  NurbsCurve,
  NurbsSurface,
} from '@openshaper/geom';
import { CURVES_BUDGET } from '../clean/budget';
import { breaksOf } from './curve';
import type { HeightAt } from './heights';
import { sameKnot } from './knots';

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 2 });
/** A place of a surface and its two directions, as {@link riseOn} reads them. */
const THERE = new Float64Array(9);

/** The average of three knots that control `i` stands at. */
export const mean = (b: ClampedBasis, i: number): number =>
  (b.knots[i + 1]! + b.knots[i + 2]! + b.knots[i + 3]!) / 3;

/** Control `i` of the curve `4 t (1 - t)`: 0 at both ends of [0, 1] and 1 in the middle. */
function bow(b: ClampedBasis, i: number): number {
  const [p, q, r] = [b.knots[i + 1]!, b.knots[i + 2]!, b.knots[i + 3]!];
  return (4 * (p + q + r - p * q - p * r - q * r)) / 3;
}

/** The width of its first span, or of its last. */
const endSpan = (b: ClampedBasis, end: 0 | 1): number =>
  end === 0 ? b.knots[4]! - b.knots[3]! : b.knots[b.count]! - b.knots[b.count - 1]!;

/** A surface's controls: x, y and z in turn, row by row. */
interface Net {
  readonly u: ClampedBasis;
  readonly v: ClampedBasis;
  readonly points: Float64Array;
}

/** What the plan of one row has besides its run from side to side. */
export interface PlanRow {
  /** How much of the shape of the first end is left there, and of the last. */
  readonly left: readonly [first: number, last: number];
  /** How far its middle bows out besides. */
  readonly bow: readonly [x: number, y: number];
}

/** One edge at each end of a direction, its controls on the net's own knots. */
type Edges = readonly [Float64Array, Float64Array];

/**
 * The plan between two sides (w = 0 and 1) and two ends (the first u and the last). A row runs evenly from side to
 * side. The edges have their heights already; inside them there are none yet.
 */
function planBetween(
  u: ClampedBasis,
  v: ClampedBasis,
  sides: Edges,
  ends: Edges,
  rows: readonly PlanRow[],
): Net {
  const [nu, nw] = [u.count, v.count];
  const points = new Float64Array(3 * nu * nw);
  for (let j = 0; j < nw; j++) {
    const w = mean(v, j);
    /** How far control `j` of an end lies off the straight line between the end's corners. */
    const off = (E: Float64Array, a: 0 | 1): number =>
      E[3 * j + a]! - (1 - w) * E[a]! - w * E[3 * (nw - 1) + a]!;
    const side = j === 0 ? sides[0] : j === nw - 1 ? sides[1] : null;
    for (const a of [0, 1, 2] as const) {
      points[3 * j + a] = ends[0][3 * j + a]!;
      points[3 * ((nu - 1) * nw + j) + a] = ends[1][3 * j + a]!;
      if (side) for (let i = 1; i < nu - 1; i++) points[3 * (i * nw + j) + a] = side[3 * i + a]!;
      if (side || a === 2) continue;
      const [first, last, middle] = [off(ends[0], a), off(ends[1], a), bow(v, j)];
      for (let i = 1; i < nu - 1; i++) {
        const [p, q] = [sides[0][3 * i + a]!, sides[1][3 * i + a]!];
        const row = rows[i]!;
        points[3 * (i * nw + j) + a] =
          0.5 * (p + q) +
          (1 - 2 * w) * (0.5 * (p - q)) +
          row.left[0] * first +
          row.left[1] * last +
          middle * row.bow[a];
      }
    }
  }
  return { u, v, points };
}

/** How a surface rises beside an edge, at the place t along it: over the plan direction (dx, dy). */
export type Rise = (t: number, dx: number, dy: number) => number;

/** How the tangent plane of `S` rises at (u, v) over the plan direction (dx, dy). */
export function riseOn(S: NurbsSurface, u: number, v: number, dx: number, dy: number): number {
  surfaceEvalInto(S, u, v, 1, THERE, 0, SCRATCH);
  const nx = THERE[4]! * THERE[8]! - THERE[5]! * THERE[7]!;
  const ny = THERE[5]! * THERE[6]! - THERE[3]! * THERE[8]!;
  const nz = THERE[3]! * THERE[7]! - THERE[4]! * THERE[6]!;
  return -(nx * dx + ny * dy) / nz;
}

/** A spline at one of its ends. */
type End = readonly [value: number, slope: number];

/** Splines on one set of knots, through values at `at` and with their value and their slope given at both ends. */
export interface Splines {
  readonly at: readonly number[];
  solve(first: End, values: readonly number[], last: End): Float64Array;
}

export function splinesOn(b: ClampedBasis): Splines {
  const at = Array.from({ length: b.count - 4 }, (_, i) => mean(b, i + 2));
  const [a, e] = b.domain;
  const sites: InterpolationSite[] = [
    { t: a, order: 0 },
    { t: a, order: 1 },
    ...at.map((t) => ({ t, order: 0 as const })),
    { t: e, order: 1 },
    { t: e, order: 0 },
  ];
  const it = prepareInterpolation(b, sites);
  return { at, solve: (first, values, last) => it.solve([...first, ...values, last[1], last[0]]) };
}

/**
 * Splines across a net whose second half is the mirror of its first: through values on that half alone, the last of
 * them on the stringer.
 */
function evenAcross(b: ClampedBasis): Splines {
  const { at, solve } = splinesOn(b);
  return {
    at: at.slice(0, (at.length + 1) / 2),
    solve([on, slope], values) {
      const c = solve([on, slope], [...values, ...values.slice(0, -1).reverse()], [on, -slope]);
      for (let j = 0; j < c.length / 2; j++) c[c.length - 1 - j] = c[j]!;
      return c;
    },
  };
}

/** Makes the second half of a net the mirror of its first, control by control, and puts its middle on the stringer. */
function mirror({ v, points }: Net): void {
  const last = v.count - 1;
  for (let row = 0; row < points.length; row += 3 * v.count)
    for (let j = 0; 2 * j <= last; j++) {
      const [a, b] = [row + 3 * j, row + 3 * (last - j)];
      points[b] = points[a]!;
      points[b + 1] = a === b ? 0 : -points[a + 1]!;
      points[b + 2] = points[a + 2]!;
    }
}

/** Fills in the heights beside one side of a net, w = 0 or 1. The net has those of its edges. */
function besideSide({ u, v, points }: Net, side: 0 | 1, rise: Rise): void {
  const surface = makeSurface({ u, v, points });
  const [nu, nw] = [u.count, v.count];
  const h = side === 0 ? endSpan(v, 0) : -endSpan(v, 1);
  /** Where the height of the control beside the side is, in row `i`. In the first and the last it is the ends' own. */
  const beside = (i: number): number => 3 * (i * nw + (side === 0 ? 1 : nw - 2)) + 2;
  const at = Array.from({ length: nu - 2 }, (_, i) => mean(u, i + 1));
  const [a, b] = u.domain;
  const it = prepareInterpolation(
    u,
    [a, ...at, b].map((t) => ({ t, order: 0 })),
  );
  const d = new Float64Array(9);
  const c = it.solve([
    points[beside(0)]!,
    ...at.map((t) => {
      surfaceEvalInto(surface, t, side, 1, d, 0, SCRATCH);
      return d[2]! + (h / 3) * rise(t, d[6]!, d[7]!);
    }),
    points[beside(nu - 1)]!,
  ]);
  for (let i = 1; i < nu - 1; i++) points[beside(i)] = c[i]!;
}

/**
 * Fills in the rest of the heights of a net that has those of its edges and those beside its two sides. `ends`: how it
 * rises beside its first row and its last. `across`: the splines that its rows are.
 */
function heightsBetween(
  { u, v, points }: Net,
  height: HeightAt,
  ends: readonly [Rise, Rise],
  across: Splines = splinesOn(v),
): void {
  const [nu, nw] = [u.count, v.count];
  const plan = makeSurface({ u, v, points });
  const along = splinesOn(u);
  const [hu0, hu1, hw0, hw1] = [endSpan(u, 0), endSpan(u, 1), endSpan(v, 0), endSpan(v, 1)];
  const z = (i: number, j: number): number => points[3 * (i * nw + j) + 2]!;
  const fill = (i: number, values: readonly number[]): void => {
    const c = across.solve([z(i, 0), (3 / hw0) * (z(i, 1) - z(i, 0))], values, [
      z(i, nw - 1),
      (3 / hw1) * (z(i, nw - 1) - z(i, nw - 2)),
    ]);
    for (let j = 2; j < nw - 2; j++) points[3 * (i * nw + j) + 2] = c[j]!;
  };
  const row = (i: number): ((w: number) => number) => {
    const c = makeCurve({
      dim: 1,
      basis: v,
      points: Float64Array.from({ length: nw }, (_, j) => z(i, j)),
    });
    const at = new Float64Array(1);
    return (w) => {
      curveEvalInto(c, w, 0, at, 0, SCRATCH);
      return at[0]!;
    };
  };

  // beside the two ends: in the plane there
  const d = new Float64Array(9);
  for (const end of [0, 1] as const) {
    const [edge, beside, h] = end === 0 ? [0, 1, hu0] : [nu - 1, nu - 2, -hu1];
    const at = row(edge);
    fill(
      beside,
      across.at.map((w) => {
        surfaceEvalInto(plan, u.domain[end], w, 1, d, 0, SCRATCH);
        return at(w) + (h / 3) * ends[end](w, d[3]!, d[4]!);
      }),
    );
  }

  // inside: the exact heights where the stations cross, first along u and then across
  const n = across.at.length;
  const crossings = new Float64Array(3 * along.at.length * n);
  surfaceEvalGridInto(
    plan,
    Float64Array.from(along.at),
    Float64Array.from(across.at),
    0,
    crossings,
    SCRATCH,
  );
  const [first, afterFirst, beforeLast, last] = [row(0), row(1), row(nu - 2), row(nu - 1)];
  const lines = across.at.map((w, k) => {
    const [a0, a1, b1, b0] = [first(w), afterFirst(w), beforeLast(w), last(w)];
    return along.solve(
      [a0, (3 / hu0) * (a1 - a0)],
      along.at.map((_, i) => {
        const at = 3 * (i * n + k);
        height(crossings[at]!, crossings[at + 1]!, d);
        return d[0]!;
      }),
      [b0, (3 / hu1) * (b0 - b1)],
    );
  });
  for (let i = 2; i < nu - 2; i++)
    fill(
      i,
      lines.map((c) => c[i]!),
    );
}

/** An edge of a surface: its controls on the surface's own knots, and how the surface beyond it rises. */
export interface Edge {
  readonly points: Float64Array;
  readonly rise: Rise;
}

/**
 * The surface between two sides (w = 0 and 1) and two ends (the first u and the last) through the exact heights. Without
 * a second side its second half is the mirror of its first.
 */
export function surfaceBetween(
  u: ClampedBasis,
  v: ClampedBasis,
  [side, other]: readonly [Edge, Edge?],
  ends: readonly [Edge, Edge],
  rows: readonly PlanRow[],
  height: HeightAt,
): NurbsSurface {
  const over = other?.points ?? side.points.map((q, k) => (k % 3 === 1 ? -q : q));
  const net = planBetween(u, v, [side.points, over], [ends[0].points, ends[1].points], rows);
  besideSide(net, 0, side.rise);
  if (other) besideSide(net, 1, other.rise);
  else mirror(net);
  const across = other ? splinesOn(v) : evenAcross(v);
  heightsBetween(net, height, [ends[0].rise, ends[1].rise], across);
  return makeSurface(net);
}

export function controlsOf(c: NurbsCurve<3>): Float64Array {
  const out = new Float64Array(3 * c.basis.count);
  controlPointsInto(c, out);
  return out;
}

/**
 * An end that goes over the stringer as one curve on w in [0, 1]: from the plus side to the stringer and on to its
 * mirror. `half` is a piece of the ring's edge, from the stringer out. The ring is level (x, z) and straight (y) at the
 * stringer, so the two halves meet there in one knot with continuous curvature.
 */
export function overStringer(half: ClampedCurve<3>): ClampedCurve<3> {
  const c = normalizeDomain(half);
  const p = controlsOf(c);
  const k = breaksOf(c.basis);
  const n = c.basis.count;
  const out = Array.from({ length: n - 2 }, (_, i) => [...p.subarray(3 * (i + 2), 3 * (i + 3))]);
  // the control on the stringer: the first piece's, read between its first knot and that knot's mirror
  const r = k[1]! / (k[2] ?? k[1]!);
  const on = (a: number): number => p[3 + a]! - r * (p[6 + a]! - p[3 + a]!);
  const inner = k.slice(1, -1);
  return makeCurve({
    dim: 3,
    basis: clampedBasis(3, [
      ...[0, 0, 0, 0],
      ...[...inner].reverse().map((q) => 0.5 * (1 - q)),
      0.5,
      ...inner.map((q) => 0.5 * (1 + q)),
      ...[1, 1, 1, 1],
    ]),
    points: [
      ...[...out].reverse(),
      [on(0), 0, on(2)],
      ...out.map(([x, y, z]) => [x!, -y!, z!]),
    ].flat(),
  });
}

/**
 * The knots across, 0 and 1 included: both ends' own, then the added ones where none is there already. `even`: the
 * second half is to be the mirror of the first.
 */
export function acrossKnots(
  ends: readonly ClampedCurve<3>[],
  added: readonly number[],
  even: boolean,
): number[] {
  const to = even ? 0.5 : 1;
  const half = [0, to];
  for (const w of [...ends.flatMap((c) => breaksOf(c.basis)), ...added])
    if (w < to && sameKnot(half, w) === undefined) half.push(w);
  half.sort((a, b) => a - b);
  if (!even) return half;
  return [
    ...half,
    ...half
      .slice(0, -1)
      .reverse()
      .map((w) => 1 - w),
  ];
}

/** An end's controls on the knots `ws`, its own among them to rounding. */
export function onKnots(c: ClampedCurve<3>, ws: readonly number[]): Float64Array {
  const nearest = (k: number): number =>
    ws.reduce((m, w) => (Math.abs(w - k) < Math.abs(m - k) ? w : m));
  const knots = Array.from(c.basis.knots, nearest);
  const own = new Set(knots);
  const same = makeCurve({ dim: 3, basis: clampedBasis(3, knots), points: controlsOf(c) });
  const more = ws.filter((w) => !own.has(w));
  return controlsOf(more.length > 0 ? refineKnots(same, more) : same);
}

/** Where a surface is off the exact shape by more than the budget. */
export interface Asked {
  /** The most it is off the exact heights, square to itself, cm. */
  readonly miss: number;
  /** The spans of its knots that ask to be halved, along the board and across it. */
  readonly along: Set<number>;
  readonly across: Set<number>;
}

/** The number of the span between the knots `k` that t is in. */
export function spanAt(k: readonly number[], t: number): number {
  let i = 0;
  while (i + 2 < k.length && t >= k[i + 1]!) i++;
  return i;
}

/**
 * Where `S` is off the exact heights at its knots and half way between them. Its ends are given curves. `lines`: which of
 * its sides, w = 0 and 1, go through the exact heights as it does itself. `even`: its second half is the mirror of the
 * first, and `across` numbers the spans of the first alone.
 */
export function offOf(
  S: NurbsSurface,
  height: HeightAt,
  lines: readonly [boolean, boolean],
  even: boolean,
): Asked {
  const withMiddles = (k: readonly number[]): Float64Array =>
    Float64Array.from({ length: 2 * k.length - 1 }, (_, i) =>
      i % 2 === 0 ? k[i / 2]! : 0.5 * (k[(i - 1) / 2]! + k[(i + 1) / 2]!),
    );
  const U = withMiddles(breaksOf(S.u as ClampedBasis));
  const W = withMiddles(breaksOf(S.v as ClampedBasis).filter((w) => !even || w <= 0.5));
  const n = W.length;
  const grid = new Float64Array(9 * U.length * n);
  surfaceEvalGridInto(S, U, W, 1, grid, SCRATCH);
  const h = new Float64Array(3);
  const [from, to] = [lines[0] ? 0 : 1, even || lines[1] ? n : n - 1];
  /** How far it is off, with its sign. */
  const off = new Float64Array(U.length * n);
  let miss = 0;
  for (let i = 1; i < U.length - 1; i++)
    for (let j = from; j < to; j++) {
      const o = 9 * (i * n + j);
      const d = grid.subarray(o, o + 9);
      const nx = d[4]! * d[8]! - d[5]! * d[7]!;
      const ny = d[5]! * d[6]! - d[3]! * d[8]!;
      const nz = d[3]! * d[7]! - d[4]! * d[6]!;
      height(d[0]!, d[1]!, h);
      const by = ((d[2]! - h[0]!) * Math.abs(nz)) / Math.hypot(nx, ny, nz);
      off[i * n + j] = by;
      miss = Math.max(miss, Math.abs(by));
    }
  /** Past the stringer it is the mirror. */
  const offAt = (i: number, j: number): number => off[i * n + (j < n ? j : 2 * n - 2 - j)]!;
  /** The most it changes from place (i, j) to the next one either way: along the board, or across it. */
  const turn = (i: number, j: number, di: 0 | 1): number =>
    Math.max(...[-1, 1].map((k) => Math.abs(offAt(i, j) - offAt(i + di * k, j + (1 - di) * k))));
  /** The span that place i is the middle of, or the wider of the two that meet there. */
  const spanOf = (t: Float64Array, i: number): number => {
    if (i % 2 === 1) return (i - 1) / 2;
    return i + 2 < t.length && t[i + 2]! - t[i]! > t[i]! - t[i - 2]! ? i / 2 : i / 2 - 1;
  };
  const along = new Set<number>();
  const across = new Set<number>();
  // it goes through the exact heights at the stations both ways, so where the spans of one direction are too wide it
  // goes up and down in that direction, and in the other it hardly changes
  for (let i = 1; i < U.length - 1; i++)
    for (let j = from; j < to; j++) {
      if (Math.abs(offAt(i, j)) <= CURVES_BUDGET.panel) continue;
      const line = j === 0 || (j === n - 1 && !even);
      if (line || turn(i, j, 1) >= turn(i, j, 0)) along.add(spanOf(U, i));
      else across.add(spanOf(W, j));
    }
  return { miss, along, across };
}
