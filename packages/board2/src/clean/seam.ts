// SPDX-License-Identifier: GPL-3.0-or-later
/** The seam between a panel (the deck or the bottom) and the rail ring: where they meet, and at what angle. */
import { createScratch, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET } from './budget';
import type { PanelOnRing } from './finish';

/** Where the ring's s lands on a fill's edge: (u, w) on the plus side (w <= 1/2). */
export function footOf(F: Pick<PanelOnRing, 'sN' | 'sT'>, s: number): readonly [number, number] {
  if (s < F.sN) return [F.sN, (1 - s / F.sN) / 2];
  if (s > F.sT) return [F.sT, (s - F.sT) / (2 * (1 - F.sT))];
  return [s, 0];
}

/** Samples per span of the ring's knots at which a seam's angle is read: between the collocation points as well as on them. */
const SEAM_SAMPLES = 8;

export interface SeamSample {
  /** The ring's s. */
  readonly s: number;
  /** The angle between the panel's tangent plane and the ring's. */
  readonly degrees: number;
  /** Where, board cm (the plus side). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** `F`'s angle to the ring along its foot, over s in [from, 1], outside `cornerZone` of its corners. */
export function seamSamples(band: NurbsSurface, F: PanelOnRing, from = 0): SeamSample[] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const a = new Float64Array(9);
  const b = new Float64Array(9);
  const normal = (d: Float64Array): [number, number, number] => {
    const n: [number, number, number] = [
      d[4]! * d[8]! - d[5]! * d[7]!,
      d[5]! * d[6]! - d[3]! * d[8]!,
      d[3]! * d[7]! - d[4]! * d[6]!,
    ];
    const l = Math.hypot(...n);
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  const corners = [F.sN, F.sT].map((s) => {
    surfaceEvalInto(band, s, F.vFoot, 0, a, 0, sc);
    return [a[0]!, a[1]!] as const;
  });
  const knots = [...new Set(band.u.knots)];
  const out: SeamSample[] = [];
  for (let k = 0; k + 1 < knots.length; k++) {
    for (let q = 0; q < SEAM_SAMPLES; q++) {
      const s = knots[k]! + ((knots[k + 1]! - knots[k]!) * (q + 0.5)) / SEAM_SAMPLES;
      if (s < from) continue;
      surfaceEvalInto(band, s, F.vFoot, 1, a, 0, sc);
      const [x, y, z] = [a[0]!, a[1]!, a[2]!];
      if (corners.some((c) => Math.hypot(x - c[0], y - c[1]) < CLEAN_BUDGET.cornerZone)) continue;
      surfaceEvalInto(F.surface, ...footOf(F, s), 1, b, 0, sc);
      const n = normal(a);
      const m = normal(b);
      const cross = Math.hypot(
        n[1] * m[2] - n[2] * m[1],
        n[2] * m[0] - n[0] * m[2],
        n[0] * m[1] - n[1] * m[0],
      );
      // the two surfaces' parameters may run in opposite senses, so the angle is between the planes
      out.push({ s, degrees: (Math.asin(Math.min(1, cross)) * 180) / Math.PI, x, y, z });
    }
  }
  return out;
}
