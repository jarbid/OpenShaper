// SPDX-License-Identifier: GPL-3.0-or-later
/** The seam between a panel (the deck or the bottom) and the rail ring: where they meet, and at what angle. */
import { createScratch, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET } from './budget';
import type { PanelOnRing } from './finish';

/**
 * Where the ring's s lands on a panel's edge: (u, w), with w from 0 on the left side to 1 on the right one. On equal sides
 * the right's ring is the left's, and the stringer is in the middle.
 */
export function footOf(
  F: Pick<PanelOnRing, 'sN' | 'sT' | 'right'>,
  s: number,
  right = false,
): readonly [number, number] {
  const { sN, sT } = (right && F.right) || F;
  const [nose, tail] = F.right?.stringer ?? [0.5, 0.5];
  /** `share` of the way from this side's corner to the stringer. */
  const across = (stringer: number, share: number): number =>
    right ? 1 - (1 - stringer) * share : stringer * share;
  if (s < sN) return [F.sN, across(nose, 1 - s / sN)];
  if (s > sT) return [F.sT, across(tail, (s - sT) / (1 - sT))];
  const u = right && F.right ? F.sN + ((s - sN) / (sT - sN)) * (F.sT - F.sN) : s;
  return [u, right ? 1 : 0];
}

/** Samples per span of the ring's knots at which a seam's angle is read: between the collocation points as well as on them. */
const SEAM_SAMPLES = 8;

export interface SeamSample {
  /** The ring's s. */
  readonly s: number;
  /** The angle between the panel's tangent plane and the ring's. */
  readonly degrees: number;
  /** Where, board cm. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** `F`'s angle to a side's ring along its foot, outside `cornerZone` of its corners. */
export function seamSamples(band: NurbsSurface, F: PanelOnRing, right = false): SeamSample[] {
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
  const { sN, sT } = (right && F.right) || F;
  const corners = [sN, sT].map((s) => {
    surfaceEvalInto(band, s, F.vFoot, 0, a, 0, sc);
    return [a[0]!, a[1]!] as const;
  });
  const knots = [...new Set(band.u.knots)];
  const out: SeamSample[] = [];
  for (let k = 0; k + 1 < knots.length; k++) {
    for (let q = 0; q < SEAM_SAMPLES; q++) {
      const s = knots[k]! + ((knots[k + 1]! - knots[k]!) * (q + 0.5)) / SEAM_SAMPLES;
      surfaceEvalInto(band, s, F.vFoot, 1, a, 0, sc);
      const [x, z] = [a[0]!, a[2]!];
      if (corners.some((c) => Math.hypot(x - c[0], a[1]! - c[1]) < CLEAN_BUDGET.cornerZone))
        continue;
      surfaceEvalInto(F.surface, ...footOf(F, s, right), 1, b, 0, sc);
      const n = normal(a);
      const m = normal(b);
      // a ring's y points out from the stringer, on the right as well
      const y = right ? -a[1]! : a[1]!;
      if (right) n[1] = -n[1];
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
