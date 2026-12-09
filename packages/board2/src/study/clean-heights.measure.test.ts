// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The heights-only fill of docs/design/clean-ends.md (section 8, built in section 9): a study, run
 * on demand:
 *
 *   COMPILE_STUDY=1 PATCH_PART=<part> COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-heights.measure.test.ts
 *
 * Parts:
 * - `stringer`: the committed fill's (clean-fills.ts) join across the stringer, on the pebble and
 *   on the Shortboard (the `tailfold` route), and the authored laws' slope across there.
 * - `m3b`: the same on the Shortboard (device ring, seven lines), deck and bottom: as `m3a`, and
 *   the fill against the authored height in the body and by station (E6 again, the corner zones
 *   included), the solid's thickness against today's view mesh at the tail, the stringer against
 *   the authored crease, and where the ring foot's largest body angles sit on the three boards.
 * - `r5a`, `r5c`, `r5d`, `r5e` (round 5, section 10): the fill's U refined near the corners and
 *   the seams' curvature jumps; today's mesh at finer face sizes against the rays; the authored
 *   bottom at x 28 to 38; the smooth stringer's G1 and its price against the authored bottom.
 * - `r6ladder` (round 6, section 11): x1 to x8 near the corners, per end: G1, the curvature jump
 *   across the side seam (outside and inside cornerZone), its width, the authored panel's
 *   curvature there, the corners' redundancy and limit normals; the settle-or-grow rule.
 * - `vizfills` (round 6, section 11): the Shortboard's gate table on the defaults (`gates.md`)
 *   and, from the same run, the 3D page's file `viz-fills.json`: the three boards' rings (device
 *   ring), the Shortboard's two fills, and the gate rows.
 * - `m3a`: the heights-only fill (clean-heights.ts) on the pebble, device ring, 64 and 128 spans:
 *   folds, containment, the seams (G0, G1, G2), the collocations' condition and the corners'
 *   redundancy, the corners approached along each edge and along rays, the stringer, volume and
 *   area against the closed forms, the distance to the pebble. Gated as section 8.6.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  boundaryContinuity,
  curveLength,
  curvePoint,
  enclosedVolume,
  surfaceArea,
  surfaceDerivatives,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { studyBoard } from './test-support/boards';
import { kernelOf } from './test-support/strip';
import { RING_LINES, runRing } from './test-support/clean-ends';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { containFace, planLoopOf, polygonLoop } from './test-support/clean-contain';
import type { PlanLoop } from './test-support/clean-contain';
import { FILL_BLEND, fillCorners, fillOf } from './test-support/clean-fills';
import type { Fill } from './test-support/clean-fills';
import { heightsOf } from './test-support/clean-heights';
import type { Heights, HeightsOptions } from './test-support/clean-heights';
import { sectionOf } from './test-support/clean-native';
import { mirrored } from './test-support/clean-patches';
import {
  PEBBLE,
  pebbleDistance,
  pebbleHalfLength,
  pebbleOracle,
  pebbleOutline,
  runPebble,
} from './test-support/clean-pebble';
import type { PebbleRun } from './test-support/clean-pebble';
import { foldScan } from './test-support/clean-tips';
import { TRIM } from '../params';
import { lawsFromKeys, railsAlong } from '../trim/keys';
import { buildLoop } from '../trim/loop';
import { loopDefOf } from '../trim/outline';
import { buildTrimMesh } from '../trim/solid';
import { pack, ringVizRecords } from './test-support/clean-viz';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const PART = process.env.PATCH_PART ?? 'm3a';
const OUT = process.env.COMPILE_OUT;

function emit(file: string, text: string): void {
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    appendFileSync(join(OUT, file), text + '\n');
  } else console.log(text);
}

const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));
const f = (x: number, d = 3): string => x.toFixed(d);
const DEG = 180 / Math.PI;

/** u samples over [a, b]: a uniform run and a geometric run toward each end. */
function uGrid(a: number, b: number, n = 2000): Float64Array {
  const g = new Set<number>();
  for (let q = 1; q < n; q++) g.add(a + ((b - a) * q) / n);
  for (let q = 0; q <= 120; q++) {
    const e = (b - a) * 10 ** (-7 + (6 * q) / 120);
    g.add(a + e);
    g.add(b - e);
  }
  return Float64Array.from([...g].sort((x, y) => x - y));
}

const normalOf = (S: NurbsSurface, u: number, v: number, side: 'left' | 'right'): number[] => {
  const d = surfaceDerivatives(S, u, v, 1, { v: side });
  const n = [
    d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
    d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
    d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
  ];
  const l = Math.hypot(n[0]!, n[1]!, n[2]!);
  return n.map((c) => c / l);
};

const angleOf = (a: number[], b: number[]): number =>
  Math.atan2(
    Math.hypot(
      a[1]! * b[2]! - a[2]! * b[1]!,
      a[2]! * b[0]! - a[0]! * b[2]!,
      a[0]! * b[1]! - a[1]! * b[0]!,
    ),
    a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!,
  ) * DEG;

/** Where s sits, in cm of outline from the nearer fill corner (N: nose, T: tail). */
const fromCorner = (sN: number, sT: number, s: number, half: number): string =>
  s - sN < sT - s ? `N+${f((s - sN) * half, 3)}` : `T-${f((sT - s) * half, 3)}`;

/**
 * The stringer join (w = 1/2) of a fill: the angle between the normals either side of the knot,
 * along the whole stringer; max and median, where the max sits, and the median by zone (within
 * 1 cm of a corner, the end blends, the body).
 */
function stringerRead(
  S: NurbsSurface,
  sN: number,
  sT: number,
  half: number,
  blend: number,
): { line: string; out: number } {
  const us = uGrid(sN, sT);
  const a = Array.from(us, (u) =>
    angleOf(normalOf(S, u, 0.5, 'left'), normalOf(S, u, 0.5, 'right')),
  );
  let k = 0;
  for (let i = 1; i < a.length; i++) if (a[i]! > a[k]!) k = i;
  const med = (xs: number[]): number =>
    xs.length === 0 ? NaN : [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)]!;
  const zone = (lo: number, hi: number): number[] =>
    a.filter((_, i) => {
      const d = Math.min(us[i]! - sN, sT - us[i]!) * half;
      return d >= lo && d < hi;
    });
  const zmax = (xs: number[]): number => xs.reduce((m, x) => Math.max(m, x), 0);
  const c = zone(0, CLEAN_BUDGET.cornerZone);
  const e = zone(CLEAN_BUDGET.cornerZone, blend);
  const b = zone(blend, Infinity);
  return {
    line:
      `max ${e2(a[k]!)} deg at ${fromCorner(sN, sT, us[k]!, half)}, median ${e2(med(a))}; ` +
      `corner zones max ${e2(zmax(c))} median ${e2(med(c))}; end blends max ${e2(zmax(e))} median ${e2(med(e))}; ` +
      `body max ${e2(zmax(b))} median ${e2(med(b))}`,
    out: Math.max(zmax(e), zmax(b)),
  };
}

/** The authored law's slope across at the stringer (dz/dy at y = 0+): the finite difference's step (cm). */
const LAW_DY = 1e-4;

/** Where the authored crease is read (x, cm): a geometric run toward the tail tip, the body, the nose. */
const CREASE_XS = (to: number): number[] => [
  0.01,
  0.02,
  0.05,
  0.1,
  0.2,
  0.5,
  1,
  2,
  5,
  10,
  20,
  30,
  40,
  100,
  to - 5,
  to - 1,
  to - 0.1,
];

// ---------------------------------------------------------------------------------------------
// The committed fill's stringer
// ---------------------------------------------------------------------------------------------

study('the heights-only fill: the committed fill across the stringer', () => {
  it.skipIf(PART !== 'stringer')(
    'the stringer join, pebble and Shortboard',
    () => {
      const out = 'stringer.txt';
      const ph = pebbleHalfLength(PEBBLE);
      for (const device of [false, true]) {
        const run = runPebble(PEBBLE, {
          spans: 64,
          ...RING_LINES,
          ...(device ? { footTie: 'g1' as const, footTangent: true } : {}),
        });
        for (const F of [run.deck, run.bottom])
          emit(
            out,
            `pebble 64 spans, ${device ? 'device' : 'design'} ring, ${F.which}: ${stringerRead(F.surface, F.sN, F.sT, ph, 6).line}`,
          );
      }
      for (const device of [false, true]) {
        const rr = runRing({
          board: 'shortboard',
          ...RING_LINES,
          contours: 'lines',
          ...(device ? { footTie: 'g1' as const, footTangent: true } : {}),
        });
        const to = Math.max(...rr.half.dense.x);
        const sec = sectionOf(studyBoard('shortboard'), 0, to);
        const half = curveLength(rr.pb.O).value;
        for (const which of ['deck', 'bottom'] as const) {
          const F: Fill = fillOf(rr.ring.band, rr.pb.O, {
            which,
            gs: RING_LINES.gs,
            height: (x, y) => sec.height(which, x, y),
            halfLength: half,
          });
          emit(
            out,
            `Shortboard, ${device ? 'device' : 'design'} ring, ${which}: ${stringerRead(F.surface, F.sN, F.sT, half, 6).line}`,
          );
          if (device) continue;
          // the law's slope across at the stringer (Richardson), toward both tips
          const g = lawGradient((x, y) => sec.height(which, x, y));
          emit(
            out,
            `  authored ${which} law, slope across at y = 0+ and its crease (deg) at x: ${CREASE_XS(
              to,
            )
              .map((x) => `${f(x, 2)}: ${e2(g(x)[1])} (${e2(creaseAt(g(x)))})`)
              .join(', ')}`,
          );
        }
      }
      expect(ph).toBeGreaterThan(0);
    },
    3_600_000,
  );
});

// ---------------------------------------------------------------------------------------------
// Readings of a heights-only fill
// ---------------------------------------------------------------------------------------------

/** The four fill corners' plan points: nose +, tail +, nose -, tail -. */
const cornersOf = (F: Heights): [number, number][] =>
  [
    [F.sN, 0],
    [F.sT, 0],
    [F.sN, 1],
    [F.sT, 1],
  ].map(([u, w]) => {
    const p = surfacePoint(F.surface, u!, w!);
    return [p.x, p.y];
  });

const nearCorner = (F: Heights, x: number, y: number): number =>
  Math.min(...cornersOf(F).map(([cx, cy]) => Math.hypot(x - cx, y - cy)));

/** The ring's unit normal at its foot: the plus band at s, mirrored for the minus side. */
function ringNormal(band: NurbsSurface, F: Heights, s: number, minus: boolean): number[] {
  const d = surfaceDerivatives(band, s, F.vFoot, 1);
  const n = [
    d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
    d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
    d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
  ];
  const l = Math.hypot(n[0]!, n[1]!, n[2]!);
  return [n[0]! / l, (minus ? -n[1]! : n[1]!) / l, n[2]! / l];
}

/** The ring's normal at the fill's boundary point (u, w): the sides at s = u, the ends at the s the w maps to. */
function ringNormalAt(band: NurbsSurface, F: Heights, u: number, w: number): number[] {
  if (w === 0 || w === 1) return ringNormal(band, F, u, w === 1);
  const m = Math.min(w, 1 - w);
  const s = u === F.sN ? F.sN - 2 * F.sN * m : F.sT + 2 * (1 - F.sT) * m;
  return ringNormal(band, F, s, w > 0.5);
}

/** The fill's unit normal (as a line: the angle reading ignores its sense). */
function fillNormal(F: Heights, u: number, w: number): number[] {
  const d = surfaceDerivatives(F.surface, u, w, 1);
  const n = [
    d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
    d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
    d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
  ];
  const l = Math.hypot(n[0]!, n[1]!, n[2]!);
  return n.map((c) => c / l);
}

/** The angle (degrees) between two lines. */
const lineAngle = (a: number[], b: number[]): number => {
  const d = Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!);
  const c = Math.hypot(
    a[1]! * b[2]! - a[2]! * b[1]!,
    a[2]! * b[0]! - a[0]! * b[2]!,
    a[0]! * b[1]! - a[1]! * b[0]!,
  );
  return Math.atan2(c, d) * DEG;
};

