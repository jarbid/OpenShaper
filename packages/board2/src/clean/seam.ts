// SPDX-License-Identifier: GPL-3.0-or-later
/** Where two surfaces meet, and at what angle: a panel (the deck or the bottom) and the rail ring, or any other two. */
import { createScratch, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET } from './budget';
import type { ChannelledBottom, ChannelStrip, PanelOnRing } from './finish';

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

const shareOf = ([from, to]: readonly [number, number], t: number): number =>
  (t - from) / (to - from);

/** Where a w on the bottom in front of the channels, or on the one behind them, lands on an end of a strip. */
export const cutOnStrip = (
  strip: Pick<ChannelStrip, 'front' | 'end'>,
  end: 'front' | 'end',
  w: number,
): readonly [number, number] => [end === 'front' ? 0 : 1, shareOf(strip[end], w)];

/** Where the ring's s lands on strip `i`: on its other end, or on the side that the last one has along the ring. */
export function ringOnStrip(
  { front, strips, corner }: Pick<ChannelledBottom, 'front' | 'strips' | 'corner'>,
  i: number,
  s: number,
): readonly [number, number] {
  if (i === strips.length - 1 && s <= corner) return [shareOf([front.sT, corner], s), 0];
  return [1, shareOf(strips[i]!.end, s)];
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

/** `F`'s angle to a side's ring along its foot, outside `cornerZone` of its corners. */
export function seamSamples(band: NurbsSurface, F: PanelOnRing, right = false): SeamSample[] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const a = new Float64Array(9);
  const b = new Float64Array(9);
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
      if (corners.some((c) => Math.hypot(a[0]! - c[0], a[1]! - c[1]) < CLEAN_BUDGET.cornerZone))
        continue;
      // a ring's y points out from the stringer, on the right as well
      if (right) for (const y of [1, 4, 7]) a[y] = -a[y]!;
      surfaceEvalInto(F.surface, ...footOf(F, s, right), 1, b, 0, sc);
      out.push({ s, degrees: degreesBetween(a, b), x: a[0]!, y: a[1]!, z: a[2]! });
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
