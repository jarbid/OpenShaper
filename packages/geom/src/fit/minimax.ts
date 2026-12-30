// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The least greatest error: `min over x of max_k |A_k x − b_k|` (discrete Chebyshev approximation) for a small dense
 * linear model. Divide a row and its target by a limit of its own to give it one.
 *
 * Method: Lawson's iteration (C. L. Lawson, *Contributions to the theory of linear least maximum approximation*, 1961).
 * Weighted least squares by Householder QR, each row's weight then multiplied by its error, until the rows that decide
 * the result are the only ones that count.
 *
 * It says how good it is. With weights `w ≥ 0` that add up to 1, `Σ w_k (A_k x − b_k)²` is at most the square of the
 * greatest error of the same `x`. So the root of its least value is a bound that no `x` can get under, whatever the
 * weights are, and the iteration stops when the greatest error is within `tolerance` of the best bound found.
 *
 * A row that happens to be met exactly loses its weight for good. If it is needed after all, the two numbers do not meet,
 * and the result carries a `not-converged` warning.
 */
import { errResult, fail, okResult } from '../errors';
import { householderLsq } from '../linalg/dense';
import { resolveTolerances } from '../tolerance';
import type { Tolerances } from '../tolerance';
import type { GeomIssue, Result } from '../types';

export interface MinimaxFit {
  readonly x: Float64Array;
  /** The greatest `|A_k x − b_k|`. */
  readonly maxError: number;
  /** No other `x` has a greatest error under this. */
  readonly bound: number;
}

/**
 * `rows` is `A`, row after row, one for each of the `targets`. Fails with `singular-system` where the rows do not settle
 * `x` (Householder QR's rank test, `tol.pivotRel`).
 */
export function minimaxFit(
  rows: ArrayLike<number>,
  targets: ArrayLike<number>,
  opts: {
    readonly tolerance: number;
    readonly maxPasses: number;
    readonly tol?: Partial<Tolerances>;
  },
): Result<MinimaxFit> {
  const m = targets.length;
  const n = rows.length / m;
  if (!Number.isInteger(n) || n < 1 || m < n)
    fail('size-mismatch', `${rows.length} coefficients do not make ${m} rows of at most ${m}`);
  const { pivotRel } = resolveTolerances(opts.tol);
  let weights = new Float64Array(m).fill(1 / m);
  let best: MinimaxFit | undefined;
  for (let pass = 0; pass < opts.maxPasses; pass++) {
    const root = weights.map(Math.sqrt);
    const x = householderLsq(
      m,
      n,
      Float64Array.from({ length: m * n }, (_, i) => root[Math.floor(i / n)]! * rows[i]!),
      root.map((w, k) => w * targets[k]!),
      1,
      pivotRel,
    );
    if (x === null) break;
    const errors = root.map((_, k) => {
      let sum = -targets[k]!;
      for (let j = 0; j < n; j++) sum += rows[k * n + j]! * x[j]!;
      return Math.abs(sum);
    });
    const maxError = Math.max(...errors);
    const bound = Math.max(best?.bound ?? 0, Math.hypot(...errors.map((e, k) => root[k]! * e)));
    best = Object.freeze(
      best && best.maxError <= maxError ? { ...best, bound } : { x, maxError, bound },
    );
    if (best.maxError - bound <= opts.tolerance) return okResult(best);
    const sum = errors.reduce((s, e, k) => s + weights[k]! * e, 0);
    weights = weights.map((w, k) => (w * errors[k]!) / sum);
  }
  if (!best) {
    const message = 'the rows do not determine every coefficient';
    return errResult([{ code: 'singular-system', severity: 'error', message }]);
  }
  const issue: GeomIssue = {
    code: 'not-converged',
    severity: 'warning',
    message: `the greatest error is ${best.maxError}, and at least ${best.bound}`,
    value: best.maxError - best.bound,
  };
  return okResult(best, [issue]);
}