interface Seam {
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
function seamOf(F: Heights, name: string, ea: SurfaceEdge, b: NurbsSurface): Seam {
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

const seamsOf = (F: Heights): Seam[] => [
  seamOf(F, 'w=0 / ring +', 'v0', F.mid),
  seamOf(F, 'w=1 / ring -', 'v1', mirrored(F.mid)),
  seamOf(F, 'u=sN / nose', 'u0', F.nose),
  seamOf(F, 'u=sT / tail', 'u1', F.tail),
];

const seamLine = (s: Seam): string =>
  `  seam ${s.name}: G0 ${e2(s.gap)}; G1 max ${e2(s.max)} deg, median ${e2(s.median)}, ` +
  (Number.isNaN(s.out)
    ? 'outside cornerZone: not read (wholly inside cornerZone)'
    : `outside cornerZone ${e2(s.out)} (at ${f(s.outAt, 2)} cm from a corner; nose end ${e2(s.ends[0]!.out)}, tail end ${e2(s.ends[1]!.out)})`) +
  `; over g1Degrees out to ${f(s.ends[0]!.reach, 2)} cm from the nose corner, ${f(s.ends[1]!.reach, 2)} cm from the tail corner` +
  `; G2 jump max ${e2(s.curv)} /cm (the corner point, where the fill's normal is singular, included), outside cornerZone ${e2(s.curvOut)}`;

/** The plan sign of a fill in its body. */
function planSign(S: NurbsSurface): -1 | 1 {
  const u = 0.5 * (S.u.domain[0] + S.u.domain[1]);
  const d = surfaceDerivatives(S, u, 0.25, 1);
  return d.Su.x * d.Sv.y - d.Su.y * d.Sv.x > 0 ? 1 : -1;
}

/** The fold scan over the whole of w, by zone along u (cm of outline from the nearer corner). */
function foldsOf(F: Heights, half: number): { line: string; outside: number } {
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
  const line = parts
    .map(([name, lo, hi]) => {
      const g = zone(lo, hi);
      if (g.length === 0) return `${name}: no isos`;
      const r = foldScan(F.surface, [{ name, v0: 0, v1: 1, planSign: sign }], g)[0]!;
      outside += r.flips + r.planWrong;
      return `${name} (${g.length} isos) flips ${r.flips} plan-wrong ${r.planWrong} skipped ${r.skipped}`;
    })
    .join('; ');
  return { line: `  folds: ${line}`, outside };
}

/** The distances (cm) at which the corners are approached. */
const APPROACH = [2, 1, 0.5, 0.25, 0.1];

/**
 * Each corner approached along each of its two edges: the G1 angle (fill normal to ring normal) at
 * the edge point whose plan distance from the corner is each of `APPROACH`, and that angle times
 * the distance (constant if the error grows as 1 / distance).
 */
function approachOf(band: NurbsSurface, F: Heights): string[] {
  const S = F.surface;
  const out: string[] = [];
  const corners: [string, number, number][] = [
    ['nose +', F.sN, 0],
    ['tail +', F.sT, 0],
    ['nose -', F.sN, 1],
    ['tail -', F.sT, 1],
  ];
  for (const [name, uc, wc] of corners) {
    const c = surfacePoint(S, uc, wc);
    const along = (side: boolean, d: number): [number, number] => {
      // bisection on the edge's parameter for the plan distance d from the corner
      const pt = (t: number): [number, number] =>
        side
          ? [uc + (uc === F.sN ? t : -t) * (F.sT - F.sN), wc]
          : [uc, wc === 0 ? 0.5 * t : 1 - 0.5 * t];
      const dist = (t: number): number => {
        const [u, w] = pt(t);
        const q = surfacePoint(S, u, w);
        return Math.hypot(q.x - c.x, q.y - c.y);
      };
      let lo = 0;
      let hi = 1;
      if (dist(hi) < d) return [NaN, NaN];
      for (let k = 0; k < 80; k++) {
        const m = 0.5 * (lo + hi);
        if (dist(m) < d) lo = m;
        else hi = m;
      }
      return pt(0.5 * (lo + hi));
    };
    for (const side of [true, false]) {
      const cells = APPROACH.map((d) => {
        const [u, w] = along(side, d);
        if (Number.isNaN(u)) return `${d}: -`;
        const a = lineAngle(fillNormal(F, u, w), ringNormalAt(band, F, u, w));
        return `${d}: ${e2(a)} (x d ${e2(a * d)})`;
      });
      out.push(`  ${name}, along the ${side ? 'side' : 'end'}: ${cells.join(', ')}`);
    }
  }
  return out;
}

/** The fill's normal along rays into each corner, against the ring's normal at the corner. */
const RAY_DEG = [5, 30, 60, 85];
const RAY_T = [1e-2, 1e-3, 1e-4, 1e-5, 1e-6];

function raysOf(band: NurbsSurface, F: Heights): string[] {
  const out: string[] = [];
  const corners: [string, number, number][] = [
    ['nose +', F.sN, 0],
    ['tail +', F.sT, 0],
    ['nose -', F.sN, 1],
    ['tail -', F.sT, 1],
  ];
  for (const [name, uc, wc] of corners) {
    const N = ringNormalAt(band, F, uc, wc);
    const cells = RAY_DEG.map((deg) => {
      const th = deg / DEG;
      const a = RAY_T.map((t) => {
        const u = uc + (uc === F.sN ? 1 : -1) * t * Math.cos(th) * (F.sT - F.sN);
        const w = wc === 0 ? t * Math.sin(th) : 1 - t * Math.sin(th);
        return lineAngle(fillNormal(F, u, w), N);
      });
      return `${deg} deg: ${a.map(e2).join(' > ')}`;
    });
    out.push(
      `  ${name} rays (angle to the ring's corner normal, t ${RAY_T.map(e2).join(' > ')}): ${cells.join('; ')}`,
    );
  }
  return out;
}

/** The redundancy: each dropped corner equation, as a slope miss and as the seam's normal angle there. */
function redundancyOf(band: NurbsSurface, F: Heights): string {
  return F.redundancy
    .map((r) => {
      const a = lineAngle(fillNormal(F, r.u, r.w), ringNormalAt(band, F, r.u, r.w));
      return `${r.corner} at ${f(r.fromCorner, 3)} cm: slope ${e2(r.slope)}, G1 ${e2(a)} deg`;
    })
    .join('; ');
}

const chainsLine = (F: Heights): string =>
  `  collocations: ${F.chains.map((c) => `${c.name} ${c.count} controls, rank ${c.rank}/${c.rows}, miss ${e2(c.maxError)}, kappa ${f(c.kappa, 2)}`).join('; ')}; columns rank ${F.columns.rank}/${F.columns.rows}, residual ${e2(F.columns.residual)}`;

/** The whole reading of one fill; returns the gate failures. */
function readFill(
  file: string,
  label: string,
  band: NurbsSurface,
  F: Heights,
  half: number,
  loop: PlanLoop,
): string[] {
  const fails: string[] = [];
  emit(
    file,
    `\n### ${label}: ${F.surface.u.count} x ${F.surface.v.count} controls, ${f(F.ms, 0)} ms`,
  );
  emit(file, chainsLine(F));
  emit(file, `  redundancy (dropped corner equations): ${redundancyOf(band, F)}`);
  const folds = foldsOf(F, half);
  emit(file, folds.line);
  if (folds.outside > 0) fails.push(`${label}: ${folds.outside} folds`);
  const c = containFace(F.which, F.surface, loop, 400, 120);
  emit(file, `  containment: ${c.outside} of ${c.samples} outside, worst ${e2(c.worst)}`);
  if (c.outside > 0) fails.push(`${label}: containment ${c.outside}`);
  for (const s of seamsOf(F)) {
    emit(file, seamLine(s));
    if (!(s.gap <= 1e-9)) fails.push(`${label} ${s.name}: G0 ${e2(s.gap)}`);
    if (s.out > CLEAN_BUDGET.g1Degrees) fails.push(`${label} ${s.name}: G1 ${e2(s.out)}`);
  }
  for (const l of approachOf(band, F)) emit(file, l);
  for (const l of raysOf(band, F)) emit(file, l);
  const st = stringerRead(F.surface, F.sN, F.sT, half, FILL_BLEND);
  emit(file, `  stringer (target max ${e2(F.stringerTarget)}): ${st.line}`);
  if (!(st.out <= CLEAN_BUDGET.g1Degrees)) fails.push(`${label}: stringer ${e2(st.out)}`);
  return fails;
}

// ---------------------------------------------------------------------------------------------
// M3a: the pebble
// ---------------------------------------------------------------------------------------------

const DEVICE = { footTie: 'g1', footTangent: true } as const;

study('the heights-only fill: M3a, the pebble', () => {
  it.skipIf(PART !== 'm3a')(
    'pebble, device ring, 64 and 128 spans',
    () => {
      const out = 'm3a.txt';
      const p = PEBBLE;
      const o = pebbleOracle(p);
      const ph = pebbleHalfLength(p);
      const dense = pebbleOutline(p, 0.01);
      const loop = polygonLoop(
        Float64Array.from([...dense.x, ...[...dense.x].reverse().slice(1, -1)]),
        Float64Array.from([
          ...dense.y,
          ...[...dense.y]
            .reverse()
            .slice(1, -1)
            .map((y) => -y),
        ]),
        0,
      );
      const fails: string[] = [];
      for (const spans of JSON.parse(process.env.M3_SPANS ?? '[64, 128]') as number[]) {
        const run: PebbleRun = runPebble(p, { spans, ...RING_LINES, ...DEVICE });
        const band = run.ring.band;
        const base: Omit<HeightsOptions, 'which' | 'height'> = {
          gs: RING_LINES.gs,
          halfLength: ph,
          across: () => [0, 0],
        };
        const deck = heightsOf(band, run.O, { ...base, which: 'deck', height: () => p.h });
        const bottom = heightsOf(band, run.O, { ...base, which: 'bottom', height: () => -p.h });
        emit(out, `\n## ${spans} spans (ring and committed fills ${f(run.ms, 0)} ms)`);
        for (const F of [deck, bottom])
          fails.push(...readFill(out, `${spans} spans ${F.which}`, band, F, ph, loop));
        // the corner order's sensitivity: the columns first
        for (const which of ['deck', 'bottom'] as const) {
          const G = heightsOf(band, run.O, {
            ...base,
            which,
            height: () => (which === 'deck' ? p.h : -p.h),
            first: 'columns',
          });
          const F = which === 'deck' ? deck : bottom;
          const inZone = (H: Heights): number => Math.max(...seamsOf(H).map((s) => s.max));
          emit(
            out,
            `  ${which}, the columns first: redundancy ${redundancyOf(band, G)}; G1 max on the seams ${e2(inZone(G))} (rows first ${e2(inZone(F))}); largest height change ${e2(maxDiff(F.surface, G.surface))} cm`,
          );
        }
        // volume, area, distance
        const sense = Object.fromEntries(run.faces.map((x) => [x.name, x.sameSense]));
        const faces = [
          { face: band, sameSense: sense['ring +']! },
          { face: mirrored(band), sameSense: sense['ring -']! },
          { face: deck.surface, sameSense: sense['deck']! },
          { face: bottom.surface, sameSense: sense['bottom']! },
        ];
        const V = enclosedVolume(faces).value;
        const S = faces.reduce((t, x) => t + surfaceArea(x.face, { quadRel: 1e-12 }).value, 0);
        const dist = (F: Heights): number => {
          let m = 0;
          for (let i = 0; i <= 400; i++)
            for (let j = 0; j <= 80; j++) {
              const q = surfacePoint(F.surface, F.sN + ((F.sT - F.sN) * i) / 400, j / 80);
              m = Math.max(m, Math.abs(pebbleDistance(p, q.x, q.y, q.z)));
            }
          return m;
        };
        emit(
          out,
          `\n  volume ${f(V, 6)} (dV/V ${e2((V - o.V) / o.V)}), area ${f(S, 6)} (dS/S ${e2((S - o.S) / o.S)}); largest distance to the pebble: deck ${e2(dist(deck))}, bottom ${e2(dist(bottom))} cm`,
        );
      }
      emit(out, `\ngate failures: ${fails.length === 0 ? 'none' : fails.join('; ')}`);
      expect(fails).toEqual([]);
    },
    3_600_000,
  );
});

/** The largest height difference between two nets on the same bases (cm). */
function maxDiff(a: NurbsSurface, b: NurbsSurface): number {
  let m = 0;
  for (let k = 0; k < a.cw.length; k += 4) m = Math.max(m, Math.abs(a.cw[k + 2]! - b.cw[k + 2]!));
  return m;
}

// ---------------------------------------------------------------------------------------------
// M3b: the Shortboard
// ---------------------------------------------------------------------------------------------

type Height = (x: number, y: number) => number;

/** The authored panel's gradient at the stringer (x, 0+): h_x central, h_y one-sided with a Richardson step. */
const lawGradient =
  (H: Height) =>
  (x: number): readonly [number, number] => {
    const e = LAW_DY;
    const d = (h: number): number => (H(x, h) - H(x, 0)) / h;
    return [(H(x + e, 0) - H(x - e, 0)) / (2 * e), 2 * d(e / 2) - d(e)];
  };

/** The authored crease across the stringer at x: the angle between the panel's normals at (x, 0+) and (x, 0-). */
const creaseAt = (g: readonly [number, number]): number =>
  lineAngle([-g[0], -g[1], 1], [-g[0], g[1], 1]);

/** The stringer's kink less the authored crease along u, outside the corner zones (largest |difference|). */
function stringerAgainst(F: Heights, half: number, H: Height): { line: string; worst: number } {
  const grad = lawGradient(H);
  const us = uGrid(F.sN, F.sT);
  let worst = 0;
  let at = 0;
  let crease = 0;
  for (const u of us) {
    if (Math.min(u - F.sN, F.sT - u) * half < CLEAN_BUDGET.cornerZone) continue;
    const kink = angleOf(normalOf(F.surface, u, 0.5, 'left'), normalOf(F.surface, u, 0.5, 'right'));
    const c = creaseAt(grad(surfacePoint(F.surface, u, 0.5).x));
    crease = Math.max(crease, c);
    if (Math.abs(kink - c) > Math.abs(worst)) [worst, at] = [kink - c, u];
  }
  return {
    line: `kink less the authored crease outside the corner zones: ${e2(worst)} deg at ${fromCorner(F.sN, F.sT, at, half)} (largest authored crease ${e2(crease)} deg)`,
    worst,
  };
}

/** Vertical rays on a triangle mesh: the top and bottom z over a plan point (as clean-ends.measure.test.ts's). */
function rayCaster(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
): (x: number, y: number) => { top: number; bottom: number } | null {
  const cell = 0.5;
  const grid = new Map<string, number[]>();
  const nt = indices.length / 3;
  for (let k = 0; k < nt; k++) {
    const vs = [0, 1, 2].map((m) => 3 * indices[3 * k + m]!);
    const xs = vs.map((a) => positions[a]!);
    const ys = vs.map((a) => positions[a + 1]!);
    for (let a = Math.floor(Math.min(...xs) / cell); a <= Math.floor(Math.max(...xs) / cell); a++)
      for (
        let b = Math.floor(Math.min(...ys) / cell);
        b <= Math.floor(Math.max(...ys) / cell);
        b++
      ) {
        const key = `${a},${b}`;
        let l = grid.get(key);
        if (l === undefined) grid.set(key, (l = []));
        l.push(k);
      }
  }
  return (px, py) => {
    const l = grid.get(`${Math.floor(px / cell)},${Math.floor(py / cell)}`);
    if (l === undefined) return null;
    let top = -Infinity;
    let bottom = Infinity;
    for (const k of l) {
      const [a, b, c] = [0, 1, 2].map((m) => 3 * indices[3 * k + m]!) as [number, number, number];
      const x0 = positions[a]!;
      const y0 = positions[a + 1]!;
      const x1 = positions[b]! - x0;
      const y1 = positions[b + 1]! - y0;
      const x2 = positions[c]! - x0;
      const y2 = positions[c + 1]! - y0;
      const det = x1 * y2 - x2 * y1;
      if (Math.abs(det) < 1e-18) continue;
      const qx = px - x0;
      const qy = py - y0;
      const s = (qx * y2 - x2 * qy) / det;
      const t = (x1 * qy - qx * y1) / det;
      if (s < -1e-12 || t < -1e-12 || s + t > 1 + 1e-12) continue;
      const z =
        positions[a + 2]! +
        s * (positions[b + 2]! - positions[a + 2]!) +
        t * (positions[c + 2]! - positions[a + 2]!);
      top = Math.max(top, z);
      bottom = Math.min(bottom, z);
    }
    return top > bottom ? { top, bottom } : null;
  };
}

/** The plan inversion's acceptance: the plan residual (cm) of a found point. */
const PLAN_HIT = 1e-10;

/**
 * The height of a surface over a plan point, on the parameter box [u0, u1] x [v0, v1]: Newton on
 * the plan map from the nearest of a grid of seeds; null when the point is not over the box.
 */
function heightOver(
  S: NurbsSurface,
  box: [number, number, number, number],
  nu = 600,
  nv = 60,
): (x: number, y: number) => number | null {
  const [u0, u1, v0, v1] = box;
  const seeds: number[] = [];
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const u = u0 + ((u1 - u0) * i) / nu;
      const v = v0 + ((v1 - v0) * j) / nv;
      const p = surfacePoint(S, u, v);
      seeds.push(u, v, p.x, p.y);
    }
  return (x, y) => {
    let best = Infinity;
    let u = u0;
    let v = v0;
    for (let k = 0; k < seeds.length; k += 4) {
      const d = (seeds[k + 2]! - x) ** 2 + (seeds[k + 3]! - y) ** 2;
      if (d < best) [best, u, v] = [d, seeds[k]!, seeds[k + 1]!];
    }
    for (let it = 0; it < 60; it++) {
      const d = surfaceDerivatives(S, u, v, 1);
      const rx = d.S.x - x;
      const ry = d.S.y - y;
      if (Math.hypot(rx, ry) < PLAN_HIT) return d.S.z;
      const det = d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
      if (det === 0) return null;
      const du = (rx * d.Sv.y - ry * d.Sv.x) / det;
      const dv = (d.Su.x * ry - d.Su.y * rx) / det;
      u = Math.min(u1, Math.max(u0, u - du));
      v = Math.min(v1, Math.max(v0, v - dv));
    }
    return null;
  };
}

/** Where the ring foot's angle to the authored panel peaks in the body (outside the corner zones): the five largest local maxima. */
function footPeaks(
  band: NurbsSurface,
  which: 'deck' | 'bottom',
  H: Height,
  sN: number,
  sT: number,
  half: number,
): string {
  const v0 = which === 'deck' ? 1 : 3;
  const rail = which === 'deck' ? 'right' : 'left';
  const N = 8000;
  const a = new Float64Array(N + 1);
  const xs = new Float64Array(N + 1);
  const e = 1e-3;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const r = surfaceDerivatives(band, u, v0, 1, { v: rail });
    const { x, y } = r.S;
    const fx = (H(x + e, y) - H(x - e, y)) / (2 * e);
    const fy = (H(x, y + e) - H(x, y - e)) / (2 * e);
    const nr = [
      r.Su.y * r.Sv.z - r.Su.z * r.Sv.y,
      r.Su.z * r.Sv.x - r.Su.x * r.Sv.z,
      r.Su.x * r.Sv.y - r.Su.y * r.Sv.x,
    ];
    a[i] = lineAngle(nr, [-fx, -fy, 1]);
    xs[i] = x;
  }
  const cz = CLEAN_BUDGET.cornerZone / half;
  const peaks: number[] = [];
  for (let i = 1; i < N; i++) {
    const u = i / N;
    if (u < sN + cz || u > sT - cz) continue;
    if (a[i]! >= a[i - 1]! && a[i]! >= a[i + 1]!) peaks.push(i);
  }
  peaks.sort((p, q) => a[q]! - a[p]!);
  return peaks
    .slice(0, 5)
    .map((i) => {
      const u = i / N;
      const d = Math.min(u - sN, sT - u) * half;
      return `${e2(a[i]!)} deg at s ${f(u, 4)} (x ${f(xs[i]!, 2)}, ${f(d, 2)} cm of outline from the ${u - sN < sT - u ? 'nose' : 'tail'} fill corner)`;
    })
    .join('; ');
}

