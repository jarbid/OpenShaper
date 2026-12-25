// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where two different halves of a board run into each other over the stringer, at the nose and at the tail: they share
 * their slope and their curvature there (docs/design/core-two-sides.md, 3.1 and 3.4).
 *
 * Each half is read from the nose to the tail by its own length, and its y points outward, whichever side it is on. So
 * on the way over the stringer the length turns round, and y changes its sign. With f the left half and g the right one,
 *
 *     what is the same on both sides (x, z):    f' = -g'    f'' =  g''
 *     what changes its sign (y):                f' =  g'    f'' = -g''
 *
 * A spline is linear in its end slopes, so these are two equations for two slopes, and both kinds have the same two by
 * two in front of them. On equal halves they give what a mirror asks for: x and z level, y straight.
 */
import { basisDersInto, createScratch } from '@openshaper/geom';
import type { ClampedBasis } from '@openshaper/geom';

/** A number at the start and at the end of something that runs from the nose to the tail. */
export type AtEnds = readonly [nose: number, tail: number];

/** x, y or z. */
type Axis = 0 | 1 | 2;

/** Splines on one basis along a half, or along a part of it. */
export interface HalfSpline {
  readonly basis: ClampedBasis;
  /** How many values they go through. */
  readonly places: number;
  /** The controls for these values, with these slopes at the two ends where they are asked for. */
  solve(values: readonly number[], slopes: AtEnds): Float64Array;
}

/** A half: its splines one after the other from the nose to the tail, and the cm to one unit of their parameter. */
export interface Half {
  readonly splines: readonly HalfSpline[];
  readonly cm: number;
}

/** A coordinate's values on a half, for each of its splines, and the controls that come of them. */
type Values = readonly (readonly number[])[];
type Controls = readonly Float64Array[];

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 2 });

/** Reads the second derivative of splines on `b` at their start (0) or their end (1). */
function bendAt(b: ClampedBasis, end: 0 | 1): (c: Float64Array) => number {
  const p1 = b.degree + 1;
  const d = new Float64Array(3 * p1);
  const span = end === 0 ? b.degree : b.count - 1;
  basisDersInto(b, span, b.domain[end], 2, d, 0, SCRATCH);
  return (c) => {
    let sum = 0;
    for (let j = 0; j < p1; j++) sum += d[2 * p1 + j]! * c[span - b.degree + j]!;
    return sum;
  };
}

/** The controls of a half's splines, with these slopes by the cm at the nose and at the tail. */
const solveOn = ({ splines, cm }: Half, values: Values, [nose, tail]: AtEnds): Controls =>
  splines.map((q, k) =>
    q.solve(values[k]!, [k === 0 ? cm * nose : 0, k === splines.length - 1 ? cm * tail : 0]),
  );

/** Reads a half's second derivatives by the cm at the nose and at the tail, for these values and slopes there. */
function bendsOf(half: Half): (values: Values, slopes: AtEnds) => AtEnds {
  const { splines, cm } = half;
  const last = splines.length - 1;
  const [nose, tail] = [bendAt(splines[0]!.basis, 0), bendAt(splines[last]!.basis, 1)];
  return (values, slopes) => {
    const c = solveOn(half, values, slopes);
    return [nose(c[0]!) / cm ** 2, tail(c[last]!) / cm ** 2];
  };
}

/**
 * Solves a coordinate on the left half and the right one, so that they run into each other at the ends that are `open`.
 * At one that is not they have come to nothing before it, or meet in a corner.
 */
export function meeting(
  left: Half,
  right: Half,
  [nose, tail]: readonly [boolean, boolean] = [true, true],
): (axis: Axis, f: Values, g: Values) => readonly [Controls, Controls] {
  if (!nose && !tail) return (_, f, g) => [solveOn(left, f, [0, 0]), solveOn(right, g, [0, 0])];
  const [ofLeft, ofRight] = [bendsOf(left), bendsOf(right)];
  const nothing = ({ splines }: Half): Values =>
    splines.map((q) => Array<number>(q.places).fill(0));
  /** What both bends together do for a slope of 1 at the one end. */
  const both = (slopes: AtEnds): AtEnds => {
    const [p, q] = [ofLeft(nothing(left), slopes), ofRight(nothing(right), slopes)];
    return [p[0] + q[0], p[1] + q[1]];
  };
  const [byNose, byTail] = [both([1, 0]), both([0, 1])];
  const [a, b] = [nose ? byNose[0] : 1, nose && tail ? byTail[0] : 0];
  const [c, d] = [nose && tail ? byNose[1] : 0, tail ? byTail[1] : 1];
  const det = a * d - b * c;
  return (axis, f, g) => {
    /** What the right half's slope is of the left one's, and what its bend counts for. */
    const sign = axis === 1 ? 1 : -1;
    const [p, q] = [ofLeft(f, [0, 0]), ofRight(g, [0, 0])];
    const [u, v] = [nose ? -(p[0] + sign * q[0]) : 0, tail ? -(p[1] + sign * q[1]) : 0];
    const slopes = [(u * d - b * v) / det, (a * v - c * u) / det] as const;
    return [solveOn(left, f, slopes), solveOn(right, g, [sign * slopes[0], sign * slopes[1]])];
  };
}
