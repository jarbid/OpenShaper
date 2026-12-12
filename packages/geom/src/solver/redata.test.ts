// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * New values against a kept factor (`solveFairRedataInto`, docs/design/solver-redata.md).
 *
 * FALSIFIER, stated before the first run. The idea is that the factor `L`, `Y` and `S` read no data
 * value, so a solve with new data points, a new reference and new DOF constants needs only
 * `g`, `z0 = K⁻¹ g'` and `C' z0`. It is false for this implementation if, on any problem below, one
 * number of the control net or of the report differs (`toBe`, no tolerance) from a fresh
 * `prepareFairSolver` + `solveFairInto` with the same values: then an assembly step reads a value into
 * the matrix, or the kept path does not follow prepare's arithmetic, and the API is dropped. It is also
 * dropped if a wrong-shape input is accepted silently. The speed claim (at least 5 times at a
 * ring-column size) is measured in `rounds/h/bench-redata.ts`, not asserted here.
 *
 * Problem shapes: (1) a 3-D curve with soft data, per-point stiffness, `fixAxes`, `copy` and `mirror`
 * rules, point, tangent-direction and raw rows, polynomial and rational, fairness on the displacement
 * and on the shape; (2) a 1-D curve of a fill column's kind (no data, fairness on the shape,
 * stiffness 0: the singular-`K` route with `rho`, raw rows); (3) a surface with data, rules and
 * surface rows; (4) the scaled metric, whose speeds are a parameter of the factor.
 */
import { describe, expect, it } from 'vitest';
import {
  isGeomError,
  makeCurve,
  makeDofMap,
  makeSurface,
  prepareFairSolver,
  solveFairInto,
  solveFairRedataInto,
} from '../index';
import type {
  DofRule,
  FairProblem,
  FairRedata,
  FairSolver,
  LinearConstraint,
  NurbsCurve,
  NurbsSurface,
  SolveReport,
} from '../index';
import { mulberry32, randomCurve, randomSurface } from '../testing';

const ZERO3 = { x: 0, y: 0, z: 0 };

interface Case {
  readonly target: NurbsCurve | NurbsSurface;
  readonly rules: readonly DofRule[];
  readonly data?: { params: Float64Array; points: Float64Array; weights?: Float64Array };
  readonly fairness: FairProblem['fairness'];
  readonly stiffness: FairProblem['stiffness'];
  readonly constraints: readonly LinearConstraint[];
}

function curveOf(c: NurbsCurve, mutate: (x: number, i: number, k: number) => number): NurbsCurve {
  const h = c.dim + 1;
  const n = c.basis.count;
  const points = new Float64Array(n * c.dim);
  const weights = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    weights[i] = c.cw[i * h + c.dim]!;
    for (let k = 0; k < c.dim; k++) {
      points[i * c.dim + k] = mutate(c.cw[i * h + k]! / weights[i]!, i, k);
    }
  }
  return makeCurve({ dim: c.dim, basis: c.basis, points, ...(c.rational ? { weights } : {}) });
}

function surfaceOf(
  s: NurbsSurface,
  mutate: (x: number, i: number, k: number) => number,
): NurbsSurface {
  const n = s.u.count * s.v.count;
  const points = new Float64Array(n * 3);
  const weights = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    weights[i] = s.cw[i * 4 + 3]!;
    for (let k = 0; k < 3; k++) points[i * 3 + k] = mutate(s.cw[i * 4 + k]! / weights[i]!, i, k);
  }
  return makeSurface({ u: s.u, v: s.v, points, ...(s.rational ? { weights } : {}) });
}

/** The same net on the same bases and weights with every coordinate moved by up to `amp`. */
function moved<G extends NurbsCurve | NurbsSurface>(g: G, rng: () => number, amp: number): G {
  const f = (x: number): number => x + amp * (2 * rng() - 1);
  return ('basis' in g ? curveOf(g as NurbsCurve, f) : surfaceOf(g as NurbsSurface, f)) as G;
}

function problemOf(c: Case, target: NurbsCurve | NurbsSurface, points?: Float64Array): FairProblem {
  return {
    target,
    dof: makeDofMap(target, [...c.rules]),
    fairness: c.fairness,
    stiffness: c.stiffness,
    constraints: [...c.constraints],
    ...(c.data === undefined
      ? {}
      : {
          data: {
            params: c.data.params,
            points: points ?? c.data.points,
            ...(c.data.weights === undefined ? {} : { weights: c.data.weights }),
          },
        }),
  };
}