/** The distances (cm) along each plus side edge at which the collocation's miss is read. */
const PROFILE = Array.from({ length: 26 }, (_, k) => 0.1 * k);

/**
 * The side seam near each plus corner (nose, tail): at each of `PROFILE` cm of outline from the
 * corner, the height slope's miss (the fill's `Z_w` less the ring's `g`), the plan's across
 * component `perp|P_w|` (P_w's part normal to the foot, which the miss is divided by), the G1
 * angle, and `atan(miss / perp)`; `*` marks a Greville point within 0.05 cm.
 */
function profileNear(band: NurbsSurface, F: Heights, half: number): string[] {
  const U = F.surface.u;
  const gv = Array.from(
    { length: U.count },
    (_, i) => (U.knots[i + 1]! + U.knots[i + 2]! + U.knots[i + 3]!) / 3,
  );
  return (['nose', 'tail'] as const).map((end) => {
    const cells = PROFILE.map((d) => {
      const u = end === 'nose' ? F.sN + d / half : F.sT - d / half;
      const q = surfaceDerivatives(F.surface, u, 0, 1);
      const N = ringNormal(band, F, u, false);
      const g = -(N[0]! * q.Sv.x + N[1]! * q.Sv.y) / N[2]!;
      const miss = q.Sv.z - g;
      const perp = Math.abs(q.Su.x * q.Sv.y - q.Su.y * q.Sv.x) / Math.hypot(q.Su.x, q.Su.y);
      const a = lineAngle(fillNormal(F, u, 0), N);
      const mark = gv.some((x) => Math.abs(x - u) * half < 0.05) ? '*' : '';
      return `${f(d, 1)}${mark} ${e2(miss)}/${e2(perp)} ${e2(a)} (${e2(Math.atan(Math.abs(miss) / perp) * DEG)})`;
    });
    return `  ${end} side seam, cm: miss/perp|P_w| G1 deg (atan(miss/perp)): ${cells.join('; ')}`;
  });
}

/** The x stations of E6 (cm from the tail, and from the nose tip). */
const STATIONS = [0.5, 1, 2, 5, 20, 60, 100];
/** A station's half width in x (cm) and its reach in from the fill's edge (cm), as round 3's. */
const STATION_BAND = 0.05;
const STATION_DEPTH = 3;
/** The depth bins of the signed difference profile (cm in from the fill's edge). */
const DEPTHS = [0, 0.05, 0.1, 0.25, 0.5, 1, 2, 3];

/** The fill against the authored height: E6 by station (corner zones included), the body, the profile by depth. */
function againstAuthored(
  F: Heights,
  H: Height,
  xTip: number,
  half: number,
): { lines: string[]; body: number; stations: { name: string; max: number }[] } {
  const us = uGrid(F.sN, F.sT, 1200);
  const ws: number[] = Array.from({ length: 201 }, (_, j) => (0.5 * j) / 200);
  for (let q = 0; q <= 40; q++) ws.push(10 ** (-6 + (5 * q) / 40) * 0.5);
  const vs = [...new Set(ws)].sort((a, b) => a - b);
  const edge: [number, number][] = [];
  for (const u of uGrid(F.sN, F.sT, 2000)) {
    const p = surfacePoint(F.surface, u, 0);
    edge.push([p.x, p.y]);
  }
  for (const w of vs)
    for (const u of [F.sN, F.sT]) {
      const p = surfacePoint(F.surface, u, w);
      edge.push([p.x, p.y]);
    }
  const cell = 1;
  const grid = new Map<string, [number, number][]>();
  for (const pnt of edge) {
    const k = `${Math.floor(pnt[0] / cell)},${Math.floor(pnt[1] / cell)}`;
    const l = grid.get(k) ?? [];
    l.push(pnt);
    grid.set(k, l);
  }
  const depthOf = (x: number, y: number): number => {
    let d = Infinity;
    const r = Math.ceil(STATION_DEPTH / cell) + 1;
    const ix = Math.floor(x / cell);
    const iy = Math.floor(y / cell);
    for (let a = ix - r; a <= ix + r; a++)
      for (let b = iy - r; b <= iy + r; b++)
        for (const [ex, ey] of grid.get(`${a},${b}`) ?? [])
          d = Math.min(d, Math.hypot(x - ex, y - ey));
    return d;
  };
  const stations: [string, number][] = [
    ...STATIONS.map((d): [string, number] => [`tail x ${d}`, d]),
    ...STATIONS.map((d): [string, number] => [`nose tip - ${d}`, xTip - d]),
  ];
  const st = stations.map(() => ({ max: 0, n: 0, corner: 0 }));
  let body = 0;
  let bodyAt = '';
  const bins = DEPTHS.slice(1).map(() => ({
    lo: Infinity,
    hi: -Infinity,
    loEnd: Infinity,
    hiEnd: -Infinity,
  }));
  for (const u of us) {
    const dc = Math.min(u - F.sN, F.sT - u) * half;
    const inBody = dc >= FILL_BLEND;
    for (const w of vs) {
      const p = surfacePoint(F.surface, u, w);
      const delta = p.z - H(p.x, p.y);
      const near = nearCorner(F, p.x, p.y) < CLEAN_BUDGET.cornerZone;
      const inStation = stations.map(([, x0]) => Math.abs(p.x - x0) <= STATION_BAND);
      const depth = depthOf(p.x, p.y);
      inStation.forEach((b, k) => {
        if (!b || depth > STATION_DEPTH) return;
        const s = st[k]!;
        s.n++;
        if (near) s.corner++;
        if (Math.abs(delta) > Math.abs(s.max)) s.max = delta;
      });
      if (inBody && Math.abs(delta) > Math.abs(body)) {
        body = delta;
        bodyAt = `x ${f(p.x, 2)} y ${f(p.y, 2)}, ${f(depth, 3)} cm in`;
      }
      const k = DEPTHS.findIndex((d, q) => q > 0 && depth < d) - 1;
      if (k >= 0) {
        const bin = bins[k]!;
        if (inBody) {
          bin.lo = Math.min(bin.lo, delta);
          bin.hi = Math.max(bin.hi, delta);
        } else {
          bin.loEnd = Math.min(bin.loEnd, delta);
          bin.hiEnd = Math.max(bin.hiEnd, delta);
        }
      }
    }
  }
  const lines = [
    `  against the authored height (cm), by station within ${STATION_DEPTH} cm of the fill's edge, corner zones included: ${stations
      .map(
        ([name], k) =>
          `${name} ${e2(st[k]!.max)} (${st[k]!.n} samples, ${st[k]!.corner} in a corner zone)`,
      )
      .join('; ')}`,
    `  body (end blends 0): largest |fill - authored| ${e2(body)} cm at ${bodyAt}`,
    `  signed profile by depth in from the edge (cm: body min/max | end zones min/max): ${bins
      .map(
        (b, k) =>
          `[${DEPTHS[k]}, ${DEPTHS[k + 1]}) ${e2(b.lo)}/${e2(b.hi)} | ${e2(b.loEnd)}/${e2(b.hiEnd)}`,
      )
      .join('; ')}`,
  ];
  return { lines, body, stations: stations.map(([name], k) => ({ name, max: st[k]!.max })) };
}

