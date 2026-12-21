// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The gates that the Shortboard's table (clean-heights.measure.test.ts, parts `m3b` and `vizfills`) and
 * the round-tail family's table (clean-family.measure.test.ts) both read, defined once, so that what
 * "met" means is the same code for every board. Here: the study's output (`study`, `emit`, the number
 * formats), the fill's four corners and the distance to them, the seams (G0 and G1 along the foot at
 * each end, outside and inside cornerZone), the fold count, the device ring's options and the table's
 * row type. What a fill is read against (the authored panel, today's view mesh, the stations) is
 * clean-gates-authored.ts.
 */
import { RING_FEET } from '../../clean/build';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { boundaryContinuity, surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { describe } from 'vitest';
import { CLEAN_BUDGET } from './clean-budget';
import { FILL_BLEND } from './clean-fills';
import type { Heights } from './clean-heights';
import { mirrored } from './clean-patches';
import { foldScan } from './clean-tips';

export const study: ReturnType<typeof describe.skipIf> = describe.skipIf(
  process.env.COMPILE_STUDY !== '1',
);

export const OUT = process.env.COMPILE_OUT;

export function emit(file: string, text: string): void {
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    appendFileSync(join(OUT, file), text + '\n');
  } else console.log(text);
}

export const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));

export const f = (x: number, d = 3): string => x.toFixed(d);

export const DEG = 180 / Math.PI;

/** u samples over [a, b]: a uniform run and a geometric run toward each end. */
export function uGrid(a: number, b: number, n = 2000): Float64Array {
  const g = new Set<number>();
  for (let q = 1; q < n; q++) g.add(a + ((b - a) * q) / n);
  for (let q = 0; q <= 120; q++) {
    const e = (b - a) * 10 ** (-7 + (6 * q) / 120);
    g.add(a + e);
    g.add(b - e);
  }
  return Float64Array.from([...g].sort((x, y) => x - y));
}

export const normalOf = (
  S: NurbsSurface,
  u: number,
  v: number,
  side: 'left' | 'right',
): number[] => {
  const d = surfaceDerivatives(S, u, v, 1, { v: side });
  const n = [
    d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
    d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
    d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
  ];
  const l = Math.hypot(n[0]!, n[1]!, n[2]!);
  return n.map((c) => c / l);
};

export const angleOf = (a: number[], b: number[]): number =>
  Math.atan2(
    Math.hypot(
      a[1]! * b[2]! - a[2]! * b[1]!,
      a[2]! * b[0]! - a[0]! * b[2]!,
      a[0]! * b[1]! - a[1]! * b[0]!,
    ),
    a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!,
  ) * DEG;

/** The four fill corners' plan points: nose +, tail +, nose -, tail -. */
export const cornersOf = (F: Heights): [number, number][] =>
  [
    [F.sN, 0],
    [F.sT, 0],
    [F.sN, 1],
    [F.sT, 1],
  ].map(([u, w]) => {
    const p = surfacePoint(F.surface, u!, w!);
    return [p.x, p.y];
  });

export const nearCorner = (F: Heights, x: number, y: number): number =>
  Math.min(...cornersOf(F).map(([cx, cy]) => Math.hypot(x - cx, y - cy)));

export interface Seam {
  readonly name: string;
  readonly gap: number;
  readonly max: number;
  readonly median: number;
  /** Largest G1 angle outside cornerZone, and where (cm from the nearer corner); NaN when no sample is outside. */
  readonly out: number;
  readonly outAt: number;
  /** Per end (nose, tail): the largest G1 angle outside cornerZone, and the farthest distance (cm) from that end's corner at which the angle is over `g1Degrees`. */
  readonly ends: readonly { readonly out: number; readonly reach: number }[];
  readonly curv: number;
  readonly curvOut: number;
  /** geom's profile along the seam, and each sample's plan distance (cm) from the nearer corner and which end. */
  readonly profile: ReturnType<typeof boundaryContinuity>;
  readonly dist: Float64Array;
  readonly end: Uint8Array;
}