function prepare(p: FairProblem): FairSolver {
  const r = prepareFairSolver(p);
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  return r.value;
}

function expectSame(a: ArrayLike<number>, b: ArrayLike<number>, what: string): void {
  expect(b.length, `${what} length`).toBe(a.length);
  for (let i = 0; i < a.length; i++) expect(b[i], `${what}[${i}]`).toBe(a[i]);
}

function expectSameReport(fresh: SolveReport, kept: SolveReport): void {
  expect(kept.constraintResidual).toBe(fresh.constraintResidual);
  expect(kept.stationarityResidual).toBe(fresh.stationarityResidual);
  expect(kept.energy).toBe(fresh.energy);
  expectSame(fresh.multipliers, kept.multipliers, 'multipliers');
  expectSame(fresh.residuals, kept.residuals, 'residuals');
  expectSame(fresh.dependent, kept.dependent, 'dependent');
  expectSame(fresh.inconsistent, kept.inconsistent, 'inconsistent');
}

/** Fresh prepare + solve against the kept solver with the same new values, bit for bit. */
function checkExact(c: Case, seed: number, what: 'points' | 'all' | 'target'): void {
  const rng = mulberry32(seed);
  const kept = prepare(problemOf(c, c.target));
  const values = Float64Array.from({ length: 3 * c.constraints.length }, () => 2 * rng() - 1);
  const before = new Float64Array(c.target.cw.length);
  const rb = solveFairInto(kept, values, before);
  const points =
    c.data === undefined || what === 'target'
      ? c.data?.points
      : Float64Array.from(c.data.points, (x) => x + 0.4 * (2 * rng() - 1));
  const target = what === 'points' ? c.target : moved(c.target, rng, 0.3);
  const redata: FairRedata = {
    ...(points === undefined ? {} : { points }),
    ...(what === 'points' ? {} : { target, dof: makeDofMap(target, [...c.rules]) }),
  };
  const fresh = new Float64Array(c.target.cw.length);
  const got = new Float64Array(c.target.cw.length);
  const rf = solveFairInto(prepare(problemOf(c, target, points)), values, fresh);
  const rk = solveFairRedataInto(kept, values, redata, got);
  expectSame(fresh, got, 'control net');
  expectSameReport(rf, rk);
  // not vacuous: with data, the new values change the answer
  if (c.data !== undefined) expect(fresh.some((x, i) => x !== before[i])).toBe(true);
  // the prepared solver is untouched: its own solve is what it was
  const after = new Float64Array(c.target.cw.length);
  expectSameReport(rb, solveFairInto(kept, values, after));
  expectSame(before, after, 'prepared net after');
}

function curve3(
  rational: boolean,
  on: 'displacement' | 'shape',
  metric: 'parametric' | 'scaled',
): Case {
  const rng = mulberry32(101);
  const target = randomCurve(rng, {
    kind: 'clamped',
    degree: 3,
    count: 14,
    dim: 3,
    extent: 4,
    ...(rational ? { weightRange: [0.6, 1.8] as const } : {}),
  });
  const count = 24;
  return {
    target,
    rules: [
      { kind: 'fixAxes', cp: 0, axes: 0b111 },
      { kind: 'fixAxes', cp: 13, axes: 0b010 },
      { kind: 'fixAxes', cp: 5, axes: 0b101 },
      { kind: 'copy', cp: 9, master: 8, offset: { x: 0.5, y: 0, z: 0.25 } },
      { kind: 'mirror', cp: 11, master: 3, plane: { normal: { x: 0, y: 1, z: 0 }, d: 0.5 } },
    ],
    data: {
      params: Float64Array.from({ length: count }, (_, k) => k / (count - 1)),
      points: Float64Array.from({ length: 3 * count }, () => 4 * (2 * rng() - 1)),
      weights: Float64Array.from({ length: count }, (_, k) =>
        k % 7 === 3 ? 0 : 0.2 + 1.8 * rng(),
      ),
    },
    fairness: { bend: 1, stretch: 0.1, on, metric },
    stiffness: Float64Array.from({ length: 14 }, () => 0.05 + 0.3 * rng()),
    constraints: [
      { kind: 'point', t: 0.3, value: ZERO3 },
      { kind: 'point', t: 0.8, value: ZERO3 },
      { kind: 'tangentDirection', t: 0.55, direction: { x: 0, y: 0, z: 1 } },
      {
        kind: 'raw',
        terms: [
          { cp: 2, axis: 0, coeff: 1 },
          { cp: 4, axis: 0, coeff: -1 },
        ],
        rhs: 0,
      },
    ],
  };
}