study('the heights-only fill: M3b, the Shortboard', () => {
  it.skipIf(PART !== 'm3b')(
    'Shortboard, device ring, seven lines',
    () => {
      const out = 'm3b.txt';
      const fails: string[] = [];
      const board = studyBoard('shortboard');
      const rr = runRing({ board: 'shortboard', ...RING_LINES, contours: 'lines', ...DEVICE });
      const to = Math.max(...rr.half.dense.x);
      const sec = sectionOf(board, 0, to);
      const half = curveLength(rr.pb.O).value;
      const loop = planLoopOf(board);
      const band = rr.ring.band;
      emit(
        out,
        `Shortboard, device ring: ${f(rr.ms.native + rr.ms.ring, 0)} ms; half outline ${f(half, 2)} cm; nose tip x ${f(to, 2)}`,
      );
      // the authored crease across the stringer, toward both tips
      for (const which of ['deck', 'bottom'] as const) {
        const g = lawGradient((x, y) => sec.height(which, x, y));
        emit(
          out,
          `authored ${which}, slope across at the stringer dz/dy (Richardson) and the crease (deg) at x: ${CREASE_XS(
            to,
          )
            .map((x) => `${f(x, 2)}: ${e2(g(x)[1])} (${e2(creaseAt(g(x)))})`)
            .join(', ')}`,
        );
      }
      const fills: Heights[] = [];
      for (const which of ['deck', 'bottom'] as const) {
        const H: Height = (x, y) => sec.height(which, x, y);
        const base: HeightsOptions = {
          which,
          gs: RING_LINES.gs,
          height: H,
          halfLength: half,
          across: lawGradient(H),
          // round 4's reading, reproducible: the authored crease held and the ring's own U (the
          // defaults since rounds 5 and 6 are the smooth stringer and the refined U)
          stringer: 'authored',
          refine: 'off',
        };
        const F = heightsOf(band, rr.pb.O, base);
        fills.push(F);
        const label = `Shortboard ${which}`;
        fails.push(
          ...readFill(out, label, band, F, half, loop).filter((x) => !x.includes('stringer')),
        );
        const sa = stringerAgainst(F, half, H);
        emit(out, `  stringer: ${sa.line}`);
        if (!(Math.abs(sa.worst) <= CLEAN_BUDGET.g1Degrees))
          fails.push(`${label}: stringer ${e2(sa.worst)}`);
        for (const l of profileNear(band, F, half)) emit(out, l);
        const A = againstAuthored(F, H, to, half);
        for (const l of A.lines) emit(out, l);
        if (!(Math.abs(A.body) <= CLEAN_BUDGET.curveFit))
          fails.push(`${label}: body ${e2(A.body)}`);
        // the brief's letter on the bottom: the stringer left free
        if (which === 'bottom') {
          const G = heightsOf(band, rr.pb.O, { ...base, across: 'free' });
          emit(
            out,
            `  bottom, the stringer free: ${stringerRead(G.surface, G.sN, G.sT, half, FILL_BLEND).line}; ${stringerAgainst(G, half, H).line}`,
          );
        }
        const G = heightsOf(band, rr.pb.O, { ...base, first: 'columns' });
        const g1 = (X: Heights): string =>
          seamsOf(X)
            .map((x) => e2(x.out))
            .join(' / ');
        emit(
          out,
          `  ${which}, the columns first: redundancy ${redundancyOf(band, G)}; G1 outside cornerZone per seam ${g1(G)} (rows first ${g1(F)}); largest height change ${e2(maxDiff(F.surface, G.surface))} cm`,
        );
        for (const l of approachOf(band, G).slice(0, 2)) emit(out, `  columns first:${l}`);
        // the plan map's end blends: the amplification's profile is the plan's
        if (which === 'deck')
          for (const blend of [3, 12]) {
            const B = heightsOf(band, rr.pb.O, { ...base, blend });
            const c = containFace(which, B.surface, loop, 400, 120);
            emit(
              out,
              `  deck, end blends ${blend} cm: G1 outside cornerZone per seam ${g1(B)}; ${foldsOf(B, half).line.trim()}; containment ${c.outside} outside`,
            );
            for (const l of profileNear(band, B, half).slice(0, 1))
              emit(out, `  blends ${blend}:${l}`);
          }
      }

      // the solid's thickness against today's view mesh, by vertical rays
      const [deck, bottom] = fills as [Heights, Heights];
      const K = kernelOf(board);
      const ray = rayCaster(K.mesh.positions, K.mesh.indices);
      const zDeck = heightOver(deck.surface, [deck.sN, deck.sT, 0, 0.5]);
      const zBottom = heightOver(bottom.surface, [bottom.sN, bottom.sT, 0, 0.5]);
      const zRingTop = heightOver(band, [0, 1, 1, 2], 2000, 40);
      const zRingBottom = heightOver(band, [0, 1, 2, 3], 2000, 40);
      const thickness = (
        x: number,
        y: number,
      ): { ours: number | null; today: number | null; where: string } => {
        const ay = Math.abs(y);
        const td = zDeck(x, ay);
        const tb = zBottom(x, ay);
        const top = td ?? zRingTop(x, ay);
        const bot = tb ?? zRingBottom(x, ay);
        const t = ray(x, y);
        return {
          ours: top !== null && bot !== null ? top - bot : null,
          today: t === null ? null : t.top - t.bottom,
          where: `${td !== null ? 'deck fill' : 'ring'} / ${tb !== null ? 'bottom fill' : 'ring'}`,
        };
      };
      const d = rr.half.dense;
      let xTail = Infinity;
      for (const x of d.x) xTail = Math.min(xTail, x);
      const widthAt = (x0: number): number => {
        let w = 0;
        for (let j = 1; j < d.x.length; j++) {
          const [xa, xb] = [d.x[j - 1]!, d.x[j]!];
          if ((xa - x0) * (xb - x0) <= 0 && xa !== xb) {
            const t = (x0 - xa) / (xb - xa);
            w = Math.max(w, d.y[j - 1]! + t * (d.y[j]! - d.y[j - 1]!));
          }
        }
        return w;
      };
      for (const dx of [0.1, 0.5, 1, 2, 3]) {
        const x = xTail + dx;
        const w = widthAt(x);
        let worst = 0;
        let at = '';
        let missing = 0;
        for (let k = 0; k <= 60; k++) {
          const y = ((w - 0.1) * k) / 60;
          const t = thickness(x, y);
          if (t.ours === null || t.today === null) {
            missing++;
            continue;
          }
          if (Math.abs(t.ours - t.today) > Math.abs(worst)) {
            worst = t.ours - t.today;
            at = `y ${f(y, 2)} (${t.where}; ours ${f(t.ours, 4)}, today ${f(t.today, 4)})`;
          }
        }
        emit(
          out,
          `thickness at tail x ${dx} (half width ${f(w, 2)}): ours less today's mesh at most ${e2(worst)} cm at ${at}; ${missing} samples unread`,
        );
        if (!(Math.abs(worst) <= CLEAN_BUDGET.endThickness))
          fails.push(`thickness at tail x ${dx}: ${e2(worst)}`);
      }
      {
        let worst = 0;
        let at = '';
        let n = 0;
        let missing = 0;
        for (let j = 1; j < d.x.length - 1; j++) {
          if (d.x[j]! > xTail + 3) continue;
          const tx = d.x[j + 1]! - d.x[j - 1]!;
          const ty = d.y[j + 1]! - d.y[j - 1]!;
          const l = Math.hypot(tx, ty);
          const x = d.x[j]! - (0.1 * ty) / l;
          const y = d.y[j]! + (0.1 * tx) / l;
          const t = thickness(x, y);
          if (t.ours === null || t.today === null) {
            missing++;
            continue;
          }
          n++;
          if (Math.abs(t.ours - t.today) > Math.abs(worst)) {
            worst = t.ours - t.today;
            at = `x ${f(x, 3)} y ${f(y, 3)} (${t.where}; ours ${f(t.ours, 4)}, today ${f(t.today, 4)})`;
          }
        }
        emit(
          out,
          `thickness 1 mm in from the outline along the tail (x <= ${f(xTail + 3, 2)}; ${n} points, ${missing} unread): ours less today's mesh at most ${e2(worst)} cm at ${at}`,
        );
        if (!(Math.abs(worst) <= CLEAN_BUDGET.endThickness))
          fails.push(`thickness along the tail: ${e2(worst)}`);
      }

      {
        // the same against the mesh's own vertices (exact samples of today's surface; the rays
        // above read its linear interpolation between them): each vertex against the nearer of
        // our top and bottom over its plan point, at least 1 mm in from the outline
        const P = K.mesh.positions;
        let worst = 0;
        let at = '';
        let n = 0;
        for (let k = 0; k < P.length; k += 3) {
          const [x, y, z] = [P[k]!, P[k + 1]!, P[k + 2]!];
          if (x > xTail + 3) continue;
          let din = Infinity;
          for (let j = 0; j < d.x.length; j++)
            din = Math.min(din, Math.hypot(x - d.x[j]!, Math.abs(y) - d.y[j]!));
          if (din < 0.1) continue;
          const ay = Math.abs(y);
          const top = zDeck(x, ay) ?? zRingTop(x, ay);
          const bot = zBottom(x, ay) ?? zRingBottom(x, ay);
          if (top === null || bot === null) continue;
          const e = Math.abs(z - top) < Math.abs(z - bot) ? z - top : z - bot;
          n++;
          if (Math.abs(e) > Math.abs(worst)) [worst, at] = [e, `x ${f(x, 3)} y ${f(y, 3)}`];
        }
        emit(
          out,
          `today's mesh vertices at the tail (x <= ${f(xTail + 3, 2)}, at least 1 mm in; ${n} vertices) against our top or bottom: at most ${e2(worst)} cm at ${at} (reported, not gated)`,
        );
      }
      // round 3's largest body angles of the ring foot: where they sit (device ring, three boards)
      for (const name of ['shortboard', 'fish-shortboard', 'swallow-shortboard'] as const) {
        const r =
          name === 'shortboard'
            ? rr
            : runRing({ board: name, ...RING_LINES, contours: 'lines', ...DEVICE });
        const sc = sectionOf(studyBoard(name), 0, Math.max(...r.half.dense.x));
        const hl = curveLength(r.pb.O).value;
        const [sN, sT] = [fills[0]!.sN, fills[0]!.sT];
        const corners = name === 'shortboard' ? [sN, sT] : fillCornersOf(r);
        for (const which of ['deck', 'bottom'] as const)
          emit(
            out,
            `foot angle peaks, ${name} ${which} (fill corners s ${f(corners[0]!, 4)} / ${f(corners[1]!, 4)}): ${footPeaks(r.ring.band, which, (x, y) => sc.height(which, x, y), corners[0]!, corners[1]!, hl)}`,
          );
      }
      emit(out, `\ngate failures: ${fails.length === 0 ? 'none' : fails.join('; ')}`);
      expect(fails).toEqual([]);
    },
    3_600_000,
  );
});

const fillCornersOf = (r: ReturnType<typeof runRing>): [number, number] => fillCorners(r.pb.O);

// ---------------------------------------------------------------------------------------------
// Round 5: four measurements on the Shortboard's ends (docs/design/clean-ends.md, section 10)
// ---------------------------------------------------------------------------------------------

/** Item 1: the refinements of the fill's U near the corners, and their reach (cm of outline from each corner). */
const R5_FACTORS = [1, 2, 4, 8];
const R5_REACH = 3;
/** Item 1: the profile's step along each side edge (cm). */
const R5_STEP = 0.01;
/** Item 2: the curvature jump's peaks listed per seam. */
const R5_PEAKS = 5;
/** Item 3: the view mesh at 1/k of its face size. */
const R5_MESH = [1, 2, 4, 8];
/** Item 3: a station's half width in x for the vertex reading (cm). */
const R5_VERTEX_BAND = 0.05;
/** Item 4: the x range, its step, the station inside it, and how far in from the foot the second reading sits (cm). */
const R5_X: [number, number, number] = [28, 38, 0.5];
const R5_STATION = 30.48;
const R5_IN = 0.434;
/** Item 4: finite-difference steps (cm) for the authored panel's slopes and curvatures. */
const R5_FD = [1e-2, 1e-3];
/** The smooth stringer's price: the x stations (cm) and the distances from the stringer (cm) read. */
const R5_PRICE_X = [0.01, 0.5, 1, 2, 5, 10, 20, 30, 183, 184, 185, 186, 187, 188];
const R5_PRICE_Y = [0, 0.05, 0.1, 0.25, 0.5, 1, 1.5, 2, 2.5, 3];
/** Item 4: the break scan's x range (cm), its reach outside the foot and its step (cm). */
const R5_BREAK: [number, number] = [30, 42];
const R5_SCAN = 0.5;
const R5_SCAN_STEP = 0.01;
const R5_PROFILE_STEP = 0.05;

function shortboardSetup(): {
  board: ReturnType<typeof studyBoard>;
  rr: ReturnType<typeof runRing>;
  to: number;
  sec: ReturnType<typeof sectionOf>;
  half: number;
  band: NurbsSurface;
  base: (which: 'deck' | 'bottom') => HeightsOptions;
} {
  const board = studyBoard('shortboard');
  const rr = runRing({ board: 'shortboard', ...RING_LINES, contours: 'lines', ...DEVICE });
  const to = Math.max(...rr.half.dense.x);
  const sec = sectionOf(board, 0, to);
  const half = curveLength(rr.pb.O).value;
  const base = (which: 'deck' | 'bottom'): HeightsOptions => {
    const H: Height = (x, y) => sec.height(which, x, y);
    return { which, gs: RING_LINES.gs, height: H, halfLength: half, across: lawGradient(H) };
  };
  return { board, rr, to, sec, half, band: rr.ring.band, base };
}

/** Item 1: an interior window of the profile (cm from the corner), clear of cornerZone's edge and of the refinement's. */
const R5_WINDOW: [number, number] = [1.5, 2.5];

interface Miss {
  readonly end: 'nose' | 'tail';
  readonly miss: number;
  readonly at: number;
  readonly ang: number;
  readonly missOut: number;
  readonly outAt: number;
  readonly angOut: number;
  readonly angOutAt: number;
  readonly win: number;
  readonly winAt: number;
}

/** Item 1: along each plus side edge, 0 to `R5_REACH` cm from the corner: the slope miss and its angle, largest over all, outside cornerZone and in `R5_WINDOW`, and where. */
function missNear(band: NurbsSurface, F: Heights, half: number): Miss[] {
  return (['nose', 'tail'] as const).map((end) => {
    let [miss, at, ang, missOut, outAt, angOut, angOutAt, win, winAt] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let k = 0; k * R5_STEP <= R5_REACH + 1e-12; k++) {
      const d = k * R5_STEP;
      const u = end === 'nose' ? F.sN + d / half : F.sT - d / half;
      const q = surfaceDerivatives(F.surface, u, 0, 1);
      const N = ringNormal(band, F, u, false);
      const m = Math.abs(q.Sv.z + (N[0]! * q.Sv.x + N[1]! * q.Sv.y) / N[2]!);
      const perp = Math.abs(q.Su.x * q.Sv.y - q.Su.y * q.Sv.x) / Math.hypot(q.Su.x, q.Su.y);
      const a = Math.atan(m / perp) * DEG;
      if (m > miss) [miss, at] = [m, d];
      ang = Math.max(ang, a);
      if (d >= CLEAN_BUDGET.cornerZone) {
        if (m > missOut) [missOut, outAt] = [m, d];
        if (a > angOut) [angOut, angOutAt] = [a, d];
      }
      if (d >= R5_WINDOW[0] && d <= R5_WINDOW[1] && m > win) [win, winAt] = [m, d];
    }
    return { end, miss, at, ang, missOut, outAt, angOut, angOutAt, win, winAt };
  });
}

/** The plan distance (cm of outline) from `d` cm to the nearest of `knots` (cm from the same corner). */
const toKnot = (d: number, knots: readonly number[]): number =>
  Math.min(...knots.map((k) => Math.abs(k - d)));

/** The fill's and the ring's normal curvatures across a seam sample (the fill's normal's sense for both), plus side by symmetry. */
function acrossCurvatures(
  band: NurbsSurface,
  F: Heights,
  seam: string,
  t: number,
): { fill: number; ring: number; x: number; y: number } {
  const across = (
    S: NurbsSurface,
    u: number,
    v: number,
    edgeU: boolean,
    side: { u?: 'left' | 'right'; v?: 'left' | 'right' },
    n: number[] | null,
  ): { k: number; n: number[]; x: number; y: number } => {
    const d = surfaceDerivatives(S, u, v, 2, side);
    const nn = n ?? fillNormal(F, u, v);
    // along the edge E, across X = D - (D.E / E.E) E in the tangent plane: (a, b) on (Su, Sv)
    const [E, D] = edgeU ? [d.Su, d.Sv] : [d.Sv, d.Su];
    const c = -(E.x * D.x + E.y * D.y + E.z * D.z) / (E.x * E.x + E.y * E.y + E.z * E.z);
    const [a, b] = edgeU ? [c, 1] : [1, c];
    const X = [a * d.Su.x + b * d.Sv.x, a * d.Su.y + b * d.Sv.y, a * d.Su.z + b * d.Sv.z];
    const II =
      nn[0]! * (a * a * d.Suu!.x + 2 * a * b * d.Suv!.x + b * b * d.Svv!.x) +
      nn[1]! * (a * a * d.Suu!.y + 2 * a * b * d.Suv!.y + b * b * d.Svv!.y) +
      nn[2]! * (a * a * d.Suu!.z + 2 * a * b * d.Suv!.z + b * b * d.Svv!.z);
    return { k: II / (X[0]! ** 2 + X[1]! ** 2 + X[2]! ** 2), n: nn, x: d.S.x, y: d.S.y };
  };
  const side = seam.startsWith('w=');
  const w = side ? 0 : Math.min(t, 1 - t);
  const u = side ? t : seam.includes('nose') ? F.sN : F.sT;
  const sv = F.vFoot === 1 ? 'right' : 'left';
  const fill = across(
    F.surface,
    u,
    w,
    side,
    side ? { v: 'right' } : { u: u === F.sN ? 'right' : 'left', v: 'right' },
    null,
  );
  const s = side ? u : u === F.sN ? F.sN - 2 * F.sN * w : F.sT + 2 * (1 - F.sT) * w;
  const ring = across(band, s, F.vFoot, true, { v: sv }, fill.n);
  return { fill: fill.k, ring: ring.k, x: fill.x, y: fill.y };
}

