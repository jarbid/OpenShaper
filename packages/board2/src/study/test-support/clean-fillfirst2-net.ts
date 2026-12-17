// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The net-level pieces of the rung 2a fit (clean-fillfirst2.ts): the data lattice per span pair, the structure rules and
 * hard rows of the unknowns, one solve by geom's solver, and the plan's inverse (u, w of a plan point). geom only.
 */
import {
  gaussLegendre,
  makeDofMap,
  makeSurface,
  prepareFairSolver,
  solveFairInto,
  surfaceDerivatives,
} from '@openshaper/geom';
import type { Basis, DofRule, LinearConstraint, NurbsSurface } from '@openshaper/geom';
import { heightOver } from './clean-gates-authored';
import type { Height } from './clean-gates-authored';
import { greville } from './clean-heights';

export const distinct = (b: Basis): number[] =>
  [...new Set(Array.from(b.knots))].sort((a, c) => a - c);

/** A lattice of fractions in every span pair of U x W; the pair's index is a * mw + b, `per` samples each. */
export interface Lattice {
  readonly us: Float64Array;
  readonly ws: Float64Array;
  readonly mu: number;
  readonly mw: number;
  readonly per: number;
}

export function latticeOf(U: Basis, W: Basis, fr: readonly number[]): Lattice {
  const [ku, kw] = [distinct(U), distinct(W)];
  const [mu, mw, per] = [ku.length - 1, kw.length - 1, fr.length ** 2];
  const us = new Float64Array(mu * mw * per);
  const ws = new Float64Array(mu * mw * per);
  let k = 0;
  for (let a = 0; a < mu; a++)
    for (let b = 0; b < mw; b++)
      for (const fu of fr)
        for (const fw of fr) {
          us[k] = ku[a]! + (ku[a + 1]! - ku[a]!) * fu;
          ws[k++] = kw[b]! + (kw[b + 1]! - kw[b]!) * fw;
        }
  return { us, ws, mu, mw, per };
}

/** The data rows of a plan: params, points (x, y from the plan, z the data), weights = pair plan area / q^2. */
export function dataOf(plan: NurbsSurface, H: Height, q: number) {
  const g = gaussLegendre(q);
  const lat = latticeOf(
    plan.u,
    plan.v,
    Array.from(g.nodes, (t) => (t + 1) / 2),
  );
  const [ku, kw] = [distinct(plan.u), distinct(plan.v)];
  const n = lat.us.length;
  const params = new Float64Array(2 * n);
  const points = new Float64Array(3 * n);
  const weights = new Float64Array(n);
  for (let p = 0; p < lat.mu * lat.mw; p++) {
    const [a, b] = [Math.floor(p / lat.mw), p % lat.mw];
    let area = 0;
    for (let i = 0; i < q; i++)
      for (let j = 0; j < q; j++) {
        const k = p * lat.per + i * q + j;
        const d = surfaceDerivatives(plan, lat.us[k]!, lat.ws[k]!, 1);
        params[2 * k] = lat.us[k]!;
        params[2 * k + 1] = lat.ws[k]!;
        points.set([d.S.x, d.S.y, H(d.S.x, d.S.y)], 3 * k);
        area +=
          (g.weights[i]! / 2) * (g.weights[j]! / 2) * Math.abs(d.Su.x * d.Sv.y - d.Su.y * d.Sv.x);
      }
    const w = (area * (ku[a + 1]! - ku[a]!) * (kw[b + 1]! - kw[b]!)) / lat.per;
    for (let m = 0; m < lat.per; m++) weights[p * lat.per + m] = w;
  }
  return { lat, params, points, weights };
}

/** The end jet of a clamped cubic basis: coefficients of d1 and d2 (increasing parameter) on the end control and the next two. */
function jet(k: ArrayLike<number>, end: 'start' | 'end'): { d1: number[]; d2: number[] } {
  const L = k.length;
  const [h0, h1] =
    end === 'start'
      ? [k[4]! - k[3]!, k[5]! - k[3]!]
      : [k[L - 4]! - k[L - 5]!, k[L - 4]! - k[L - 6]!];
  const s = end === 'start' ? -3 : 3;
  return {
    d1: [s / h0, -s / h0, 0],
    d2: [6 / (h0 * h0), (-6 / h0) * (1 / h0 + 1 / h1), 6 / (h0 * h1)],
  };
}

