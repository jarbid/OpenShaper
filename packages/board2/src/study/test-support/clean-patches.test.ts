// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The chain's tie rows and the orders a seam may hold (docs/design/crease-probe.md).
 *
 * Oracle for the rows: a chain whose four pieces are quadratics in v, written exactly in the
 * chain's cubic basis by blossoming, with each seam's one-sided derivatives related by the
 * seam's ratio (`c'(v+) = lam c'(v-)`, `c''(v+) = lam^2 c''(v-)`). Every tie row vanishes on it.
 * With the curvature related by another factor, the tangent rows still vanish and each
 * curvature row takes the value that factor predicts, in closed form.
 */
import {
  clampedBasis,
  curveDerivatives,
  curvePoint,
  makeCurve,
  solveFairInto,
} from '@openshaper/geom';
import type { LinearConstraint } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import {
  SEAMS,
  chainConstraints,
  chainLayout,
  chainSolver,
  stringerEnd,
  tailSeam,
  tieRows,
} from './clean-patches';
import type { TieOrders } from './clean-patches';

/** Agreement asked of an exact construction evaluated in double precision. */
const EXACT = 1e-9;
const BOTH: TieOrders = [1, 2];
const lay = chainLayout([0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 0.95], [0.25, 0.5, 0.75], [0.25, 0.5, 0.75]);
const V = lay.V;
/** One ratio per seam: a thin band edge, a plain apex, a wide tuck edge, as on the Shortboard. */
const LAMS = [0.074, 0.976, 22.6];

type Quad = readonly [number, number, number];

/**
 * Piece p's quadratic `A + B w + C w^2` in `w = v - p`, per axis, for seam ratios `LAMS`: piece
 * 0 is free; each next piece starts at the previous one's value, with `B' = lam (B + 2C)` and
 * `C' = factor lam^2 C` (`factor` 1 holds the curvature tie, anything else breaks it).
 */
function quadratics(factor: number): Quad[][] {
  const out: Quad[][] = [
    [
      [0.3, -1.1, 0.7],
      [-0.4, 0.9, -1.3],
      [1.2, 0.5, 0.8],
    ],
  ];
  for (let p = 1; p < 4; p++) {
    const lam = LAMS[p - 1]!;
    out.push(
      out[p - 1]!.map(([A, B, C]): Quad => [A + B + C, lam * (B + 2 * C), factor * lam * lam * C]),
    );
  }
  return out;
}

/** The control values (three per control) of that chain: the blossom of each piece at each control's knots. */
function controls(coef: readonly (readonly Quad[])[]): Float64Array {
  const k = V.knots;
  const c = new Float64Array(3 * V.count);
  for (let j = 0; j < V.count; j++) {
    const [t1, t2, t3] = [k[j + 1]!, k[j + 2]!, k[j + 3]!];
    // the piece whose span holds the control's three knots (a seam's own control: either)
    const p = [0, 1, 2, 3].find((q) => q <= t1 && t3 <= q + 1)!;
    const [w1, w2, w3] = [t1 - p, t2 - p, t3 - p];
    for (let a = 0; a < 3; a++) {
      const [A, B, C] = coef[p]![a]!;
      c[3 * j + a] = A + (B * (w1 + w2 + w3)) / 3 + (C * (w1 * w2 + w1 * w3 + w2 * w3)) / 3;
    }
  }
  return c;
}

function rowValue(r: LinearConstraint, c: Float64Array): number {
  if (r.kind !== 'raw') throw new Error('a tie row is a raw row');
  return r.terms.reduce((s, t) => s + t.coeff * c[3 * t.cp + t.axis]!, 0) - r.rhs;
}