/** Item 2: a seam's largest curvature jumps (local maxima outside cornerZone), and the largest outright, with where they sit and whose curvature it is. */
function curvPeaks(band: NurbsSurface, F: Heights, s: Seam, half: number): string[] {
  const p = s.profile;
  const k = p.curvatureMismatch;
  const side = s.name.startsWith('w=');
  const describe = (i: number): string => {
    const e = s.end[i]!;
    const t = p.t[i]!;
    const c = acrossCurvatures(band, F, s.name, t);
    let where: string;
    if (side)
      where =
        s.dist[i]! <= s.ends[e]!.reach
          ? `in the G1-failing band (${e === 0 ? 'nose' : 'tail'})`
          : Math.min(t - F.sN, F.sT - t) * half < FILL_BLEND
            ? 'in the end blend, G1 met'
            : 'IN THE BODY';
    else where = `on the end seam, ${f(Math.abs(t - 0.5), 4)} in w from the stringer`;
    return `${e2(k[i]!)} /cm at t ${f(t, 5)} (x ${f(c.x, 2)}, y ${f(c.y, 2)}; ${f(s.dist[i]!, 2)} cm from the ${e === 0 ? 'nose' : 'tail'} corner; G1 ${e2(p.normalAngle[i]! * DEG)} deg; kappa across: fill ${e2(c.fill)}, ring ${e2(c.ring)}; ${where})`;
  };
  let top = -1;
  const idx: number[] = [];
  for (let i = 0; i < k.length; i++) {
    if (s.dist[i]! < CLEAN_BUDGET.cornerZone) continue;
    if (top < 0 || k[i]! > k[top]!) top = i;
    if ((i === 0 || k[i]! >= k[i - 1]!) && (i === k.length - 1 || k[i]! >= k[i + 1]!)) idx.push(i);
  }
  idx.sort((a, b) => k[b]! - k[a]!);
  const perEnd = [0, 1].map((e) => {
    let b = -1;
    for (let i = 0; i < k.length; i++)
      if (s.dist[i]! >= CLEAN_BUDGET.cornerZone && s.end[i] === e && (b < 0 || k[i]! > k[b]!))
        b = i;
    return b;
  });
  return [
    top < 0 ? 'largest outside cornerZone: none' : `largest outside cornerZone: ${describe(top)}`,
    ...perEnd.map((b, e) =>
      b < 0
        ? `largest at the ${e === 0 ? 'nose' : 'tail'} end: none`
        : `largest at the ${e === 0 ? 'nose' : 'tail'} end: ${describe(b)}`,
    ),
    ...idx.slice(0, R5_PEAKS).map((i) => `peak: ${describe(i)}`),
  ];
}

