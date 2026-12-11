// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the loop's local feature size (`trim/loop.ts`, `buildLoop`) two ways, to say what the
 * seconds in the study's compile are and what they could be (docs/design/compile-perf.md, T1 and T4).
 *
 * `lfsBrute` is `buildLoop`'s own loop, copied here so that it can be timed alone and checked against:
 * for every vertex i the smallest `(dx^2 + dy^2) / (2 inward)` over every other vertex j (the radius
 * of the disc tangent to the loop at i that touches the loop at j), capped. O(n^2).
 *
 * `lfsExact` gives the same numbers, bit for bit, by looking only near each vertex (not O(n): compile-perf.md, T4). A vertex j can lower the size only if
 * its value is below the size so far, and `value < r` is the disc of radius r tangent at i (centre
 * x_i + r n_i): only the vertices inside that disc need a look. A grid over the vertices finds them. The
 * radius starts from the neighbour's answer (the size changes slowly along the loop) and doubles until
 * a vertex inside the disc gives a value below it; a value taken is a minimum over every vertex that
 * could beat it, so it is the brute force's minimum, and the same expression computes it.
 */
import { TRIM } from '../../params';
import type { Loop } from '../../trim/loop';

type LoopXY = Pick<Loop, 'n' | 'x' | 'y' | 'nx' | 'ny'>;

/** `buildLoop`'s local feature size, as it computes it. */
export function lfsBrute(L: LoopXY): Float64Array {
  const { n, x, y, nx, ny } = L;
  const lfs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let size: number = TRIM.featureCap;
    for (let j = 0; j < n; j++) {
      const gap = Math.abs(j - i);
      if (gap < TRIM.featureSkip || gap > n - TRIM.featureSkip) continue;
      const dx = x[j]! - x[i]!;
      const dy = y[j]! - y[i]!;
      const inward = dx * nx[i]! + dy * ny[i]!;
      if (inward > TRIM.featureInside) size = Math.min(size, (dx * dx + dy * dy) / (2 * inward));
    }
    lfs[i] = size;
  }
  return lfs;
}

/** The same numbers by the disc search (module comment). `cell` is the grid's cell size (cm). */
export function lfsExact(L: LoopXY, cell = 8): Float64Array {
  const { n, x, y, nx, ny } = L;
  const cap: number = TRIM.featureCap;
  const key = (a: number, b: number): number => a * 1_000_003 + b;
  const grid = new Map<number, number[]>();
  for (let j = 0; j < n; j++) {
    const k = key(Math.floor(x[j]! / cell), Math.floor(y[j]! / cell));
    const l = grid.get(k);
    if (l === undefined) grid.set(k, [j]);
    else l.push(j);
  }
  const lfs = new Float64Array(n);
  let guess = 1;
  for (let i = 0; i < n; i++) {
    let r = Math.min(cap, guess);
    for (;;) {
      // the disc of radius r tangent at i, inward: centre x_i + r n_i
      const cx = x[i]! + r * nx[i]!;
      const cy = y[i]! + r * ny[i]!;
      let best: number = cap;
      const x0 = Math.floor((cx - r) / cell);
      const x1 = Math.floor((cx + r) / cell);
      const y0 = Math.floor((cy - r) / cell);
      const y1 = Math.floor((cy + r) / cell);
      for (let a = x0; a <= x1; a++)
        for (let b = y0; b <= y1; b++) {
          const l = grid.get(key(a, b));
          if (l === undefined) continue;
          for (const j of l) {
            const gap = Math.abs(j - i);
            if (gap < TRIM.featureSkip || gap > n - TRIM.featureSkip) continue;
            const dx = x[j]! - x[i]!;
            const dy = y[j]! - y[i]!;
            const inward = dx * nx[i]! + dy * ny[i]!;
            if (inward > TRIM.featureInside)
              best = Math.min(best, (dx * dx + dy * dy) / (2 * inward));
          }
        }
      // every vertex whose value is below r lies in the disc (a margin for rounding): a smaller best is the minimum
      if (best < r * (1 - 1e-6) || r >= cap) {
        lfs[i] = best;
        break;
      }
      r = Math.min(cap, 2 * r);
    }
    guess = 1.25 * lfs[i]! + 0.1;
  }
  return lfs;
}

/**
 * `lfsBrute` with the three constants read once, before the loops. The test runner turns every read of an
 * imported `TRIM` into a getter call; a bundle (the app) keeps `TRIM` a constant of the module. The same
 * arithmetic in the same order, so the same bits: the time is the loop's own (compile-perf.md, T1).
 */
export function lfsHoisted(L: LoopXY): Float64Array {
  const { n, x, y, nx, ny } = L;
  const cap: number = TRIM.featureCap;
  const skip: number = TRIM.featureSkip;
  const inside: number = TRIM.featureInside;
  const lfs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let size = cap;
    for (let j = 0; j < n; j++) {
      const gap = Math.abs(j - i);
      if (gap < skip || gap > n - skip) continue;
      const dx = x[j]! - x[i]!;
      const dy = y[j]! - y[i]!;
      const inward = dx * nx[i]! + dy * ny[i]!;
      if (inward > inside) size = Math.min(size, (dx * dx + dy * dy) / (2 * inward));
    }
    lfs[i] = size;
  }
  return lfs;
}