/** A fill column's kind: 1-D, constraints only, bending on the shape, stiffness 0 (singular K, `rho`). */
function fillColumn(): Case {
  const rng = mulberry32(202);
  const raw = (a: number, b: number): LinearConstraint => ({
    kind: 'raw',
    terms: [
      { cp: a, axis: 0, coeff: 1 },
      { cp: b, axis: 0, coeff: -1 },
    ],
    rhs: 0,
  });
  return {
    target: randomCurve(rng, {
      kind: 'clamped',
      degree: 3,
      count: 35,
      dim: 1,
      extent: 0.2,
      minSpacing: 0.005,
    }),
    rules: [],
    fairness: { bend: 1, on: 'shape', metric: 'parametric' },
    stiffness: 0,
    constraints: [
      { kind: 'point', t: 0, value: 0 },
      { kind: 'derivative', t: 0, order: 1, value: 0 },
      ...[0.1, 0.25, 0.4, 0.55, 0.7, 0.9].map((t) => ({ kind: 'point' as const, t, value: 0 })),
      { kind: 'point', t: 1, value: 0 },
      { kind: 'derivative', t: 1, order: 1, value: 0 },
      raw(16, 18),
      raw(18, 20),
    ],
  };
}

function surfaceCase(): Case {
  const rng = mulberry32(303);
  const count = 30;
  return {
    target: randomSurface(rng, {
      degreeU: 3,
      countU: 6,
      degreeV: 3,
      countV: 5,
      extent: 3,
    }),
    rules: [
      { kind: 'fixAxes', cp: 0, axes: 0b100 },
      { kind: 'fixAxes', cp: 29, axes: 0b111 },
      { kind: 'copy', cp: 7, master: 6 },
      { kind: 'mirror', cp: 12, master: 1, plane: { normal: { x: 1, y: 0, z: 0 }, d: 0.2 } },
    ],
    data: {
      params: Float64Array.from({ length: 2 * count }, () => 0.02 + 0.96 * rng()),
      points: Float64Array.from({ length: 3 * count }, () => 3 * (2 * rng() - 1)),
      weights: Float64Array.from({ length: count }, () => 0.1 + rng()),
    },
    fairness: { stretch: 0.2, bend: 1, on: 'shape', metric: 'parametric' },
    stiffness: 0.05,
    constraints: [
      { kind: 'point', uv: { u: 0.25, v: 0.4 }, value: ZERO3 },
      { kind: 'point', uv: { u: 0.7, v: 0.3 }, value: ZERO3, axes: 0b101 },
      { kind: 'derivative', uv: { u: 0.5, v: 0.5 }, du: 1, dv: 0, value: ZERO3, axes: 0b110 },
      {
        kind: 'raw',
        terms: [
          { cp: 3, axis: 1, coeff: 1 },
          { cp: 4, axis: 1, coeff: -1 },
        ],
        rhs: 0,
      },
    ],
  };
}