study('round 5: the Shortboard ends', () => {
  it.skipIf(PART !== 'r5a')(
    'items 1 and 2: the fill refined near the corners; the curvature jumps along the seams',
    () => {
      const out = 'r5a.txt';
      const { rr, half, band, base } = shortboardSetup();
      emit(
        out,
        `Shortboard, device ring; half outline ${f(half, 2)} cm; refinement reach ${R5_REACH} cm; window ${R5_WINDOW.join('-')} cm`,
      );
      const runs: [number, boolean][] = [
        ...R5_FACTORS.map((k): [number, boolean] => [k, false]),
        [1, true],
        [2, true],
        [4, true],
      ];
      for (const which of ['deck', 'bottom'] as const) {
        const prev = new Map<string, Miss>();
        let knots: Record<'nose' | 'tail', number[]> = { nose: [], tail: [] };
        for (const [factor, double] of runs) {
          const F = heightsOf(band, rr.pb.O, {
            ...base(which),
            refine: factor > 1 || double ? { factor, reach: R5_REACH, double } : 'off',
          });
          const U = F.surface.u;
          const L = U.knots.length;
          if (factor === 1 && !double) {
            const ks = [...new Set(U.knots)];
            knots = {
              nose: ks.map((t) => (t - F.sN) * half).filter((d) => d >= 0 && d <= R5_REACH + 1),
              tail: ks.map((t) => (F.sT - t) * half).filter((d) => d >= 0 && d <= R5_REACH + 1),
            };
            emit(
              out,
              `\n${which}: U's knots within ${R5_REACH + 1} cm, cm from the corner: nose ${knots.nose.map((d) => f(d, 3)).join(', ')}; tail ${knots.tail.map((d) => f(d, 3)).join(', ')}`,
            );
          }
          const hN = (U.knots[4]! - U.knots[3]!) * half;
          const hT = (U.knots[L - 4]! - U.knots[L - 5]!) * half;
          const seams = seamsOf(F);
          const sideSeam = seams[0]!;
          const tag = `x${factor}${double ? ' doubled' : ''}`;
          emit(
            out,
            `\n## ${which}, ${tag}: ${U.count} u controls; first span nose ${f(hN, 4)} cm, tail ${f(hT, 4)} cm; G0 per seam ${seams.map((x) => e2(x.gap)).join(' / ')}; ${chainsLine(F).trim()}`,
          );
          for (const r of missNear(band, F, half)) {
            const key = `${r.end}${double ? ' d' : ''}`;
            const q = prev.get(key);
            emit(
              out,
              `  ${r.end}: slope miss 0-${R5_REACH} cm ${e2(r.miss)} (at ${f(r.at, 2)} cm), atan(miss/perp) max ${e2(r.ang)} deg; ` +
                `${CLEAN_BUDGET.cornerZone}-${R5_REACH} cm: miss ${e2(r.missOut)} at ${f(r.outAt, 2)} cm (${f(toKnot(r.outAt, knots[r.end]), 3)} cm from an x1 knot), angle ${e2(r.angOut)} deg at ${f(r.angOutAt, 2)} cm; ` +
                `window ${R5_WINDOW.join('-')} cm: miss ${e2(r.win)} at ${f(r.winAt, 2)} cm (${f(toKnot(r.winAt, knots[r.end]), 3)} cm from an x1 knot)` +
                (q !== undefined
                  ? `; ratios to the previous: 0-${R5_REACH} ${f(q.miss / r.miss, 2)}, outside cornerZone ${f(q.missOut / r.missOut, 2)}, window ${f(q.win / r.win, 2)}`
                  : ''),
            );
            prev.set(key, r);
          }
          emit(
            out,
            `  side seam (w=0) G1 outside cornerZone: nose ${e2(sideSeam.ends[0]!.out)} deg, tail ${e2(sideSeam.ends[1]!.out)} deg; over g1Degrees out to ${f(sideSeam.ends[0]!.reach, 2)} / ${f(sideSeam.ends[1]!.reach, 2)} cm; end seams G1 outside cornerZone: nose ${e2(seams[2]!.out)}, tail ${e2(seams[3]!.out)} deg`,
          );
          for (const s of seams) {
            if (s.name.startsWith('w=1')) continue;
            emit(out, `  ${s.name}: G2 jump outside cornerZone ${e2(s.curvOut)} /cm`);
            if (!double && (factor === 1 || factor === R5_FACTORS[R5_FACTORS.length - 1]))
              for (const l of curvPeaks(band, F, s, half)) emit(out, `    ${l}`);
          }
        }
      }
    },
    3_600_000,
  );

  it.skipIf(PART !== 'r5c')(
    "item 3: the rays on today's mesh at 1/2 and 1/4 of its face size",
    () => {
      const out = 'r5c.txt';
      const { board, rr, sec, band, base } = shortboardSetup();
      const fills = (['deck', 'bottom'] as const).map((w) => heightsOf(band, rr.pb.O, base(w)));
      const [deck, bottom] = fills as [Heights, Heights];
      const K = kernelOf(board, false);
      const zDeck = heightOver(deck.surface, [deck.sN, deck.sT, 0, 0.5]);
      const zBottom = heightOver(bottom.surface, [bottom.sN, bottom.sT, 0, 0.5]);
      const zRingTop = heightOver(band, [0, 1, 1, 2], 2000, 40);
      const zRingBottom = heightOver(band, [0, 1, 2, 3], 2000, 40);
      const ours = (x: number, y: number): { t: number | null; where: string } => {
        const ay = Math.abs(y);
        const td = zDeck(x, ay);
        const tb = zBottom(x, ay);
        const top = td ?? zRingTop(x, ay);
        const bot = tb ?? zRingBottom(x, ay);
        return {
          t: top !== null && bot !== null ? top - bot : null,
          where: `${td !== null ? 'deck fill' : 'ring'} / ${tb !== null ? 'bottom fill' : 'ring'}`,
        };
      };
      const authored = (x: number, y: number): number =>
        sec.height('deck', x, Math.abs(y)) - sec.height('bottom', x, Math.abs(y));
      // today's mesh at 1/k: the grid, the strip rows and the loop's widest spacing together, the laws on the finer loop
      const grid1 = TRIM.viewGrid;
      const plus = railsAlong(board.rails.plus);
      const minus = board.rails.minus !== undefined ? railsAlong(board.rails.minus) : plus;
      const meshes = R5_MESH.map((k) => {
        if (k === 1) return K.mesh;
        const loop = buildLoop(loopDefOf(board.outline, board.corners), {
          spacingMax: TRIM.spacingMax / k,
        });
        return buildTrimMesh(loop, lawsFromKeys(loop, plus, minus), K.built.panels, grid1 / k, {
          deckRows: TRIM.deckRows * k,
          tuckRows: TRIM.tuckRows * k,
        });
      });
      const rays = meshes.map((m) => rayCaster(m.positions, m.indices));
      const d = rr.half.dense;
      let xTail = Infinity;
      for (const x of d.x) xTail = Math.min(xTail, x);
      meshes.forEach((m, q) => {
        const L = m.loop;
        const gaps: number[] = [];
        for (let i = 0; i < L.n; i++) {
          const j = (i + 1) % L.n;
          if (Math.min(L.x[i]!, L.x[j]!) <= xTail + 3)
            gaps.push(Math.hypot(L.x[j]! - L.x[i]!, L.y[j]! - L.y[i]!));
        }
        emit(
          out,
          `mesh at 1/${R5_MESH[q]}: grid ${f(grid1 / R5_MESH[q]!, 4)} cm, deck rows ${m.deckRows}, tuck rows ${m.tuckRows}, loop ${L.n} samples (spacing within 3 cm of the tail ${f(Math.min(...gaps), 4)}-${f(Math.max(...gaps), 4)} cm), ${m.indices.length / 3} triangles` +
            (q === 0 ? ' (the view mesh, kernelOf)' : ''),
        );
      });
      {
        // the k = 1 mesh rebuilt by the same direct call, to show the routine is today's
        const again = buildTrimMesh(K.built.loop, K.built.laws, K.built.panels, grid1, {
          deckRows: TRIM.deckRows,
          tuckRows: TRIM.tuckRows,
        });
        let diff = again.positions.length === K.mesh.positions.length ? 0 : Infinity;
        for (let i = 0; i < again.positions.length && diff < Infinity; i++)
          diff = Math.max(diff, Math.abs(again.positions[i]! - K.mesh.positions[i]!));
        emit(
          out,
          `the direct call at 1/1 against the view mesh: largest vertex difference ${e2(diff)} cm`,
        );
      }
      const widthAt = (x0: number): number => {
        let w = 0;
        for (let j = 1; j < d.x.length; j++) {
          const [xa, xb] = [d.x[j - 1]!, d.x[j]!];
          if ((xa - x0) * (xb - x0) <= 0 && xa !== xb) {
            const t = (x0 - xa) / (xb - xa);
            w = Math.max(w, d.y[j - 1]! + t * (d.y[j]! - d.y[j - 1]!));
          }
        }
        return w;
      };
      /** Orders of convergence toward a known limit: log2 of successive error ratios. */
      const orders = (e: number[]): string =>
        e
          .slice(1)
          .map((v, q) => f(Math.log2(Math.abs(e[q]!) / Math.abs(v)), 2))
          .join(', ');
      {
        let worst = 0;
        let at = '';
        let n = 0;
        const rayWorst = R5_MESH.map(() => 0);
        for (let j = 1; j < d.x.length - 1; j++) {
          if (d.x[j]! > xTail + 3) continue;
          const tx = d.x[j + 1]! - d.x[j - 1]!;
          const ty = d.y[j + 1]! - d.y[j - 1]!;
          const l = Math.hypot(tx, ty);
          const x = d.x[j]! - (0.1 * ty) / l;
          const y = d.y[j]! + (0.1 * tx) / l;
          const o = ours(x, y);
          if (o.t === null || o.where !== 'deck fill / bottom fill') continue;
          const a = authored(x, y);
          n++;
          if (Math.abs(o.t - a) > Math.abs(worst))
            [worst, at] = [o.t - a, `x ${f(x, 3)} y ${f(y, 3)}`];
          rays.forEach((r, q) => {
            const v = r(x, y);
            if (v !== null && Math.abs(o.t! - (v.top - v.bottom)) > Math.abs(rayWorst[q]!))
              rayWorst[q] = o.t! - (v.top - v.bottom);
          });
        }
        emit(
          out,
          `1 mm in from the outline along the tail (x <= ${f(xTail + 3, 2)}), points inside both fills (${n}): ours less authored at most ${e2(worst)} cm at ${at}; ours less the rays per mesh ${rayWorst.map(e2).join(', ')}`,
        );
      }
      for (const dx of [0.1, 0.5, 1, 2, 3]) {
        const x = xTail + dx;
        const w = widthAt(x);
        let worst = 0;
        let wy = 0;
        let worstA = R5_MESH.map(() => 0);
        let oursA = 0;
        let oursAy = 0;
        let unread = 0;
        for (let k = 0; k <= 60; k++) {
          const y = ((w - 0.1) * k) / 60;
          const o = ours(x, y);
          const t = rays.map((r) => r(x, y));
          if (o.t === null || t.some((v) => v === null)) {
            unread++;
            continue;
          }
          const today = t.map((v) => v!.top - v!.bottom);
          if (Math.abs(o.t - today[0]!) > Math.abs(worst)) [worst, wy] = [o.t - today[0]!, y];
          if (o.where === 'deck fill / bottom fill') {
            const a = authored(x, y);
            if (Math.abs(o.t - a) > Math.abs(oursA)) [oursA, oursAy] = [o.t - a, y];
            worstA = worstA.map((m, q) =>
              Math.abs(today[q]! - a) > Math.abs(m) ? today[q]! - a : m,
            );
          }
        }
        const o = ours(x, wy);
        const r = rays.map((ry) => {
          const v = ry(x, wy)!;
          return v.top - v.bottom;
        });
        const a = authored(x, wy);
        emit(
          out,
          `\ntail x ${dx} (x ${f(x, 3)}, half width ${f(w, 2)}; ${unread} of 61 unread): round 4's worst ray point y ${f(wy, 3)} (${o.where}): ours less today ${e2(worst)} cm`,
        );
        emit(
          out,
          `  thickness there: rays at 1/${R5_MESH.join(', 1/')} ${r.map((v) => f(v, 5)).join(', ')}; authored panels ${f(a, 5)}; ours ${o.t === null ? 'n/a' : f(o.t, 5)}`,
        );
        emit(
          out,
          `  rays less authored there: ${r.map((v) => e2(v - a)).join(', ')} (orders ${orders(r.map((v) => v - a))}); ours less authored ${o.t === null ? 'n/a' : e2(o.t - a)}`,
        );
        emit(
          out,
          `  over the station's points inside both fills, the largest |ray - authored| per mesh: ${worstA.map(e2).join(', ')} (orders ${orders(worstA)}); ours less authored at most ${e2(oursA)} cm (y ${f(oursAy, 3)})`,
        );
        // the vertex reading: each mesh's vertices within the station's band against our top or bottom
        const vtx = meshes.map((m) => {
          const P = m.positions;
          let e = 0;
          let n = 0;
          for (let i = 0; i < P.length; i += 3) {
            const [vx, vy, vz] = [P[i]!, P[i + 1]!, P[i + 2]!];
            if (Math.abs(vx - x) > R5_VERTEX_BAND || Math.abs(vy) > w - 0.1) continue;
            const ay = Math.abs(vy);
            const top = zDeck(vx, ay);
            const bot = zBottom(vx, ay);
            if (top === null || bot === null) continue;
            const v = Math.abs(vz - top) < Math.abs(vz - bot) ? vz - top : vz - bot;
            n++;
            if (Math.abs(v) > Math.abs(e)) e = v;
          }
          return `${e2(e)} (${n})`;
        });
        emit(
          out,
          `  vertices within ${R5_VERTEX_BAND} cm of the station, over both fills, against our top or bottom, per mesh (largest, count): ${vtx.join(', ')}`,
        );
      }
    },
    3_600_000,
  );

  it.skipIf(PART !== 'r5d')(
    "item 4: the bottom's body at x 35.5",
    () => {
      const out = 'r5d.txt';
      const { rr, sec, band, base } = shortboardSetup();
      const H: Height = (x, y) => sec.height('bottom', x, y);
      const F = heightsOf(band, rr.pb.O, base('bottom'));
      const zFill = heightOver(F.surface, [F.sN, F.sT, 0, 0.5]);
      const sigB = rr.pb.laws.sigB;
      const K = rr.pb.K;
      emit(
        out,
        `Shortboard bottom; K's domain ${K.domain.join('-')}, ${K.count} controls; sigB law's value tolerance (clean-native.test.ts) 4e-2`,
      );
      // the foot's s at a given x: the band's bottom foot (v = 3), on the side between the corners
      const footS = (x: number): number => {
        let [a, b] = [0.5, F.sT];
        const xa = surfacePoint(band, a, 3).x;
        for (let it = 0; it < 80; it++) {
          const m = (a + b) / 2;
          if ((surfacePoint(band, m, 3).x - x) * (xa - x) > 0) a = m;
          else b = m;
        }
        return (a + b) / 2;
      };
      const along = (px: number, py: number, nx: number, ny: number, h: number) => {
        const z = (t: number): number => H(px + t * nx, py + t * ny);
        return { slope: -(z(h) - z(-h)) / (2 * h), curv: (z(h) - 2 * z(0) + z(-h)) / (h * h) };
      };
      const rows: number[] = [];
      for (let x = R5_X[0]; x <= R5_X[1] + 1e-9; x += R5_X[2]) rows.push(x);
      rows.push(R5_STATION);
      rows.sort((a, b) => a - b);
      emit(
        out,
        `x: s; foot (x, y); authored sigB at the foot (-dz/dn, steps ${R5_FD.join(', ')}); the fitted law; law less authored; authored curvature across d2z/dn2 at the foot; at ${R5_IN} cm in: slope, curvature, fill less authored; ring foot angle to the panel (deg)`,
      );
      for (const x of rows) {
        const s = footS(x);
        const r = surfaceDerivatives(band, s, 3, 1, { v: 'left' });
        const l = Math.hypot(r.Su.x, r.Su.y);
        let [nx, ny] = [-r.Su.y / l, r.Su.x / l];
        if (ny > 0) [nx, ny] = [-nx, -ny];
        const [px, py] = [r.S.x, r.S.y];
        const [qx, qy] = [px + R5_IN * nx, py + R5_IN * ny];
        const foot = R5_FD.map((h) => along(px, py, nx, ny, h));
        const inn = R5_FD.map((h) => along(qx, qy, nx, ny, h));
        const law = curvePoint(sigB, s) as number;
        const e = 1e-3;
        const fx = (H(px + e, py) - H(px - e, py)) / (2 * e);
        const fy = (H(px, py + e) - H(px, py - e)) / (2 * e);
        const nr = [
          r.Su.y * r.Sv.z - r.Su.z * r.Sv.y,
          r.Su.z * r.Sv.x - r.Su.x * r.Sv.z,
          r.Su.x * r.Sv.y - r.Su.y * r.Sv.x,
        ];
        const zf = zFill(qx, qy);
        emit(
          out,
          `${f(x, 2)}: s ${f(s, 5)}; foot (${f(px, 3)}, ${f(py, 3)}); sigB ${foot.map((v) => e2(v.slope)).join('/')}; law ${e2(law)}; law less authored ${e2(law - foot[1]!.slope)}; curv ${foot.map((v) => e2(v.curv)).join('/')}; in: slope ${inn.map((v) => e2(v.slope)).join('/')}, curv ${inn.map((v) => e2(v.curv)).join('/')}, fill less authored ${zf === null ? 'n/a' : e2(zf - H(qx, qy))}; ring angle ${e2(lineAngle(nr, [-fx, -fy, 1]))}`,
        );
      }
      // where the authored bottom's curvature across jumps, along the inward normal from the foot; the fill's first w spans in plan
      for (let x = R5_BREAK[0]; x <= R5_BREAK[1] + 1e-9; x += 1) {
        const s = footS(x);
        const r = surfaceDerivatives(band, s, 3, 1, { v: 'left' });
        const l = Math.hypot(r.Su.x, r.Su.y);
        let [nx, ny] = [-r.Su.y / l, r.Su.x / l];
        if (ny > 0) [nx, ny] = [-nx, -ny];
        const h = R5_FD[1]!;
        const kAt = (t: number): number => along(r.S.x + t * nx, r.S.y + t * ny, nx, ny, h).curv;
        let best = 0;
        let at = 0;
        let prev = kAt(-R5_SCAN);
        for (let t = -R5_SCAN + R5_SCAN_STEP; t <= R5_IN + R5_SCAN + 1e-9; t += R5_SCAN_STEP) {
          const k = kAt(t);
          if (Math.abs(k - prev) > Math.abs(best)) [best, at] = [k - prev, t - R5_SCAN_STEP / 2];
          prev = k;
        }
        const kIn = kAt(at + 2 * R5_SCAN_STEP);
        const kOut = kAt(at - 2 * R5_SCAN_STEP);
        const W = F.surface.v;
        const rows = [W.knots[4]!, W.knots[5]!, W.knots[6]!].map((w) => {
          const p = surfacePoint(F.surface, s, w);
          return Math.hypot(p.x - r.S.x, p.y - r.S.y);
        });
        emit(
          out,
          `break at x ${x}: the largest jump of d2z/dn2 sits ${f(at, 3)} cm in from the foot (negative: outside it); d2z/dn2 ${e2(kOut)} on the foot's side, ${e2(kIn)} inward; the fill's first w knots at ${rows.map((v) => f(v, 3)).join(', ')} cm in`,
        );
      }
      // the authored bottom's curvature across, as a profile along the inward normal from the foot
      for (const x of [R5_STATION, 33.37, 35.5, 38]) {
        const s = footS(x);
        const r = surfaceDerivatives(band, s, 3, 1, { v: 'left' });
        const l = Math.hypot(r.Su.x, r.Su.y);
        let [nx, ny] = [-r.Su.y / l, r.Su.x / l];
        if (ny > 0) [nx, ny] = [-nx, -ny];
        const cells: string[] = [];
        for (let t = -R5_SCAN; t <= 1 + 1e-9; t += R5_PROFILE_STEP)
          cells.push(
            `${f(t, 2)}: ${e2(along(r.S.x + t * nx, r.S.y + t * ny, nx, ny, R5_FD[1]!).curv)}`,
          );
        emit(out, `d2z/dn2 at x ${x}, by cm in from the foot: ${cells.join(', ')}`);
      }
      // a kink at the station: one-sided slopes along x and across, each side of 30.48, at the foot and 0.434 cm in, against a control x
      for (const x0 of [R5_STATION, 33.37, 35.5]) {
        const s = footS(x0);
        const r = surfaceDerivatives(band, s, 3, 1, { v: 'left' });
        const l = Math.hypot(r.Su.x, r.Su.y);
        let [nx, ny] = [-r.Su.y / l, r.Su.x / l];
        if (ny > 0) [nx, ny] = [-nx, -ny];
        for (const [name, dIn] of [
          ['foot', 0],
          [`${R5_IN} cm in`, R5_IN],
        ] as const) {
          const y = r.S.y + dIn * ny;
          const cells = R5_FD.map((h) => {
            const zr = (H(x0 + h, y) - H(x0, y)) / h;
            const zl = (H(x0, y) - H(x0 - h, y)) / h;
            const k = 1e-3;
            const across = (xx: number): number => -(H(xx, y + k) - H(xx, y - k)) / (2 * k);
            const ar = (across(x0 + h) - across(x0)) / h;
            const al = (across(x0) - across(x0 - h)) / h;
            return `h ${h}: dz/dx right ${e2(zr)} left ${e2(zl)} jump ${e2(zr - zl)}; d(dz/dy)/dx right ${e2(ar)} left ${e2(al)} jump ${e2(ar - al)}`;
          });
          emit(out, `kink test at x ${x0}, ${name} (y ${f(y, 3)}): ${cells.join('; ')}`);
        }
      }
    },
    3_600_000,
  );

  it.skipIf(PART !== 'r5e')(
    "the owner's smooth stringer: its G1, and its price against the authored bottom",
    () => {
      const out = 'r5e.txt';
      const { board, rr, sec, half, band, base } = shortboardSetup();
      const loop = planLoopOf(board);
      emit(
        out,
        'Owner decision 2026-12-09: the stringer is smooth; the authored vee crease is not copied.',
      );
      for (const which of ['deck', 'bottom'] as const) {
        const F = heightsOf(band, rr.pb.O, base(which));
        const fails = readFill(out, `Shortboard ${which}, smooth stringer`, band, F, half, loop);
        emit(out, `  gate failures by readFill: ${fails.length === 0 ? 'none' : fails.join('; ')}`);
        const us = uGrid(F.sN, F.sT);
        let kink = 0;
        let at = 0;
        for (const u of us) {
          if (Math.min(u - F.sN, F.sT - u) * half < CLEAN_BUDGET.cornerZone) continue;
          const a = angleOf(
            normalOf(F.surface, u, 0.5, 'left'),
            normalOf(F.surface, u, 0.5, 'right'),
          );
          if (a > kink) [kink, at] = [a, u];
        }
        emit(
          out,
          `${which}, smooth stringer: kink outside the corner zones max ${e2(kink)} deg at ${fromCorner(F.sN, F.sT, at, half)}; whole stringer: ${stringerRead(F.surface, F.sN, F.sT, half, FILL_BLEND).line}`,
        );
        if (which !== 'bottom') continue;
        const H: Height = (x, y) => sec.height('bottom', x, y);
        const A = heightsOf(band, rr.pb.O, { ...base('bottom'), stringer: 'authored' });
        const zS = heightOver(F.surface, [F.sN, F.sT, 0, 0.5]);
        const zA = heightOver(A.surface, [A.sN, A.sT, 0, 0.5]);
        let band0 = 0;
        for (const x of R5_PRICE_X) {
          let worst = 0;
          let wy = 0;
          let wA = 0;
          let reach = 0;
          const cells: string[] = [];
          for (const y of R5_PRICE_Y) {
            const s = zS(x, y);
            const a = zA(x, y);
            if (s === null) {
              cells.push(`${y}: -`);
              continue;
            }
            const d = s - H(x, y);
            if (Math.abs(d) > Math.abs(worst)) [worst, wy] = [d, y];
            if (a !== null && Math.abs(a - H(x, y)) > Math.abs(wA)) wA = a - H(x, y);
            if (Math.abs(d) > CLEAN_BUDGET.curveFit) reach = Math.max(reach, y);
            cells.push(`${y}: ${f(10 * d, 4)}`);
          }
          band0 = Math.max(band0, reach);
          emit(
            out,
            `bottom at x ${x}: smooth less authored, mm, by y (cm from the stringer): ${cells.join(', ')}; largest ${f(10 * worst, 4)} mm at y ${wy}; over curveFit out to y ${reach} cm; the authored-crease fill's largest there ${f(10 * wA, 4)} mm`,
          );
        }
        // the body gate with and without the smoothed band
        const bodyOf = (G: Heights, skip: number): { v: number; at: string } => {
          let v = 0;
          let where = '';
          for (const u of uGrid(G.sN, G.sT, 1200)) {
            if (Math.min(u - G.sN, G.sT - u) * half < FILL_BLEND) continue;
            for (let j = 0; j <= 200; j++) {
              const p = surfacePoint(G.surface, u, (0.5 * j) / 200);
              if (Math.abs(p.y) < skip) continue;
              const d = p.z - H(p.x, p.y);
              if (Math.abs(d) > Math.abs(v)) [v, where] = [d, `x ${f(p.x, 2)} y ${f(p.y, 2)}`];
            }
          }
          return { v, at: where };
        };
        const w = bodyOf(F, 0);
        const wo = bodyOf(F, band0);
        const wa = bodyOf(A, 0);
        emit(
          out,
          `bottom body (end blends 0) against the authored height: smooth ${e2(w.v)} cm at ${w.at}; smooth without the band |y| < ${band0} cm ${e2(wo.v)} cm at ${wo.at}; authored crease ${e2(wa.v)} cm at ${wa.at}`,
        );
      }
    },
    3_600_000,
  );
});

