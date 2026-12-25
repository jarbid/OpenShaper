// SPDX-License-Identifier: GPL-3.0-or-later
/** Where two surfaces meet, and at what angle: a panel (the deck or the bottom) and the rail ring, or any other two. */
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

/** The unit normal of a surface's point with its two directions. */
function normalOf(d: Float64Array): [number, number, number] {
  const n: [number, number, number] = [
    d[4]! * d[8]! - d[5]! * d[7]!,
    d[5]! * d[6]! - d[3]! * d[8]!,
    d[3]! * d[7]! - d[4]! * d[6]!,
  ];
  const l = Math.hypot(...n);
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** The angle between two surfaces, whose parameters may run in opposite senses: so it is between their planes. */
function degreesBetween(a: Float64Array, b: Float64Array): number {
  const n = normalOf(a);
  const m = normalOf(b);
  const cross = Math.hypot(
    n[1] * m[2] - n[2] * m[1],
    n[2] * m[0] - n[0] * m[2],
    n[0] * m[1] - n[1] * m[0],
  );
  return (Math.asin(Math.min(1, cross)) * 180) / Math.PI;
}

/** `F`'s angle to the ring along its foot, over s in [from, 1], outside `cornerZone` of its corners. */
export function seamSamples(band: NurbsSurface, F: PanelOnRing, from = 0): SeamSample[] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const a = new Float64Array(9);
  const b = new Float64Array(9);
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
      out.push({ s, degrees: degreesBetween(a, b), x, y, z });
    }
  }
  return out;
}

/** A line on a surface: its place there for t from 0 to 1. */
export interface LineOn {
  readonly surface: NurbsSurface;
  readonly at: (t: number) => readonly [u: number, v: number];
}

/** Where two surfaces meet smoothly: the same line on each. */
export interface Join {
  readonly on: readonly [LineOn, LineOn];
  /** The t of the first one's knots on it. */
  readonly knots: readonly number[];
  /** Where on it the first one has a corner, and so no normal of its own, if it has one. */
  readonly corner?: number;
}

/** The angle between the two along a join, outside `cornerZone` of its corner; `s` is the join's t. */
export function joinSamples({ on: [first, second], knots, corner }: Join): SeamSample[] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const a = new Float64Array(9);
  const b = new Float64Array(9);
  if (corner !== undefined) surfaceEvalInto(first.surface, ...first.at(corner), 0, a, 0, sc);
  const [cx, cy] = corner === undefined ? [Infinity, Infinity] : [a[0]!, a[1]!];
  return knots.slice(1).flatMap((to, k) =>
    Array.from({ length: SEAM_SAMPLES }, (_, q) => {
      const s = knots[k]! + ((to - knots[k]!) * (q + 0.5)) / SEAM_SAMPLES;
      surfaceEvalInto(first.surface, ...first.at(s), 1, a, 0, sc);
      surfaceEvalInto(second.surface, ...second.at(s), 1, b, 0, sc);
      return { s, degrees: degreesBetween(a, b), x: a[0]!, y: a[1]!, z: a[2]! };
    }).filter(({ x, y }) => Math.hypot(x - cx, y - cy) >= CLEAN_BUDGET.cornerZone),
  );
}