describe('tieRows', () => {
  it('the oracle is the piecewise quadratic it claims, with the ties it claims', () => {
    const coef = quadratics(1);
    const curve = makeCurve({ dim: 3, basis: V, points: controls(coef) });
    for (const v of [0.37, 0.99, 1.41, 2.63, 3.58]) {
      const p = Math.floor(v);
      const P = curvePoint(curve, v);
      [P.x, P.y, P.z].forEach((x, a) => {
        const [A, B, C] = coef[p]![a]!;
        expect(Math.abs(x - (A + B * (v - p) + C * (v - p) ** 2))).toBeLessThan(EXACT);
      });
    }
    SEAMS.forEach((s, k) => {
      const L = curveDerivatives(curve, s, 2, 'left');
      const R = curveDerivatives(curve, s, 2, 'right');
      for (const a of ['x', 'y', 'z'] as const) {
        expect(Math.abs(R[1]![a] - LAMS[k]! * L[1]![a])).toBeLessThan(EXACT);
        expect(Math.abs(R[2]![a] - LAMS[k]! ** 2 * L[2]![a])).toBeLessThan(EXACT);
      }
    });
  });

  it('every row of a seam holds on a chain that satisfies its ties', () => {
    const c = controls(quadratics(1));
    SEAMS.forEach((s, k) => {
      const rows = tieRows(V, s, LAMS[k]!);
      expect(rows).toHaveLength(6);
      for (const r of rows) expect(Math.abs(rowValue(r, c))).toBeLessThan(EXACT);
    });
  });

  it('the tangent rows are order 1 and the curvature rows order 2', () => {
    const factor = 1.3;
    const coef = quadratics(factor);
    const c = controls(coef);
    SEAMS.forEach((s, k) => {
      for (const r of tieRows(V, s, LAMS[k]!, [1]))
        expect(Math.abs(rowValue(r, c))).toBeLessThan(EXACT);
      // the curvature row on axis a is 2 lam^2 C (factor - 1), C the piece to the left's coefficient
      tieRows(V, s, LAMS[k]!, [2]).forEach((r, a) => {
        const expected = 2 * LAMS[k]! ** 2 * coef[k]![a]![2] * (factor - 1);
        expect(Math.abs(expected)).toBeGreaterThan(1e-5);
        expect(Math.abs(rowValue(r, c) - expected)).toBeLessThan(EXACT);
      });
    });
  });

  it('holds three rows per order held: the default is both, in order', () => {
    const all = tieRows(V, 2, 0.976);
    expect(all).toEqual(tieRows(V, 2, 0.976, BOTH));
    expect(tieRows(V, 2, 0.976, [1])).toEqual(all.slice(0, 3));
    expect(tieRows(V, 2, 0.976, [2])).toEqual(all.slice(3));
    expect(tieRows(V, 2, 0.976, [])).toEqual([]);
    all.forEach((r, i) => {
      expect(r.kind).toBe('raw');
      if (r.kind === 'raw') {
        expect(r.rhs).toBe(0);
        // axes x, y, z in turn, in each order's group
        expect(new Set(r.terms.map((t) => t.axis))).toEqual(new Set([i % 3]));
      }
    });
  });
});