// ---------------------------------------------------------------------------------------------
// Round 6: the refinement ladder (docs/design/clean-ends.md, section 11)
// ---------------------------------------------------------------------------------------------

/** The ladder's jump threshold for a peak's width (/cm), and the bins inside cornerZone (cm from the corner). */
const R6_WIDTH_JUMP = 10;
const R6_BINS = [0.05, 0.1, 0.25, 0.5, 1];
/** The decision rule: an end settles when its x8 peak is within this fraction of its x4 peak. */
const R6_SETTLE = 0.1;

/** The authored panel's curvature across the foot at s: d2z/dn2 along the fill's inward across direction (central, step `R5_FD[1]`). */
function authoredAcross(F: Heights, H: Height, s: number): number {
  const d = surfaceDerivatives(F.surface, s, 0, 1);
  const l = Math.hypot(d.Su.x, d.Su.y);
  const [tx, ty] = [d.Su.x / l, d.Su.y / l];
  let [nx, ny] = [-ty, tx];
  if (nx * d.Sv.x + ny * d.Sv.y < 0) [nx, ny] = [-nx, -ny];
  const h = R5_FD[1]!;
  const z = (t: number): number => H(d.S.x + t * nx, d.S.y + t * ny);
  return (z(h) - 2 * z(0) + z(-h)) / (h * h);
}

interface LadderEnd {
  readonly g1: number;
  readonly peak: number;
  readonly peakAt: number;
  readonly width: number;
  readonly fill: number;
  readonly ring: number;
  readonly authored: number;
  readonly inside: number;
  readonly insideAt: number;
  readonly bins: readonly number[];
}

/** One end (0 nose, 1 tail) of a seam: the ladder's readings (round 6, item 1). */
function ladderEnd(band: NurbsSurface, F: Heights, S: Seam, e: number, H: Height): LadderEnd {
  const p = S.profile;
  const k = p.curvatureMismatch;
  let top = -1;
  let inn = -1;
  const bins = R6_BINS.map(() => 0);
  for (let i = 0; i < k.length; i++) {
    if (S.end[i] !== e) continue;
    const d = S.dist[i]!;
    if (d >= CLEAN_BUDGET.cornerZone) {
      if (top < 0 || k[i]! > k[top]!) top = i;
    } else {
      if (inn < 0 || k[i]! > k[inn]!) inn = i;
      const b = R6_BINS.findIndex((x) => d < x);
      if (b > 0) bins[b - 1] = Math.max(bins[b - 1]!, k[i]!);
    }
  }
  // the width: the contiguous run of samples around the peak over the threshold, as distance from the corner
  let [lo, hi] = [top, top];
  const over = (i: number): boolean =>
    i >= 0 && i < k.length && S.end[i] === e && k[i]! > R6_WIDTH_JUMP;
  while (over(lo - 1)) lo--;
  while (over(hi + 1)) hi++;
  const width = top >= 0 && k[top]! > R6_WIDTH_JUMP ? Math.abs(S.dist[hi]! - S.dist[lo]!) : 0;
  const c = acrossCurvatures(band, F, S.name, p.t[top]!);
  return {
    g1: S.ends[e]!.out,
    peak: k[top]!,
    peakAt: S.dist[top]!,
    width,
    fill: c.fill,
    ring: c.ring,
    authored: authoredAcross(F, H, p.t[top]!),
    inside: inn < 0 ? NaN : k[inn]!,
    insideAt: inn < 0 ? NaN : S.dist[inn]!,
    bins,
  };
}

/**
 * An end seam's fill-side reading (round 6b): the fill's own normal curvature across the seam,
 * largest |kappa_fill| outside cornerZone (and the jump there), and by bin inside it.
 */
function endSeamOwn(
  band: NurbsSurface,
  F: Heights,
  S: Seam,
): { own: number; ownAt: number; jump: number; bins: number[] } {
  const p = S.profile;
  let [own, ownAt, jump] = [0, NaN, NaN];
  const bins = R6_BINS.slice(1).map(() => 0);
  for (let i = 0; i < p.t.length; i++) {
    const d = S.dist[i]!;
    if (d < R6_BINS[0]!) continue;
    const k = Math.abs(acrossCurvatures(band, F, S.name, p.t[i]!).fill);
    if (d >= CLEAN_BUDGET.cornerZone) {
      if (k > own) [own, ownAt, jump] = [k, d, p.curvatureMismatch[i]!];
    } else {
      const b = R6_BINS.findIndex((x) => d < x) - 1;
      bins[b] = Math.max(bins[b]!, k);
    }
  }
  return { own, ownAt, jump, bins };
}

study('round 6: the refinement ladder', () => {
  it.skipIf(PART !== 'r6ladder')(
    'x1, x2, x4, x8 within 3 cm of each corner: G1, the curvature jump and its width, per end',
    () => {
      const out = 'r6ladder.txt';
      const { rr, sec, half, band, base } = shortboardSetup();
      emit(
        out,
        `Shortboard, device ring, smooth stringer; refinement within ${R5_REACH} cm of each corner; the jump |kappa_fill - kappa_ring| across the side seam (w = 0; w = 1 is its mirror); width: the run around the peak over ${R6_WIDTH_JUMP} /cm; inside-zone bins (cm from the corner) ${R6_BINS.join(', ')}; the authored panel's d2z/dn2 at the peak's s (the board's definition; today's mesh is linear between its rows, too coarse for a curvature reading)`,
      );
      const verdict: string[] = [];
      for (const which of ['deck', 'bottom'] as const) {
        const H: Height = (x, y) => sec.height(which, x, y);
        const peaks: number[][] = [[], []];
        const endPeaks: number[][] = [[], []];
        const ownPrev = new Map<string, ReturnType<typeof endSeamOwn>>();
        for (const factor of R5_FACTORS) {
          const F = heightsOf(band, rr.pb.O, {
            ...base(which),
            refine: factor > 1 ? { factor, reach: R5_REACH } : 'off',
          });
          const seams = seamsOf(F);
          const red = redundancyOf(band, F);
          emit(
            out,
            `\n## ${which} x${factor}: ${F.surface.u.count} x ${F.surface.v.count} controls; corner redundancy: ${red}`,
          );
          for (const l of raysOf(band, F).filter((x) => x.includes('+ rays')))
            emit(out, `  limit normal:${l}`);
          for (const e of [0, 1]) {
            const r = ladderEnd(band, F, seams[0]!, e, H);
            peaks[e]!.push(r.peak);
            const name = e === 0 ? 'nose' : 'tail';
            emit(
              out,
              `  ${name}: G1 outside cornerZone ${e2(r.g1)} deg (${r.g1 <= CLEAN_BUDGET.g1Degrees ? 'met' : 'NOT met'}); jump peak outside ${e2(r.peak)} /cm at ${f(r.peakAt, 3)} cm (kappa across: fill ${e2(r.fill)}, ring ${e2(r.ring)}, authored panel ${e2(r.authored)}); width over ${R6_WIDTH_JUMP} /cm ${f(r.width, 3)} cm; inside cornerZone max ${e2(r.inside)} at ${f(r.insideAt, 4)} cm, by bin ${r.bins.map(e2).join(' / ')}`,
            );
            // the end seam that meets this end (the tail's u = sT; the nose's u = sN lies inside cornerZone)
            const es = seams[e === 0 ? 2 : 3]!;
            let m = 0;
            let at = 0;
            for (let i = 0; i < es.profile.t.length; i++)
              if (es.dist[i]! >= CLEAN_BUDGET.cornerZone && es.profile.curvatureMismatch[i]! > m)
                [m, at] = [es.profile.curvatureMismatch[i]!, es.dist[i]!];
            endPeaks[e]!.push(m);
            const own = endSeamOwn(band, F, es);
            const prevOwn = ownPrev.get(`${which} ${e}`);
            ownPrev.set(`${which} ${e}`, own);
            const ratio = (a: number, b: number): string => (a > 0 ? f(b / a, 2) : '-');
            emit(
              out,
              `    ${es.name}: jump outside cornerZone ${e2(m)} /cm at ${f(at, 3)} cm from a corner; the fill's own |kappa| across, outside cornerZone ${e2(own.own)} at ${f(own.ownAt, 3)} cm (the jump there ${e2(own.jump)})` +
                `, inside by bin ${R6_BINS.slice(0, -1)
                  .map((b, q) => `${b}-${R6_BINS[q + 1]}: ${e2(own.bins[q]!)}`)
                  .join(', ')}` +
                (prevOwn !== undefined
                  ? `; ratio to the previous factor: outside ${ratio(prevOwn.own, own.own)}, bins ${own.bins.map((v, q) => ratio(prevOwn.bins[q]!, v)).join(' / ')}`
                  : ''),
            );
          }
        }
        for (const e of [0, 1]) {
          const [p4, p8] = [peaks[e]![2]!, peaks[e]![3]!];
          const [q4, q8] = [endPeaks[e]![2]!, endPeaks[e]![3]!];
          const settles = Math.abs(p8 - p4) <= R6_SETTLE * p4;
          verdict.push(
            `${which} ${e === 0 ? 'nose' : 'tail'}: side-seam peak x4 ${e2(p4)}, x8 ${e2(p8)} (${f((100 * (p8 - p4)) / p4, 1)}%): ${settles ? 'SETTLES' : 'GROWS'}; end seam x4 ${e2(q4)}, x8 ${e2(q8)} (${q4 > 0 ? f((100 * (q8 - q4)) / q4, 1) : 'n/a'}%)`,
          );
        }
      }
      emit(
        out,
        `\n## the rule (settles: x8 within ${100 * R6_SETTLE}% of x4)\n${verdict.join('\n')}`,
      );
      void half;
    },
    3_600_000,
  );
});

// ---------------------------------------------------------------------------------------------
// Round 6: the gate table on the defaults, and the 3D page's data, from one run
// ---------------------------------------------------------------------------------------------

/** The fills' grid for the 3D page: along u (nose to tail) and across w (odd: the stringer is a sampled row). */
const VIZ_NU = 400;
const VIZ_NW = 41;
/** The finest of item 3's meshes (round 5), read beside the thickness gate. */
const VIZ_MESH = 8;
/** A grid cell whose two triangles together have less area than this (cm^2) counts as zero area. */
const VIZ_ZERO_AREA = 1e-10;
/** The boards in the page's file: the Shortboard with its fills, the others rings only (fills are stage 2). */
const VIZ_BOARDS = ['shortboard', 'fish-shortboard', 'swallow-shortboard'];

interface GateRow {
  readonly name: string;
  readonly value: string;
  readonly budget: string;
  /** null: reported, not gated. */
  readonly met: boolean | null;
}

