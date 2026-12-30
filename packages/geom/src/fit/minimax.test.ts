// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { isGeomError } from '../errors';
import { minimaxFit } from './minimax';

/** Even places from -1 to 1, a multiple of 6 of steps, so that they hold every place where the errors below are greatest. */
const PLACES = Array.from({ length: 61 }, (_, i) => i / 30 - 1);
const powers = (n: number) => PLACES.flatMap((t) => Array.from({ length: n }, (_, j) => t ** j));
/** Where the error is flat round its greatest places the two numbers meet slowly, about as 0.2 over the passes. */
const NEAR = { tolerance: 1e-3, maxPasses: 400 };

describe('minimaxFit', () => {
  // the best polynomial under t^n is t^n less a Chebyshev polynomial, which is 2^(1-n) off (n = 2: 1/2, n = 3: 3t/4)
  it.each([
    [2, 1 / 2, [1 / 2, 0]],
    [3, 1 / 4, [0, 3 / 4, 0]],
  ] as const)('is as near t^%i as Chebyshev says', (n, off, x) => {
    const r = minimaxFit(powers(n), PLACES.map((t) => t ** n), NEAR); // prettier-ignore
    if (!r.ok) throw new Error('refused');
    expect(r.issues).toEqual([]);
    // on either side of the true one, and as near each other as was asked
    expect(r.value.bound).toBeLessThanOrEqual(off + 1e-12);
    expect(r.value.maxError).toBeGreaterThanOrEqual(off - 1e-12);
    expect(r.value.maxError - r.value.bound).toBeLessThanOrEqual(NEAR.tolerance);
    x.forEach((v, j) => expect(r.value.x[j]).toBeCloseTo(v, 1));
  });

  it('keeps a row nearer that is given a smaller limit', () => {
    // one number for 0 and for 1, the second within a third of what the first may be off
    const r = minimaxFit([1, 3], [0, 3], NEAR);
    expect(r.ok && r.value.x[0]).toBeCloseTo(3 / 4, 2);
  });

  it('meets what can be met, at once', () => {
    const r = minimaxFit(powers(3), PLACES.map((t) => 2 - t + 3 * t * t), { ...NEAR, maxPasses: 1 }); // prettier-ignore
    if (!r.ok) throw new Error('refused');
    expect(r.issues).toEqual([]);
    expect(r.value.maxError).toBeLessThan(1e-13);
  });

  it('says how far it got when it has to stop', () => {
    const r = minimaxFit(powers(2), PLACES.map((t) => t ** 2), { ...NEAR, maxPasses: 2 }); // prettier-ignore
    if (!r.ok) throw new Error('refused');
    expect(r.issues.map((i) => i.code)).toEqual(['not-converged']);
    expect(r.value.bound).toBeLessThan(1 / 2);
    expect(r.value.maxError).toBeGreaterThan(1 / 2);
  });

  it('refuses rows that do not settle it', () => {
    const twice = minimaxFit([1, 2, 2, 4, 3, 6], [1, 2, 4], NEAR);
    expect(!twice.ok && twice.issues[0]!.code).toBe('singular-system');
    let thrown: unknown;
    try {
      minimaxFit([1, 2, 3], [1, 2], NEAR);
    } catch (e) {
      thrown = e;
    }
    expect(isGeomError(thrown, 'size-mismatch')).toBe(true);
  });
});
