// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the continuity of a fitted half net at every seam (docs/design/compile-study.md,
 * stage 6), by `geom`'s `knotContinuity` where the seam is a knot line of the net, and at the
 * mirror planes by the net against its own mirror image.
 *
 * - A knot line across (a band edge, the apex) is read on the iso-curves in v at many s; a
 *   feature line along (a rail key, a piece end) on the iso-curves in s at many v. Each gives
 *   the tangent angle (G1, degrees) and the jump of the curvature vector (G2, 1/cm).
 * - A mirror edge (the stringer, a tip's crossing of it) meets its mirror image: the angle
 *   between the net's normal there and the mirrored normal, and the jump between the cross
 *   iso's curvature vector and its mirror, which is twice its y part.
 *
 * The panel ranges collapse to a point at the tips (a pole), where neither measure is defined:
 * such readings are counted as degenerate, and the caller reads the body and the ends apart.
 */
import { isoCurve, knotContinuity, surfaceDerivatives } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';

const DEG = 180 / Math.PI;

export interface SeamReading {
  readonly name: string;
  readonly count: number;
  /** Largest tangent (normal) angle, degrees, and largest curvature jump, 1/cm. */
  readonly angle: number;
  readonly curvature: number;
  /** Readings the measure called degenerate (zero speed), not counted. */
  readonly degenerate: number;
}

/** Knot lines across: each break of v, read on `n` iso-curves in v. */
export function acrossSeams(
  S: NurbsSurface,
  lines: readonly { readonly name: string; readonly v: number }[],
  n: number,
  sRange: readonly [number, number],
): SeamReading[] {
  return lines.map(({ name, v }) => {
    let angle = 0;
    let curvature = 0;
    let degenerate = 0;
    let count = 0;
    for (let j = 0; j <= n; j++) {
      const s = sRange[0] + ((sRange[1] - sRange[0]) * j) / n;
      const c = knotContinuity(isoCurve(S, 'u', s), v);
      if (c.degenerate) {
        degenerate++;
        continue;
      }
      count++;
      angle = Math.max(angle, c.jumps.tangentAngle * DEG);
      curvature = Math.max(curvature, c.jumps.curvature);
    }
    return { name, count, angle, curvature, degenerate };
  });
}

/** Knot lines along: each feature s, read on iso-curves in s at the v values `vs`. */
export function alongSeams(
  S: NurbsSurface,
  lines: readonly { readonly name: string; readonly s: number }[],
  vs: readonly number[],
): SeamReading[] {
  return lines.map(({ name, s }) => {
    let angle = 0;
    let curvature = 0;
    let degenerate = 0;
    let count = 0;
    for (const v of vs) {
      const c = knotContinuity(isoCurve(S, 'v', v), s);
      if (c.degenerate) {
        degenerate++;
        continue;
      }
      count++;
      angle = Math.max(angle, c.jumps.tangentAngle * DEG);
      curvature = Math.max(curvature, c.jumps.curvature);
    }
    return { name, count, angle, curvature, degenerate };
  });
}

/**
 * A mirror edge: `fixed` 'v' at value `at` (the stringer: the cross direction is v) or 'u' (a
 * tip: the cross direction is s), read at `n + 1` points along it.
 */
export function mirrorSeam(
  S: NurbsSurface,
  name: string,
  fixed: 'u' | 'v',
  at: number,
  range: readonly [number, number],
  n: number,
): SeamReading {
  let angle = 0;
  let curvature = 0;
  let degenerate = 0;
  let count = 0;
  for (let j = 0; j <= n; j++) {
    const t = range[0] + ((range[1] - range[0]) * j) / n;
    const d = fixed === 'v' ? surfaceDerivatives(S, t, at, 2) : surfaceDerivatives(S, at, t, 2);
    const nx = d.Su.y * d.Sv.z - d.Su.z * d.Sv.y;
    const ny = d.Su.z * d.Sv.x - d.Su.x * d.Sv.z;
    const nz = d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
    const nl = Math.hypot(nx, ny, nz);
    // the cross direction's first and second derivatives
    const c1 = fixed === 'v' ? d.Sv : d.Su;
    const c2 = fixed === 'v' ? d.Svv : d.Suu;
    const sp = Math.hypot(c1.x, c1.y, c1.z);
    if (!(nl > 1e-12) || !(sp > 1e-9)) {
      degenerate++;
      continue;
    }
    count++;
    const cy = ny / nl;
    // the normal against its mirror (x, -y, z): cos = 1 - 2 ny^2
    angle = Math.max(angle, Math.acos(Math.max(-1, Math.min(1, 1 - 2 * cy * cy))) * DEG);
    // the cross curve's curvature vector, y part: (c2 - (c2.T) T)_y / |c1|^2
    const tx = c1.x / sp;
    const ty = c1.y / sp;
    const tz = c1.z / sp;
    const dot = c2.x * tx + c2.y * ty + c2.z * tz;
    const ky = (c2.y - dot * ty) / (sp * sp);
    curvature = Math.max(curvature, 2 * Math.abs(ky));
  }
  return { name, count, angle, curvature, degenerate };
}