study('round 6: the gate table and the 3D page', () => {
  it.skipIf(PART !== 'vizfills')(
    "the Shortboard's gates on the defaults, and the rings and fills for the 3D page",
    () => {
      const rows: GateRow[] = [];
      const row = (name: string, value: string, budget: string, met: boolean | null): void => {
        rows.push({ name, value, budget, met });
      };
      const { board, rr, to, sec, half, band, base } = shortboardSetup();
      const loop = planLoopOf(board);
      const fills = (['deck', 'bottom'] as const).map((w) => heightsOf(band, rr.pb.O, base(w)));
      const [deck, bottom] = fills as [Heights, Heights];
      const seams = fills.map(seamsOf);
      const both = (fn: (F: Heights, k: number) => number): number[] => fills.map(fn);
      const g1 = CLEAN_BUDGET.g1Degrees;

      // folds, containment, G0, closure
      const folds = both((F) => foldsOf(F, half).outside);
      row(
        'folds (flips + plan-wrong), corner zones included, deck / bottom',
        folds.join(' / '),
        '0',
        folds.every((x) => x === 0),
      );
      const contain = both((F) => containFace(F.which, F.surface, loop, 400, 120).outside);
      row(
        'containment, samples outside, deck / bottom',
        contain.join(' / '),
        '0',
        contain.every((x) => x === 0),
      );
      const g0 = seams.map((ss) => Math.max(...ss.map((x) => x.gap)));
      row(
        'G0 along the foot, all four seams (cm), deck / bottom',
        g0.map(e2).join(' / '),
        '1e-9',
        g0.every((x) => x <= 1e-9),
      );
      {
        let least = Infinity;
        for (const u of uGrid(deck.sN, deck.sT, 400))
          for (let j = 1; j < 20; j++) {
            const w = (0.5 * j) / 20;
            least = Math.min(
              least,
              surfacePoint(deck.surface, u, w).z - surfacePoint(bottom.surface, u, w).z,
            );
          }
        const shared = deck.sN === bottom.sN && deck.sT === bottom.sT;
        row(
          'solid closure: the fills share the ring corners, every seam G0 as above, deck over bottom (least deck - bottom inside, cm)',
          `${shared ? 'corners shared' : 'CORNERS DIFFER'}; ${e2(least)}`,
          'shared, > 0',
          shared && least > 0 && g0.every((x) => x <= 1e-9),
        );
      }
      // side-seam G1 at the four ends
      for (const [k, F] of fills.entries())
        for (const [e, end] of [
          [0, 'nose'],
          [1, 'tail'],
        ] as const) {
          const a = seams[k]![0]!.ends[e]!.out;
          row(`side-seam G1 outside cornerZone, ${F.which} ${end} (deg)`, e2(a), `${g1}`, a <= g1);
        }
      // the stringer
      const kinks = both((F) => {
        let m = 0;
        for (const u of uGrid(F.sN, F.sT)) {
          if (Math.min(u - F.sN, F.sT - u) * half < CLEAN_BUDGET.cornerZone) continue;
          m = Math.max(
            m,
            angleOf(normalOf(F.surface, u, 0.5, 'left'), normalOf(F.surface, u, 0.5, 'right')),
          );
        }
        return m;
      });
      row(
        'stringer G1, kink outside the corner zones (deg), deck / bottom',
        kinks.map(e2).join(' / '),
        `${g1}`,
        kinks.every((x) => x <= g1),
      );
      // against the authored panels: the body and E6
      const A = fills.map((F) => againstAuthored(F, (x, y) => sec.height(F.which, x, y), to, half));
      for (const [k, F] of fills.entries()) {
        const b = A[k]!.body;
        row(
          `body against the authored panel, ${F.which} (cm)`,
          e2(b),
          `${CLEAN_BUDGET.curveFit}`,
          Math.abs(b) <= CLEAN_BUDGET.curveFit,
        );
      }
      for (const [k, F] of fills.entries()) {
        const st = A[k]!.stations;
        for (const zone of ['tail', 'nose'] as const) {
          const zs = st.filter((x) => x.name.startsWith(zone));
          const worst = zs.reduce((m, x) => (Math.abs(x.max) > Math.abs(m.max) ? x : m), zs[0]!);
          row(
            `E6 ${zone} stations, ${F.which}, largest abs(fill - authored) within 3 cm of the edge, corner zones included (cm)`,
            `${e2(worst.max)} (${worst.name})`,
            `${CLEAN_BUDGET.endThickness}`,
            Math.abs(worst.max) <= CLEAN_BUDGET.endThickness,
          );
        }
        const tip = st.find((x) => x.name === 'nose tip - 0.5')!;
        row(
          `the nose end, E6 nose tip - 0.5, ${F.which} (cm)`,
          e2(tip.max),
          `${CLEAN_BUDGET.endThickness}`,
          Math.abs(tip.max) <= CLEAN_BUDGET.endThickness,
        );
      }

      // thickness against the authored panels, the finest mesh's rays beside
      const K = kernelOf(board, false);
      const plus = railsAlong(board.rails.plus);
      const minus = board.rails.minus !== undefined ? railsAlong(board.rails.minus) : plus;
      const fine = (() => {
        const l = buildLoop(loopDefOf(board.outline, board.corners), {
          spacingMax: TRIM.spacingMax / VIZ_MESH,
        });
        return buildTrimMesh(
          l,
          lawsFromKeys(l, plus, minus),
          K.built.panels,
          TRIM.viewGrid / VIZ_MESH,
          {
            deckRows: TRIM.deckRows * VIZ_MESH,
            tuckRows: TRIM.tuckRows * VIZ_MESH,
          },
        );
      })();
      const ray = rayCaster(fine.positions, fine.indices);
      const zDeck = heightOver(deck.surface, [deck.sN, deck.sT, 0, 0.5]);
      const zBottom = heightOver(bottom.surface, [bottom.sN, bottom.sT, 0, 0.5]);
      const zRingTop = heightOver(band, [0, 1, 1, 2], 2000, 40);
      const zRingBottom = heightOver(band, [0, 1, 2, 3], 2000, 40);
      const authored = (x: number, y: number): number =>
        sec.height('deck', x, Math.abs(y)) - sec.height('bottom', x, Math.abs(y));
      const ours = (x: number, y: number): { t: number | null; fills: boolean } => {
        const ay = Math.abs(y);
        const td = zDeck(x, ay);
        const tb = zBottom(x, ay);
        const top = td ?? zRingTop(x, ay);
        const bot = tb ?? zRingBottom(x, ay);
        return {
          t: top !== null && bot !== null ? top - bot : null,
          fills: td !== null && tb !== null,
        };
      };
      const d = rr.half.dense;
      let xTail = Infinity;
      for (const x of d.x) xTail = Math.min(xTail, x);
      const widthAt = (x0: number): number => {
        let w = 0;
        for (let j = 1; j < d.x.length; j++) {
          const [xa, xb] = [d.x[j - 1]!, d.x[j]!];
          if ((xa - x0) * (xb - x0) <= 0 && xa !== xb)
            w = Math.max(w, d.y[j - 1]! + ((x0 - xa) / (xb - xa)) * (d.y[j]! - d.y[j - 1]!));
        }
        return w;
      };
      const budgetT = CLEAN_BUDGET.endThickness;
      const readAt = (
        pts: [number, number][],
        ringOnly: boolean,
      ): { a: number; r: number; n: number } => {
        let [a, r, n] = [0, 0, 0];
        for (const [x, y] of pts) {
          const o = ours(x, y);
          if (o.t === null || o.fills === ringOnly) continue;
          n++;
          const dv = o.t - authored(x, y);
          if (Math.abs(dv) > Math.abs(a)) a = dv;
          const t = ray(x, y);
          if (t !== null && Math.abs(o.t - (t.top - t.bottom)) > Math.abs(r))
            r = o.t - (t.top - t.bottom);
        }
        return { a, r, n };
      };
      for (const dx of [0.1, 0.5, 1, 2, 3]) {
        const x = xTail + dx;
        const w = widthAt(x);
        const pts = Array.from({ length: 61 }, (_, k): [number, number] => [
          x,
          ((w - 0.1) * k) / 60,
        ]);
        const t = readAt(pts, false);
        row(
          `thickness less the authored panels, tail x ${dx}, inside both fills (cm; the 1/${VIZ_MESH} mesh's rays beside)`,
          t.n === 0
            ? 'no point inside both fills'
            : `${e2(t.a)} (${t.n} points; ours less the rays ${e2(t.r)})`,
          `${budgetT}`,
          t.n === 0 ? null : Math.abs(t.a) <= budgetT,
        );
        if (dx === 0.1) {
          const rg = readAt(pts, true);
          row(
            `thickness less the authored panels, tail x 0.1, ring only (cm; rays beside)`,
            `${e2(rg.a)} (${rg.n} points; ours less the rays ${e2(rg.r)})`,
            `${budgetT}`,
            rg.n === 0 ? null : Math.abs(rg.a) <= budgetT,
          );
        }
      }
      {
        const pts: [number, number][] = [];
        for (let j = 1; j < d.x.length - 1; j++) {
          if (d.x[j]! > xTail + 3) continue;
          const tx = d.x[j + 1]! - d.x[j - 1]!;
          const ty = d.y[j + 1]! - d.y[j - 1]!;
          const l = Math.hypot(tx, ty);
          pts.push([d.x[j]! - (0.1 * ty) / l, d.y[j]! + (0.1 * tx) / l]);
        }
        const t = readAt(pts, false);
        row(
          'thickness less the authored panels, 1 mm in along the tail, inside both fills (cm; rays beside)',
          `${e2(t.a)} (${t.n} points; ours less the rays ${e2(t.r)})`,
          `${budgetT}`,
          Math.abs(t.a) <= budgetT,
        );
        const rg = readAt(pts, true);
        row(
          'thickness less the authored panels, 1 mm in along the tail, ring only (cm; rays beside)',
          `${e2(rg.a)} (${rg.n} points; ours less the rays ${e2(rg.r)})`,
          `${budgetT}`,
          rg.n === 0 ? null : Math.abs(rg.a) <= budgetT,
        );
      }
      // the curvature jumps across the seams
      const cs = (F: Heights): [number, number][] => cornersOf(F);
      for (const [k, F] of fills.entries())
        for (const S of seams[k]!) {
          if (S.name.startsWith('w=1')) continue;
          let top = -1;
          const kk = S.profile.curvatureMismatch;
          for (let i = 0; i < kk.length; i++)
            if (S.dist[i]! >= CLEAN_BUDGET.cornerZone && (top < 0 || kk[i]! > kk[top]!)) top = i;
          if (top < 0) {
            row(
              `curvature jump outside cornerZone, ${F.which} ${S.name} (/cm)`,
              'wholly inside cornerZone',
              'reported',
              null,
            );
            continue;
          }
          const t = S.profile.t[top]!;
          const [u, w] = S.name.startsWith('w=')
            ? [t, 0]
            : [S.name.includes('nose') ? F.sN : F.sT, t];
          const q = surfacePoint(F.surface, u, w);
          const [nc, tc] = [0, 1].map((e) =>
            Math.min(
              ...cs(F)
                .filter((_, j) => j % 2 === e)
                .map(([x, y]) => Math.hypot(q.x - x, q.y - y)),
            ),
          );
          row(
            `curvature jump outside cornerZone, ${F.which} ${S.name} (/cm)`,
            `${e2(kk[top]!)} at x ${f(q.x, 2)} y ${f(q.y, 2)}; ${f(nc!, 2)} cm from the nose corner, ${f(tc!, 2)} cm from the tail corner`,
            'reported',
            null,
          );
        }
      for (const F of fills)
        row(
          `the fill's build, ${F.which}: time (ms), controls`,
          `${f(F.ms, 0)} ms; ${F.surface.u.count} x ${F.surface.v.count}`,
          'reported',
          null,
        );

      emit(
        'gates.md',
        [
          `| Gate | Value | Budget | Met |`,
          `| --- | --- | --- | --- |`,
          ...rows.map(
            (r) =>
              `| ${r.name} | ${r.value} | ${r.budget} | ${r.met === null ? 'reported' : r.met ? 'met' : '**not met**'} |`,
          ),
        ].join('\n'),
      );

      // the page's file: the rings (device ring, the one the fills meet), the fills, the gates
      const ring = ringVizRecords(
        VIZ_BOARDS,
        { ...RING_LINES, contours: 'lines', ...DEVICE },
        { shortboard: rr },
      );
      const fillRecords = fills.map((F) => ({
        k: 'face',
        board: 'shortboard',
        name: `${F.which} fill`,
        group: 'fill',
        nu: VIZ_NU,
        nv: VIZ_NW,
        note: 'u from the nose corner (u = sN) to the tail corner (u = sT); w foot (+) to foot (-), the stringer at row 20',
        ...pack(F.surface, VIZ_NU, VIZ_NW),
      }));
      const gates = VIZ_BOARDS.map((b) =>
        b === 'shortboard'
          ? { k: 'gate', board: b, rows }
          : { k: 'gate', board: b, rows: [], note: 'ring only, fills are stage 2' },
      );
      const meta = { k: 'meta', layout: 'ring', boards: VIZ_BOARDS, cutsByBoard: ring.cuts };
      const all = [meta, ...ring.records, ...fillRecords, ...gates];
      const text = '[\n' + all.map((x) => JSON.stringify(x)).join(',\n') + '\n]\n';
      if (OUT !== undefined) {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(join(OUT, 'viz-fills.json'), text);
      }
      // the file loads: every board has faces, every grid decodes to nu * nv * 3 Int16
      const back = JSON.parse(text) as {
        k: string;
        board?: string;
        nu?: number;
        nv?: number;
        pos?: string;
      }[];
      for (const b of VIZ_BOARDS)
        expect(back.some((r) => r.k === 'face' && r.board === b)).toBe(true);
      for (const r of back.filter((x) => x.k === 'face'))
        expect(Buffer.from(r.pos!, 'base64').length).toBe(2 * 3 * r.nu! * r.nv!);
      emit(
        'vizfills.txt',
        `viz-fills.json: ${back.length} records (${back.filter((x) => x.k === 'face').length} faces); every board has faces and every grid decodes to nu * nv * 3 Int16`,
      );

      // the four 180-degree corners on the page's grid
      for (const F of fills) {
        const P = (i: number, j: number): number[] => {
          const [u0, u1] = F.surface.u.domain;
          const q = surfacePoint(
            F.surface,
            u0 + ((u1 - u0) * i) / (VIZ_NU - 1),
            (1 * j) / (VIZ_NW - 1),
          );
          return [q.x, q.y, q.z];
        };
        const tri = (a: number[], b: number[], c: number[]): number[] => {
          const e = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
          const g = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
          return [
            e[1]! * g[2]! - e[2]! * g[1]!,
            e[2]! * g[0]! - e[0]! * g[2]!,
            e[0]! * g[1]! - e[1]! * g[0]!,
          ];
        };
        const len = (v: number[]): number => Math.hypot(v[0]!, v[1]!, v[2]!);
        for (const [name, ci, cj] of [
          ['nose +', 0, 0],
          ['nose -', 0, VIZ_NW - 1],
          ['tail +', VIZ_NU - 1, 0],
          ['tail -', VIZ_NU - 1, VIZ_NW - 1],
        ] as const) {
          const c = P(ci, cj);
          // the cells within cornerZone of the corner point, and how many have zero area
          let cells = 0;
          let zero = 0;
          for (let i = 0; i < VIZ_NU - 1; i++)
            for (let j = 0; j < VIZ_NW - 1; j++) {
              const [a, b, e, g] = [P(i, j), P(i + 1, j), P(i, j + 1), P(i + 1, j + 1)];
              if (Math.hypot(a[0]! - c[0]!, a[1]! - c[1]!) > CLEAN_BUDGET.cornerZone) continue;
              cells++;
              if ((len(tri(a, b, g)) + len(tri(a, g, e))) / 2 < VIZ_ZERO_AREA) zero++;
            }
          // the corner vertex: the mean of its adjacent grid triangles' unit normals (zero-area ones skipped)
          const di = ci === 0 ? 1 : -1;
          const dj = cj === 0 ? 1 : -1;
          const [a, b, e, g] = [P(ci, cj), P(ci + di, cj), P(ci, cj + dj), P(ci + di, cj + dj)];
          const ns = [tri(a, b, g), tri(a, g, e), tri(a, b, e)].filter(
            (n) => len(n) > VIZ_ZERO_AREA,
          );
          const m = [0, 0, 0];
          for (const n of ns) {
            const l = len(n);
            const sgn = n[2]! * (F.which === 'deck' ? 1 : -1) >= 0 ? 1 : -1;
            for (let q = 0; q < 3; q++) m[q] = m[q]! + (sgn * n[q]!) / l;
          }
          const s = ci === 0 ? F.sN : F.sT;
          const N = ringNormal(band, F, s, cj !== 0);
          emit(
            'vizfills.txt',
            `${F.which} ${name}: ${zero} of ${cells} grid cells within ${CLEAN_BUDGET.cornerZone} cm have zero area (< ${VIZ_ZERO_AREA} cm^2); the corner vertex's mean of ${ns.length} adjacent grid-triangle normals is ${e2(lineAngle(m, N))} deg from the ring's normal there`,
          );
        }
      }
      emit(
        'vizfills.txt',
        `gate rows: ${rows.length}; not met: ${
          rows
            .filter((r) => r.met === false)
            .map((r) => r.name)
            .join('; ') || 'none'
        }`,
      );
    },
    3_600_000,
  );
});
