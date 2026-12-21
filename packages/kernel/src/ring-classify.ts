// SPDX-License-Identifier: GPL-3.0-or-later
import { TUCK_ANGLE_DEG, TUCK_FADE_CM } from './analysis-tolerances';

/**
 * Where the bottom of a section ends, for the concave-depth field.
 *
 * `ys`/`zs` walk ONE half of a section from its bottom centreline outward and up
 * (y = distance from the stringer, z = height). The tuck is the point where the
 * profile has turned `TUCK_ANGLE_DEG` up from horizontal; everything before it is
 * the bottom. Sections are symmetric, so the chord between the two tucks is
 * horizontal at the tuck's height and depth = z − tuckZ.
 *
 * Returns, per point, a weight (1 on the bottom, fading to 0 over `TUCK_FADE_CM` of
 * arc past the tuck) and the tuck height. A profile that never turns that far
 * (an end section) has no tuck: weight 0 everywhere.
 */
export function classifyHalfRing(
  ys: readonly number[],
  zs: readonly number[],
): { tuckY: number; tuckZ: number; weights: number[] } {
  const n = ys.length;
  const weights = new Array<number>(n).fill(0);
  const limit = Math.tan((TUCK_ANGLE_DEG * Math.PI) / 180);
  // A segment's secant slope is the profile's slope at its midpoint, so the crossing is
  // interpolated between the previous segment's midpoint and this one's.
  let prevSlope = -Infinity;
  let prevY = ys[0] ?? 0;
  let prevZ = zs[0] ?? 0;
  for (let i = 1; i < n; i++) {
    const dy = ys[i]! - ys[i - 1]!;
    const dz = zs[i]! - zs[i - 1]!;
    // Steepness of this segment as dz/dy; a vertical (dy <= 0) segment is infinitely steep.
    const slope = dy > 1e-12 ? dz / dy : dz > 0 ? Infinity : 0;
    const midY = (ys[i]! + ys[i - 1]!) / 2;
    const midZ = (zs[i]! + zs[i - 1]!) / 2;
    if (slope >= limit) {
      let tuckY = midY;
      let tuckZ = midZ;
      if (i > 1 && Number.isFinite(slope) && slope > prevSlope) {
        const t = Math.min(1, Math.max(0, (limit - prevSlope) / (slope - prevSlope)));
        tuckY = prevY + t * (midY - prevY);
        tuckZ = prevZ + t * (midZ - prevZ);
      }
      // Bottom: every vertex up to the tuck; fade by arc length beyond it.
      let arc = 0;
      let lastY = tuckY;
      let lastZ = tuckZ;
      for (let j = 0; j < n; j++) {
        if (ys[j]! <= tuckY && j < i) {
          weights[j] = 1;
          continue;
        }
        arc += Math.hypot(ys[j]! - lastY, zs[j]! - lastZ);
        lastY = ys[j]!;
        lastZ = zs[j]!;
        weights[j] = Math.max(0, 1 - arc / TUCK_FADE_CM);
      }
      return { tuckY, tuckZ, weights };
    }
    prevSlope = slope;
    prevY = midY;
    prevZ = midZ;
  }
  return { tuckY: ys[0] ?? 0, tuckZ: zs[0] ?? 0, weights };
}