describe('solveFairRedataInto: equal to a fresh prepare and solve, bit for bit', () => {
  for (const [rational, on] of [
    [false, 'displacement'],
    [false, 'shape'],
    [true, 'displacement'],
    [true, 'shape'],
  ] as const) {
    const label = `3-D curve, ${rational ? 'rational' : 'polynomial'}, fairness on the ${on}`;
    it(`${label}: new points`, () => checkExact(curve3(rational, on, 'parametric'), 1, 'points'));
    it(`${label}: new points, target and DOF map`, () =>
      checkExact(curve3(rational, on, 'parametric'), 2, 'all'));
    it(`${label}: new target and DOF map, the same points`, () =>
      checkExact(curve3(rational, on, 'parametric'), 3, 'target'));
  }

  it('a fill column (1-D, no data, singular K, raw rows): new target and DOF map', () => {
    checkExact(fillColumn(), 4, 'all');
  });

  it('a surface with data, fixAxes, copy, mirror, surface and raw rows', () => {
    checkExact(surfaceCase(), 5, 'points');
    checkExact(surfaceCase(), 6, 'all');
  });

  it('the scaled metric: new points are exact (same speeds), a new target is refused', () => {
    const c = curve3(false, 'displacement', 'scaled');
    checkExact(c, 7, 'points');
    const kept = prepare(problemOf(c, c.target));
    const target = moved(c.target, mulberry32(8), 0.3);
    expect(() =>
      solveFairRedataInto(
        kept,
        new Float64Array(12),
        { points: c.data!.points, target, dof: makeDofMap(target, [...c.rules]) },
        new Float64Array(c.target.cw.length),
      ),
    ).toThrow(/scaled fairness metric's speeds/);
  });

  it('with nothing new it is the prepared solve', () => {
    const c = fillColumn();
    const kept = prepare(problemOf(c, c.target));
    const values = Float64Array.from({ length: 3 * c.constraints.length }, (_, i) => Math.sin(i));
    const a = new Float64Array(c.target.cw.length);
    const b = new Float64Array(c.target.cw.length);
    expectSameReport(solveFairInto(kept, values, a), solveFairRedataInto(kept, values, {}, b));
    expectSame(a, b, 'control net');
  });

  it('does not change what it is given', () => {
    const c = curve3(true, 'shape', 'parametric');
    const kept = prepare(problemOf(c, c.target));
    const points = Float64Array.from(c.data!.points, (x) => x + 0.1);
    const target = moved(c.target, mulberry32(9), 0.2);
    const dof = makeDofMap(target, [...c.rules]);
    const pCopy = points.slice();
    const cwCopy = target.cw.slice();
    const fixedCopy = dof.fixed.slice();
    const out = new Float64Array(c.target.cw.length);
    solveFairRedataInto(kept, new Float64Array(12), { points, target, dof }, out);
    expectSame(pCopy, points, 'points');
    expectSame(cwCopy, target.cw, 'target.cw');
    expectSame(fixedCopy, dof.fixed, 'dof.fixed');
  });
});

describe('solveFairRedataInto: wrong input throws a clear error', () => {
  const c = curve3(false, 'displacement', 'parametric');
  const kept = prepare(problemOf(c, c.target));
  const values = new Float64Array(12);
  const out = new Float64Array(c.target.cw.length);
  const call =
    (r: FairRedata): (() => SolveReport) =>
    () =>
      solveFairRedataInto(kept, values, r, out);

  it('points of the wrong length, missing, non-finite, or for a problem without data', () => {
    expect(call({ points: new Float64Array(5) })).toThrow(/points: expected 72 values/);
    expect(call({})).toThrow(/points: expected 72 values.*got none/);
    const bad = c.data!.points.slice();
    bad[10] = Number.NaN;
    expect(call({ points: bad })).toThrow(/coordinate 10 is not finite/);
    const f = fillColumn();
    const fk = prepare(problemOf(f, f.target));
    expect(() =>
      solveFairRedataInto(
        fk,
        new Float64Array(3 * f.constraints.length),
        { points: new Float64Array(3) },
        new Float64Array(f.target.cw.length * 2),
      ),
    ).toThrow(/prepared without data/);
  });

  it('a target of another basis, kind or weights', () => {
    const pts = c.data!.points;
    const other = randomCurve(mulberry32(1), { kind: 'clamped', degree: 3, count: 15, dim: 3 });
    expect(call({ points: pts, target: other })).toThrow(/prepared curve basis/);
    const dim2 = randomCurve(mulberry32(1), { kind: 'clamped', degree: 3, count: 14, dim: 2 });
    expect(call({ points: pts, target: dim2 })).toThrow(/prepared curve basis and dimension/);
    const surf = randomSurface(mulberry32(1), {
      degreeU: 3,
      countU: 4,
      degreeV: 3,
      countV: 4,
    });
    expect(call({ points: pts, target: surf })).toThrow(/same kind of geometry/);
    const h = 4;
    const heavy = curveOf(c.target as NurbsCurve, (x) => x);
    const weights = Float64Array.from(
      { length: heavy.basis.count },
      (_, i) => 1 + (i === 2 ? 1 : 0),
    );
    const rational = makeCurve({
      dim: 3,
      basis: heavy.basis,
      points: Float64Array.from(
        { length: heavy.basis.count * 3 },
        (_, i) => heavy.cw[Math.floor(i / 3) * h + (i % 3)]!,
      ),
      weights,
    });
    expect(call({ points: pts, target: rational })).toThrow(/prepared weights/);
  });

  it('a DOF map of another structure', () => {
    const other = makeDofMap(c.target, [{ kind: 'fixAxes', cp: 1, axes: 1 }]);
    expect(call({ points: c.data!.points, dof: other })).toThrow(/prepared DOF structure/);
  });

  it('a value that is not a solver or not an object', () => {
    expect(() => solveFairRedataInto({} as FairSolver, values, {}, out)).toThrow(/not a solver/);
    expect(call(null as unknown as FairRedata)).toThrow(/redata must be an object/);
    try {
      call({ points: new Float64Array(5) })();
    } catch (e) {
      expect(isGeomError(e)).toBe(true);
    }
  });
});
