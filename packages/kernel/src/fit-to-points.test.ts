import { describe, expect, it } from 'vitest';
import { splineFromKnots, valueAt, type Spline } from './bezier-spline';
import { fitSplineToPoints } from './fit-to-points';
import { knot, knotLock } from './knot';
import { solveLeastSquares } from './numerics';
import { vec2 } from './vec2';

/** Continuous-knot curve on x = 0, 5, 10 with handles at thirds, heights from `y`. */
const thirds = (xs: number[], ys: number[], slopes: number[]): Spline =>
  splineFromKnots(
    xs.map((x, i) => {
      const h = (i > 0 ? x - xs[i - 1]! : xs[1]! - x) / 3;
      const hn = (i < xs.length - 1 ? xs[i + 1]! - x : x - xs[i - 1]!) / 3;
      return knot(
        vec2(x, ys[i]!),
        vec2(x - h, ys[i]! - slopes[i]! * h),
        vec2(x + hn, ys[i]! + slopes[i]! * hn),
      );
    }),
  );

const f = (x: number) => 2 + 0.3 * x - 0.02 * x * x; // quadratic: exactly representable
const fp = (x: number) => 0.3 - 0.04 * x;
const flat = thirds([0, 5, 10], [f(0), 1, f(10)], [0, 0, 0]);
const samples = [0.5, 1.5, 3, 4.2, 5.5, 6.5, 8, 9.5].map((x) => vec2(x, f(x)));

describe('numerics.solveLeastSquares', () => {
  it('recovers an exact solution and the least-squares line of noisy data', () => {
    const exact = solveLeastSquares(
      [
        [1, 0],
        [0, 1],
        [1, 1],
      ],
      [1, 2, 3],
    );
    expect(exact!.x[0]).toBeCloseTo(1, 12);
    expect(exact!.x[1]).toBeCloseTo(2, 12);
    // y = 1 + 2x with symmetric noise: slope/intercept of the line through the means.
    const r = solveLeastSquares(
      [
        [1, 0],
        [1, 1],
        [1, 2],
        [1, 3],
      ],
      [1, 3.1, 4.9, 7.0],
    );
    expect(r!.x[1]).toBeCloseTo(1.98, 10);
  });
  it('rejects bad dimensions', () => {
    expect(solveLeastSquares([[1, 2]], [1])).toBeNull();
  });
});

describe('fitSplineToPoints', () => {
  it('recovers a curve of its own family at full strength (analytic oracle)', () => {
    const r = fitSplineToPoints(flat, samples, 1);
    if (!r.ok) throw new Error(r.reason);
    for (let x = 0.1; x < 10; x += 0.37) {
      expect(Math.abs(valueAt(r.spline, x) - f(x))).toBeLessThan(1e-8);
    }
    expect(r.report.maxAfter).toBeLessThan(1e-8);
    expect(r.report.maxBefore).toBeGreaterThan(0.5);
  });

  it('keeps knot x, end heights and C1 continuity', () => {
    const r = fitSplineToPoints(flat, samples, 1);
    if (!r.ok) throw new Error(r.reason);
    r.spline.knots.forEach((k, i) => {
      const o = flat.knots[i]!;
      expect(k.end.x).toBe(o.end.x);
      expect(k.tangentToPrev.x).toBe(o.tangentToPrev.x);
      expect(k.tangentToNext.x).toBe(o.tangentToNext.x);
    });
    expect(r.spline.knots[0]!.end.y).toBe(flat.knots[0]!.end.y);
    expect(r.spline.knots[2]!.end.y).toBe(flat.knots[2]!.end.y);
    const k = r.spline.knots[1]!;
    const sp = (k.end.y - k.tangentToPrev.y) / (k.end.x - k.tangentToPrev.x);
    const sn = (k.tangentToNext.y - k.end.y) / (k.tangentToNext.x - k.end.x);
    expect(sp).toBeCloseTo(sn, 12);
    expect(sn).toBeCloseTo(fp(5), 7);
  });

  it('strength 0 returns the curve itself; strength moves the fit monotonically toward the points', () => {
    const zero = fitSplineToPoints(flat, samples, 0);
    if (!zero.ok) throw new Error(zero.reason);
    expect(zero.spline).toBe(flat);
    let last = Infinity;
    for (const s of [0.1, 0.3, 0.6, 0.9, 1]) {
      const r = fitSplineToPoints(flat, samples, s);
      if (!r.ok) throw new Error(r.reason);
      expect(r.report.rmsAfter).toBeLessThan(last);
      last = r.report.rmsAfter;
    }
  });

  it('averages noise rather than interpolating it when there are more points than freedom', () => {
    const noisy = samples.map((p, i) => vec2(p.x, p.y + (i % 2 ? 0.02 : -0.02)));
    const r = fitSplineToPoints(flat, noisy, 1);
    if (!r.ok) throw new Error(r.reason);
    // Closer to the true curve than the points themselves are.
    for (const p of samples) expect(Math.abs(valueAt(r.spline, p.x) - f(p.x))).toBeLessThan(0.02);
    expect(r.report.maxAfter).toBeGreaterThan(1e-3);
  });

  it('keeps a locked handle direction', () => {
    const k = flat.knots.map((kk, i) =>
      i === 1
        ? knot(
            kk.end,
            kk.tangentToPrev,
            kk.tangentToNext,
            true,
            false,
            knotLock(vec2(-1, 0), vec2(1, 0)),
          )
        : kk,
    );
    const locked = splineFromKnots(k);
    const r = fitSplineToPoints(locked, samples, 1);
    if (!r.ok) throw new Error(r.reason);
    const m = r.spline.knots[1]!;
    expect(m.tangentToPrev.y).toBeCloseTo(m.end.y, 12);
    expect(m.tangentToNext.y).toBeCloseTo(m.end.y, 12);
  });

  it('skips points outside the curve and reports failures instead of throwing', () => {
    const r = fitSplineToPoints(flat, [...samples, vec2(-1, 0), vec2(11, 0)], 1);
    if (!r.ok) throw new Error(r.reason);
    expect(r.report.skipped).toBe(2);
    expect(fitSplineToPoints(flat, [vec2(-1, 0)], 1)).toEqual({ ok: false, reason: 'no-points' });
    const folded = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(4, 1)),
      knot(vec2(3, 0), vec2(2, 1), vec2(3, 0)),
    ]);
    expect(fitSplineToPoints(folded, [vec2(1, 0)], 1)).toEqual({
      ok: false,
      reason: 'not-single-valued',
    });
  });
});
