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
 * - `m3a`: the heights-only fill (clean-heights.ts) on the pebble, device ring, 64 and 128 spans:
 *   folds, containment, the seams (G0, G1, G2), the collocations' condition and the corners'
 *   redundancy, the corners approached along each edge and along rays, the stringer, volume and
 *   area against the closed forms, the distance to the pebble. Gated as section 8.6.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  boundaryContinuity,
  curveLength,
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
  for (let i = 0; i < p.t.length; i++) {
    const t = p.t[i]!;
    const [u, w] =
      ea === 'v0' ? [t, 0] : ea === 'v1' ? [t, 1] : ea === 'u0' ? [F.sN, t] : [F.sT, t];
    const q = surfacePoint(S, u, w);
    const dc = cs.map(([x, y]) => Math.hypot(q.x - x, q.y - y));
    const k = dc.indexOf(Math.min(...dc));
    const d = dc[k]!;
    const end = ends[k % 2]!;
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
): { lines: string[]; body: number } {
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
  return { lines, body };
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