/** The hard rows (stringer, corners) of a net, and the unknowns' rules (mirror of the plus half). */
function structure(plan: NurbsSurface): { rules: DofRule[]; cons: LinearConstraint[] } {
  const [U, W] = [plan.u, plan.v];
  const [nu, nw] = [U.count, W.count];
  const c = (nw - 1) / 2;
  const [sN, sT] = [U.knots[0]!, U.knots[U.knots.length - 1]!];
  const rules: DofRule[] = [];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nw; j++) {
      const cp = i * nw + j;
      rules.push(
        j > c
          ? {
              kind: 'mirror',
              cp,
              master: i * nw + (nw - 1 - j),
              plane: { normal: { x: 0, y: 1, z: 0 }, d: 0 },
            }
          : { kind: 'fixAxes', cp, axes: 3 },
      );
    }
  type Term = [number, number];
  const row = (...parts: [number, Term[]][]): LinearConstraint => {
    const m = new Map<number, number>();
    for (const [fac, ts] of parts)
      for (const [cp, co] of ts) m.set(cp, (m.get(cp) ?? 0) + fac * co);
    const terms = [...m]
      .filter(([, co]) => co !== 0)
      .map(([cp, coeff]) => ({ cp, axis: 2 as const, coeff }));
    return { kind: 'raw', terms, rhs: 0 };
  };
  const cons: LinearConstraint[] = [];
  for (let i = 0; i < nu; i++)
    cons.push(
      row([
        1,
        [
          [i * nw + c - 1, 1],
          [i * nw + c, -1],
        ],
      ]),
    );
  for (const nose of [true, false]) {
    const [i0, step] = nose ? [0, 1] : [nu - 1, -1];
    const [ju, jw] = [jet(U.knots, nose ? 'start' : 'end'), jet(W.knots, 'start')];
    const lam = nose ? 1 / (2 * sN) : 1 / (2 * (1 - sT));
    const alongU = (d: number[]): Term[] => d.map((co, m) => [(i0 + step * m) * nw, co]);
    const alongW = (d: number[]): Term[] => d.map((co, m) => [i0 * nw + m, co]);
    cons.push(row([1, alongU(ju.d1)], [nose ? lam : -lam, alongW(jw.d1)]));
    cons.push(row([1, alongU(ju.d2)], [-lam * lam, alongW(jw.d2)]));
  }
  return { rules, cons };
}

/** One fit: the net (the plan's x, y exactly; the fitted z), the solver's report line and the times. */
export function solveNet(
  plan: NurbsSurface,
  d: ReturnType<typeof dataOf>,
  beta: number,
  extra?: (plan: NurbsSurface) => LinearConstraint[],
) {
  const n = plan.u.count * plan.v.count;
  const s0 = structure(plan);
  const { rules } = s0;
  // `extra` (rung R1, additive): more hard rows, e.g. the homogeneous tie rows of a feature term
  const cons = extra === undefined ? s0.cons : [...s0.cons, ...extra(plan)];
  const t0 = performance.now();
  const prep = prepareFairSolver({
    target: plan,
    dof: makeDofMap(plan, rules),
    fairness: { bend: beta, metric: 'scaled', on: 'shape' },
    stiffness: 0,
    data: { params: d.params, points: d.points, weights: d.weights },
    constraints: cons,
  });
  if (!prep.ok) throw new Error(`fit: ${prep.issues.map((i) => i.message).join('; ')}`);
  const t1 = performance.now();
  const out = new Float64Array(4 * n);
  const rep = solveFairInto(prep.value, new Float64Array(3 * cons.length), out);
  const t2 = performance.now();
  const pts = new Float64Array(3 * n);
  for (let k = 0; k < n; k++)
    pts.set([plan.cw[4 * k]!, plan.cw[4 * k + 1]!, out[4 * k + 2]! / out[4 * k + 3]!], 3 * k);
  const rows = `${prep.value.dofCount} unknowns, ${prep.value.rank} of ${prep.value.constraintCount} rows independent, residual ${rep.constraintResidual.toExponential(1)}, ${rep.dependent.length} dependent / ${rep.inconsistent.length} inconsistent`;
  return {
    net: makeSurface({ u: plan.u, v: plan.v, points: pts }),
    rows,
    prep: t1 - t0,
    solve: t2 - t1,
  };
}

/** The (u, w) of plan points (plus half), by geom-free Newton of `heightOver` on a surface whose z is u (or w): null where it fails. */
export function planInverse(plan: NurbsSurface): (x: number, y: number) => [number, number] | null {
  const [U, W] = [plan.u, plan.v];
  const mk = (pick: (i: number, j: number) => number): NurbsSurface => {
    const pts = new Float64Array(3 * U.count * W.count);
    for (let i = 0; i < U.count; i++)
      for (let j = 0; j < W.count; j++) {
        const k = i * W.count + j;
        pts.set([plan.cw[4 * k]!, plan.cw[4 * k + 1]!, pick(i, j)], 3 * k);
      }
    return makeSurface({ u: U, v: W, points: pts });
  };
  const box: [number, number, number, number] = [U.knots[0]!, U.knots[U.knots.length - 1]!, 0, 0.5];
  const [gu, gw] = [
    heightOver(
      mk((i) => greville(U, i)),
      box,
    ),
    heightOver(
      mk((_, j) => greville(W, j)),
      box,
    ),
  ];
  return (x, y) => {
    const [u, w] = [gu(x, y), gw(x, y)];
    return u === null || w === null ? null : [u, w];
  };
}
