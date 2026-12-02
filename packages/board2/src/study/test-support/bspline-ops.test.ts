// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Oracles for the study's B-spline operations: each result is compared with the quantity it
 * claims to be, evaluated independently (a pointwise product, the chain's own evaluator,
 * `alongAt`), at points the construction did not use.
 */
import { clampedBasis, curvePoint, knotContinuity, makeCurve } from '@openshaper/geom';
import type { ClampedCurve } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { chainEval, compileChain } from '../../chain';
import { alongAt, quinticAlong } from '../../trim/along';
import type { Chain } from '../../types';
import { chainCurve, hermiteQuintic, interiorBreaks, productCurve, sumCurves } from './bspline-ops';

/** Agreement asked of an exact construction evaluated in double precision, in the curves' units. */
const EXACT = 1e-12;
/** Off-construction parameters at which every oracle is read. */
const PROBES = Array.from({ length: 97 }, (_, i) => (i + 0.37) / 97.37);

const curve1 = (degree: number, knots: number[], points: number[]): ClampedCurve<1> =>
  makeCurve({ dim: 1, basis: clampedBasis(degree, knots), points }) as ClampedCurve<1>;

describe('productCurve', () => {
  it('is the pointwise product, with the summed degree', () => {
    const a = curve1(3, [0, 0, 0, 0, 0.3, 0.6, 1, 1, 1, 1], [1, 2, -1, 0.5, 3, 2]);
    const b = makeCurve({
      dim: 2,
      basis: clampedBasis(2, [0, 0, 0, 0.45, 0.6, 1, 1, 1]),
      points: [0, 1, 2, -1, 1, 4, 3, 0, -2, 2],
    }) as ClampedCurve<2>;
    const ab = productCurve(a, b);
    expect(ab.basis.degree).toBe(5);
    for (const t of PROBES) {
      const pa = curvePoint(a, t);
      const pb = curvePoint(b, t);
      const p = curvePoint(ab, t);
      expect(Math.abs(p.x - pa * pb.x)).toBeLessThan(EXACT * 100);
      expect(Math.abs(p.y - pa * pb.y)).toBeLessThan(EXACT * 100);
    }
  });

  it('keeps only the knots its continuity needs', () => {
    // C2 cubic times C1 quadratic: C1 at the quadratic's knot (multiplicity 4 of degree 5), C2 at the cubic's (3)
    const a = curve1(3, [0, 0, 0, 0, 0.5, 1, 1, 1, 1], [1, 2, 0, 1, 2]);
    const b = curve1(2, [0, 0, 0, 0.25, 1, 1, 1], [1, 0, 2, 1]);
    const ab = productCurve(a, b);
    const m = (x: number): number => Array.from(ab.basis.knots).filter((k) => k === x).length;
    expect(interiorBreaks(ab.basis)).toEqual([0.25, 0.5]);
    expect(m(0.25)).toBe(4);
    expect(m(0.5)).toBe(3);
  });
});

describe('sumCurves', () => {
  it('is the pointwise sum of curves on different bases', () => {
    const a = curve1(3, [0, 0, 0, 0, 0.3, 1, 1, 1, 1], [1, 2, -1, 0.5, 3]);
    const b = curve1(1, [0, 0, 0.7, 1, 1], [2, -2, 1]);
    const s = sumCurves([a, b]);
    for (const t of PROBES) {
      expect(Math.abs(curvePoint(s, t) - curvePoint(a, t) - curvePoint(b, t))).toBeLessThan(
        EXACT * 10,
      );
    }
  });
});

/** A three-segment chain with one smooth knot (handles collinear, lengths 1 : 3) and one corner. */
const CHAIN: Chain = {
  knots: [
    { p: [0, 0], in: [0, 0], out: [0.2, 0], smooth: true },
    { p: [0.5, -0.05], in: [0.4, -0.05], out: [0.8, -0.05], smooth: true },
    { p: [0.9, 0.1], in: [0.85, 0.0], out: [0.97, 0.15], smooth: false },
    { p: [1, 0.4], in: [1, 0.3], out: [1, 0.4], smooth: true },
  ],
};

describe('chainCurve', () => {
  it('on even intervals, is the chain at its own parameter', () => {
    const ch = compileChain(CHAIN);
    const c = chainCurve(CHAIN, false);
    const out = new Float64Array(2);
    for (const t of PROBES) {
      chainEval(ch, 3 * t, 0, out, 0);
      const p = curvePoint(c, t);
      expect(Math.hypot(p.x - out[0]!, p.y - out[1]!)).toBeLessThan(EXACT);
    }
  });

  it('with C1 intervals, is the same point set and C1 at the smooth knot, a corner at the corner', () => {
    const ch = compileChain(CHAIN);
    const c = chainCurve(CHAIN, true);
    const breaks = interiorBreaks(c.basis);
    expect(breaks.length).toBe(2);
    // each point of the C1 curve lies on the chain: the segment is the same cubic, re-timed
    const dense: number[] = [];
    const out = new Float64Array(2);
    for (let i = 0; i <= 3000; i++) {
      chainEval(ch, (3 * i) / 3000, 0, out, 0);
      dense.push(out[0]!, out[1]!);
    }
    for (const t of PROBES) {
      const p = curvePoint(c, t);
      let best = Infinity;
      for (let j = 0; j < dense.length; j += 2) {
        best = Math.min(best, Math.hypot(p.x - dense[j]!, p.y - dense[j + 1]!));
      }
      // the dense chain's chord spacing bounds the distance to it
      expect(best).toBeLessThan(1e-3);
    }
    expect(knotContinuity(c, breaks[0]!).parametric).toBeGreaterThanOrEqual(1);
    expect(knotContinuity(c, breaks[1]!).geometric).toBe(0);
  });
});

describe('hermiteQuintic', () => {
  it('is alongAt between the end stations, C2 at the stations', () => {
    const xs = Float64Array.of(0.5, 20, 33, 80, 120);
    const q = Float64Array.of(1, 0, 3, 2, 2.5, 1, 0.2, 4, -1, 3);
    const along = quinticAlong(xs, q, 2);
    const out = new Float64Array(2);
    for (let k = 0; k < 2; k++) {
      const c = hermiteQuintic(along, k);
      expect(c.basis.degree).toBe(5);
      for (const t of PROBES) {
        alongAt(along, 0.5 + t * 119.5, out);
        expect(Math.abs(curvePoint(c, t) - out[k]!)).toBeLessThan(EXACT * 10);
      }
      // degree 5 with every station knot of multiplicity 3: C2 there (knotContinuity takes 2D and 3D only)
      for (const x of interiorBreaks(c.basis)) {
        expect(Array.from(c.basis.knots).filter((v) => v === x).length).toBe(3);
      }
    }
  });
});
