// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * One surface between four given edges (docs/design/core-design.md, 3.1): {@link planBetween} is its plan, and
 * {@link heightsBetween} its heights, a cubic spline both ways through the exact heights where the stations of the
 * two directions cross. Each edge is a curve that the surface beyond it has too, and beside it this one lies in a
 * given plane.
 *
 * Its rows run across, from w = 0 to 1, and follow each other along u. No edge is taken to be like another one.
 */
import {
  createScratch,
  curveEvalInto,
  makeCurve,
  makeSurface,
  prepareInterpolation,
  surfaceEvalGridInto,
  surfaceEvalInto,
} from '@openshaper/geom';
import type { ClampedBasis, InterpolationSite, NurbsSurface } from '@openshaper/geom';
import type { HeightAt } from './heights';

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
export interface Net {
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
export type Edges = readonly [Float64Array, Float64Array];

/**
 * The plan between two sides (w = 0 and 1) and two ends (the first u and the last). A row runs evenly from side to
 * side. The edges have their heights already; inside them there are none yet.
 */
export function planBetween(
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

/** Fills in the heights beside one side of a net, w = 0 or 1. The net has those of its edges. */
export function besideSide({ u, v, points }: Net, side: 0 | 1, rise: Rise): void {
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
export function heightsBetween(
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
