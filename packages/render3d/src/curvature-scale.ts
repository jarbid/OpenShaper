// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A surface with its curvature at every vertex, as the 3D view paints it, and the scale it is painted to. Pure: no
 * three.js, no DOM, so a worker can use it.
 */

/**
 * Radii are capped here (cm) so a flat spot stays a finite number on the GPU. A
 * hundred metres is flat for any purpose on a surfboard.
 */
export const MAX_RADIUS = 1e4;
/**
 * Area-weighted percentiles behind the display scales.
 *
 * Not the extremes: the single most curved point — a pinched tip, the last
 * millimetre of a nose — would set the scale and wash everything else out to grey.
 * And not the 95th percentile either, which sounds robust but on a surfboard lands
 * on the rails: they are a tenth or more of the area and fifty times as curved as
 * the deck and bottom, so a ±95% scale paints the whole deck and bottom flat grey
 * and hides exactly the jumps at the stations this view exists to show. At the
 * 80th, the broad surfaces fill the ramp and the rails saturate — rail curvature is
 * what the rail-radius mode is for. (Measured on the golden boards: |H| is about
 * 0.003/cm at the median, 0.01 at the 80th percentile and 0.25 at the 95th.)
 */
export const SCALE_PERCENTILE = 0.8;
/** Rail radius: the tight end of the ramp, and where it reaches the flat end. */
export const RADIUS_PERCENTILES: readonly [tight: number, flat: number] = [0.02, 0.5];

/** Robust display scales for the three modes. */
export interface CurvatureScale {
  /** Symmetric limit for mean curvature, 1/cm. Colours saturate at ±this. */
  readonly mean: number;
  /**
   * Symmetric limit for Gaussian curvature, 1/cm². The view maps Gaussian
   * curvature through `sign(K)·sqrt(|K|)` — one over the radius of a ball that
   * curved — so it saturates at ±`sqrt(gaussian)` on that scale.
   */
  readonly gaussian: number;
  /** Rail radius range, cm: tightest colour at or below [0], lightest at or above [1]. */
  readonly radius: readonly [number, number];
}

export interface CurvatureMesh {
  /** Vertex positions, board cm (tail at x = 0), not centred. */
  readonly positions: Float32Array;
  /** Exact outward unit normals. */
  readonly normals: Float32Array;
  /** Mean curvature, 1/cm, positive where convex. */
  readonly mean: Float32Array;
  /** Gaussian curvature, 1/cm²: positive on a dome, negative on a saddle. */
  readonly gaussian: Float32Array;
  /** Minimum radius of curvature, 1/max(|k1|, |k2|), cm, capped at {@link MAX_RADIUS}. */
  readonly minRadius: Float32Array;
  readonly indices: Uint32Array;
  /** The first this-many indices are the hull; the end caps follow. */
  readonly hullIndexCount: number;
  readonly scale: CurvatureScale;
  /** Grid rows along the board (a crease counts twice), for diagnostics and tests. */
  readonly rows: number;
  /** Grid columns around one half-ring. */
  readonly cols: number;
  /** Knots sampled from both sides: the station creases. */
  readonly creases: number;
}

/** Histogram resolution of {@link weightedQuantiles}: bins per factor of two (~1% error). */
const BINS_PER_OCTAVE = 32;
const MIN_LOG2 = -64;
const MAX_LOG2 = 32;

/**
 * Weighted quantiles of non-negative `values` (magnitudes, radii), one per `qs`.
 *
 * A log-spaced histogram rather than a sort: these feed a colour scale, where 1%
 * is invisible, and the curvature of a board spans eight orders of magnitude, so
 * linear bins would not do. O(n) instead of a 40 ms comparator sort per quantity.
 * Zero (and anything below 2^-64) counts in the lowest bin; entries with no
 * weight or a non-finite value are skipped.
 */
export const weightedQuantiles = (
  values: ArrayLike<number>,
  weights: ArrayLike<number>,
  qs: readonly number[],
): number[] => {
  const bins = (MAX_LOG2 - MIN_LOG2) * BINS_PER_OCTAVE;
  const hist = new Float64Array(bins);
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    const w = weights[i]!;
    const x = values[i]!;
    if (!(w > 0) || !Number.isFinite(x)) continue;
    const b = x > 0 ? Math.floor((Math.log2(x) - MIN_LOG2) * BINS_PER_OCTAVE) : 0;
    const k = Math.max(0, Math.min(bins - 1, b));
    hist[k] = hist[k]! + w;
    total += w;
  }
  return qs.map((q) => {
    if (!(total > 0)) return 0;
    const target = q * total;
    let acc = 0;
    let b = 0;
    for (; b < bins - 1; b++) {
      acc += hist[b]!;
      if (acc >= target) break;
    }
    // The bin's geometric centre.
    return 2 ** (MIN_LOG2 + (b + 0.5) / BINS_PER_OCTAVE);
  });
};
