// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Conditioned dense linear least squares. The one solver kernel code reaches for when a
 * fit is a linear problem; do not grow a second one elsewhere.
 *
 * Householder QR with column-norm checking, never the normal equations: forming AᵀA
 * squares the condition number, which is how a fit that should be fine ends up
 * returning noise.
 */

export interface LeastSquaresResult {
  /** The minimiser of ‖A·x − b‖₂. */
  readonly x: number[];
  /** Ratio of the smallest to the largest |R[i][i]|: a cheap lower bound on 1/cond(A). */
  readonly conditionRatio: number;
}

/**
 * Solve min ‖A·x − b‖₂ for a rows×cols matrix (rows ≥ cols). A column whose R diagonal
 * falls below `rankTol · max|R_ii|` is rank-deficient and gets x = 0 rather than a
 * huge, meaningless value. Callers who need a unique answer add a ridge row.
 * Returns null for a dimension mismatch or a non-finite input.
 */
export const solveLeastSquares = (
  a: readonly (readonly number[])[],
  b: readonly number[],
  rankTol = 1e-12,
): LeastSquaresResult | null => {
  const m = a.length;
  const n = m > 0 ? a[0]!.length : 0;
  if (m < n || b.length !== m) return null;
  if (n === 0) return { x: [], conditionRatio: 1 };
  const r = a.map((row) => row.slice());
  const q = b.slice();
  for (const row of r) for (const v of row) if (!Number.isFinite(v)) return null;
  for (const v of q) if (!Number.isFinite(v)) return null;

  for (let k = 0; k < n; k++) {
    let norm = 0;
    for (let i = k; i < m; i++) norm = Math.hypot(norm, r[i]![k]!);
    if (norm === 0) continue;
    const alpha = r[k]![k]! > 0 ? -norm : norm;
    // Householder vector v = x − alpha·e1, applied as H = I − 2vvᵀ/vᵀv.
    const v = new Array<number>(m - k);
    for (let i = k; i < m; i++) v[i - k] = r[i]![k]!;
    v[0]! -= alpha;
    let vv = 0;
    for (const e of v) vv += e * e;
    if (vv === 0) continue;
    for (let j = k; j < n; j++) {
      let dot = 0;
      for (let i = k; i < m; i++) dot += v[i - k]! * r[i]![j]!;
      const f = (2 * dot) / vv;
      for (let i = k; i < m; i++) r[i]![j]! -= f * v[i - k]!;
    }
    let dot = 0;
    for (let i = k; i < m; i++) dot += v[i - k]! * q[i]!;
    const f = (2 * dot) / vv;
    for (let i = k; i < m; i++) q[i]! -= f * v[i - k]!;
  }

  let maxDiag = 0;
  let minDiag = Infinity;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(r[i]![i]!);
    if (d > maxDiag) maxDiag = d;
    if (d < minDiag) minDiag = d;
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    const d = r[i]![i]!;
    if (!(Math.abs(d) > rankTol * maxDiag)) continue;
    let s = q[i]!;
    for (let j = i + 1; j < n; j++) s -= r[i]![j]! * x[j]!;
    x[i] = s / d;
  }
  return { x, conditionRatio: maxDiag > 0 ? minDiag / maxDiag : 0 };
};