/** One fill/ring seam by geom's boundaryContinuity (its Gauss samples lie between the collocation points too). */
export function seamOf(F: Heights, name: string, ea: SurfaceEdge, b: NurbsSurface): Seam {
  const eb: SurfaceEdge = F.vFoot === 1 ? 'v0' : 'v1';
  const one = (same: boolean): ReturnType<typeof boundaryContinuity> =>
    boundaryContinuity(
      { surface: F.surface, edge: ea, sameSense: true },
      { surface: b, edge: eb, sameSense: same },
      { samplesPerSpan: 16 },
    );
  let p = one(true);
  if (p.rms.normalAngle > Math.PI / 2) {
    const q = one(false);
    if (q.rms.normalAngle < p.rms.normalAngle) p = q;
  }
  const S = F.surface;
  let out = NaN;
  let outAt = NaN;
  let curvOut = NaN;
  const ends = [
    { out: NaN, reach: 0 },
    { out: NaN, reach: 0 },
  ];
  const cs = cornersOf(F);
  const dist = new Float64Array(p.t.length);
  const endOf = new Uint8Array(p.t.length);
  for (let i = 0; i < p.t.length; i++) {
    const t = p.t[i]!;
    const [u, w] =
      ea === 'v0' ? [t, 0] : ea === 'v1' ? [t, 1] : ea === 'u0' ? [F.sN, t] : [F.sT, t];
    const q = surfacePoint(S, u, w);
    const dc = cs.map(([x, y]) => Math.hypot(q.x - x, q.y - y));
    const k = dc.indexOf(Math.min(...dc));
    const d = dc[k]!;
    const end = ends[k % 2]!;
    dist[i] = d;
    endOf[i] = k % 2;
    const a = p.normalAngle[i]! * DEG;
    if (a > CLEAN_BUDGET.g1Degrees) end.reach = Math.max(end.reach, d);
    if (d >= CLEAN_BUDGET.cornerZone) {
      if (!(a <= out)) [out, outAt] = [a, d];
      if (!(a <= end.out)) end.out = a;
      if (!(p.curvatureMismatch[i]! <= curvOut)) curvOut = p.curvatureMismatch[i]!;
    }
  }
  const sorted = Array.from(p.normalAngle).sort((x, y) => x - y);
  return {
    name,
    gap: p.max.gap,
    max: p.max.normalAngle * DEG,
    median: sorted[Math.floor(sorted.length / 2)]! * DEG,
    out,
    outAt,
    ends,
    curv: p.max.curvatureMismatch,
    curvOut,
    profile: p,
    dist,
    end: endOf,
  };
}

export const seamsOf = (F: Heights): Seam[] => [
  seamOf(F, 'w=0 / ring +', 'v0', F.mid),
  seamOf(F, 'w=1 / ring -', 'v1', mirrored(F.mid)),
  seamOf(F, 'u=sN / nose', 'u0', F.nose),
  seamOf(F, 'u=sT / tail', 'u1', F.tail),
];

/** The plan sign of a fill in its body. */
export function planSign(S: NurbsSurface): -1 | 1 {
  const u = 0.5 * (S.u.domain[0] + S.u.domain[1]);
  const d = surfaceDerivatives(S, u, 0.25, 1);
  return d.Su.x * d.Sv.y - d.Su.y * d.Sv.x > 0 ? 1 : -1;
}

/**
 * The fold scan over the whole of w, by zone along u (cm of outline from the nearer corner). `outside` is what is gated:
 * plan-wrong samples (the plan map's det J of the wrong sign) in every zone, plus normal flips in the end blends and the
 * body. Normal flips inside the corner zones are counted in `cornerFlips` and printed 'reported, not gated': the plan map
 * is singular at a fill corner by design (180 degrees, det J 0), so the normal Su x Sv turns through a large angle over a
 * few micrometres there (clean-fold-locate.ts; docs/design/convert-regate.md). `cornerReach` is the farthest flipped iso
 * from its corner (cm), 0 when none.
 */
export function foldsOf(
  F: Heights,
  half: number,
): {
  line: string;
  outside: number;
  cornerFlips: number;
  cornerPlanWrong: number;
  cornerReach: number;
} {
  const us = uGrid(F.sN, F.sT);
  const zone = (lo: number, hi: number): Float64Array =>
    us.filter((u) => {
      const d = Math.min(u - F.sN, F.sT - u) * half;
      return d >= lo && d < hi;
    });
  const sign = planSign(F.surface);
  const cz = CLEAN_BUDGET.cornerZone;
  const parts: [string, number, number][] = [
    ['corner zones', 0, cz],
    ['end blends', cz, FILL_BLEND],
    ['body', FILL_BLEND, Infinity],
  ];
  let outside = 0;
  let cornerFlips = 0;
  let cornerPlanWrong = 0;
  let cornerReach = 0;
  const line = parts
    .map(([name, lo, hi]) => {
      const g = zone(lo, hi);
      if (g.length === 0) return `${name}: no isos`;
      const r = foldScan(F.surface, [{ name, v0: 0, v1: 1, planSign: sign }], g)[0]!;
      if (lo === 0) {
        cornerFlips += r.flips;
        cornerPlanWrong += r.planWrong;
        for (const [a, b] of r.runs)
          cornerReach = Math.max(
            cornerReach,
            a < 0.5 * (F.sN + F.sT) ? (b - F.sN) * half : (F.sT - a) * half,
          );
        outside += r.planWrong;
        return `${name} (${g.length} isos) plan-wrong ${r.planWrong} skipped ${r.skipped}; normal flips ${r.flips} (reported, not gated)`;
      }
      outside += r.flips + r.planWrong;
      return `${name} (${g.length} isos) flips ${r.flips} plan-wrong ${r.planWrong} skipped ${r.skipped}`;
    })
    .join('; ');
  return { line: `  folds: ${line}`, outside, cornerFlips, cornerPlanWrong, cornerReach };
}

/** The device ring's options for runRing (the foot's tie and tangent): the ring every table here is read on. */
export const DEVICE = RING_FEET;

export interface GateRow {
  readonly name: string;
  readonly value: string;
  readonly budget: string;
  /** null: reported, not judged. */
  readonly met: boolean | null;
}