describe('chainSolver with seams that hold fewer ties', () => {
  // a circle of radius 5 round the section, from the top stringer (v 0.5) to the bottom (v 3.5):
  // its widest point is the apex, where the tangent is vertical
  const values = new Float64Array(3 * chainConstraints(lay));
  lay.lineV.forEach((t, l) => {
    const phi = (Math.PI * (t - 0.5)) / 3;
    values.set([0, 5 * Math.sin(phi), 5 * Math.cos(phi)], 3 * l);
  });
  const lams = [0.9, 1.1, 1.25];
  const cases: [string, readonly TieOrders[] | undefined][] = [
    ['every tie', undefined],
    ['no curvature tie at the tuck edge', [BOTH, BOTH, [1]]],
    ['tangent ties only at the apex and the tuck edge', [BOTH, [1], [1]]],
    ['no ties at the apex and the tuck edge', [BOTH, [], []]],
  ];
  for (const [name, keep] of cases)
    it(`${name}: the solve is sound, the apex is vertical on both sides, the ties kept hold`, () => {
      const col = new Float64Array(4 * V.count);
      const rep = solveFairInto(chainSolver(lay, lams, undefined, keep), values.slice(), col);
      expect(rep.constraintResidual).toBeLessThan(5e-8);
      const pts = new Float64Array(3 * V.count);
      for (let j = 0; j < V.count; j++)
        for (let a = 0; a < 3; a++) pts[3 * j + a] = col[4 * j + a]! / col[4 * j + 3]!;
      const curve = makeCurve({ dim: 3, basis: V, points: pts });
      for (const side of ['left', 'right'] as const) {
        const d = curveDerivatives(curve, 2, 1, side)[1]!;
        expect(Math.abs(d.x)).toBeLessThan(1e-7);
        expect(Math.abs(d.y)).toBeLessThan(1e-7);
        expect(Math.abs(d.z)).toBeGreaterThan(0.1);
      }
      SEAMS.forEach((s, k) => {
        const L = curveDerivatives(curve, s, 2, 'left');
        const R = curveDerivatives(curve, s, 2, 'right');
        for (const order of keep?.[k] ?? BOTH)
          for (const a of ['x', 'y', 'z'] as const)
            expect(Math.abs(R[order]![a] - lams[k]! ** order * L[order]![a])).toBeLessThan(1e-6);
      });
    });
});

describe("a notched tail's seam and stringer end, on cubics whose x is known in closed form", () => {
  const B = clampedBasis(3, [0, 0, 0, 0, 1, 1, 1, 1]);
  /** A cubic Bezier with these control x values (equal steps make x linear in s); y runs on, z is 7. */
  const plan = (xs: number[]) =>
    makeCurve({ dim: 2, basis: B, points: Float64Array.from(xs.flatMap((x, i) => [x, i])) });
  const space = (xs: number[]) =>
    makeCurve({ dim: 3, basis: B, points: Float64Array.from(xs.flatMap((x, i) => [x, i, 7])) });
  const xOf = (c: { dim: number } & Parameters<typeof curvePoint>[0], s: number): number =>
    (curvePoint(c, s) as { x: number }).x;
  /** x(s) falls from 40 to a least 4.4 at s 0.731 (a wing tip) and rises to 11 at s = 1 (the crotch). */
  const NOTCHED = [40, 12, -6, 11];
  /** x(s) falls from 40 to 0 and never turns back: an ordinary tail. */
  const ORDINARY = [40, 26, 12, 0];
  const ZONE = 16.5;

  it('puts the seam at the first s where the outline reaches the zone, on the way to the wing tip', () => {
    const O = plan(NOTCHED);
    const s = tailSeam(O, ZONE, 0.95);
    expect(Math.abs(xOf(O, s) - ZONE)).toBeLessThan(1e-9);
    // before it the outline is further from the tail than the zone, after it nearer
    for (let q = 0; q < 200; q++) expect(xOf(O, (s * q) / 200)).toBeGreaterThan(ZONE - 1e-9);
    expect(xOf(O, s + 1e-3)).toBeLessThan(ZONE);
    expect(s).toBeLessThan(0.7314);
  });

  it('keeps the given seam on a tail that is not notched', () => {
    expect(tailSeam(plan(ORDINARY), 0, 0.95)).toBe(0.95);
  });

  it('refuses a zone that does not reach past the crotch', () => {
    expect(() => tailSeam(plan(NOTCHED), 10, 0.95)).toThrow();
  });

  it("ends the stringer where its x first reaches the crotch's: x = 40 - 30 s is 11 at s = 29/30", () => {
    const stringer = space([40, 30, 20, 10]);
    expect(Math.abs(stringerEnd(stringer, space(NOTCHED), 0.85, 1) - 29 / 30)).toBeLessThan(1e-12);
  });

  it('ends the stringer at the tip on a tail that is not notched', () => {
    expect(stringerEnd(space([40, 30, 20, 10]), space(ORDINARY), 0.85, 1)).toBe(1);
  });
});
