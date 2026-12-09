// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The fills of docs/design/clean-ends.md (sections 3.2 and 3.3; stage 1b): the pebble oracle and
 * the Shortboard's bottom fill at the tail. A study, run on demand:
 *
 *   COMPILE_STUDY=1 PATCH_PART=<part> COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-fills.measure.test.ts
 *
 * Parts:
 * - `pebble`: the stadium pebble (K_in 20 x 8, h 0.8) through the ring and both fills: volume
 *   and area against the closed forms under refinement of K (`PEBBLE_SPANS`) and of the lines
 *   (`PEBBLE_LINES`, at `PEBBLE_FINE` spans), the pointwise distance to the pebble, the rail's
 *   curvature across, the fill/ring seams, the fold scans.
 * - `premises`: stage 1b's premises (section 7.6): E1 the plan map's Jacobian alone, E2 the pebble
 *   with first-derivative ties only, E3 the folds as the construction's steps are added, E4 row 1
 *   from the ring's tangent plane.
 * - `round3`: E5 the ring's foot against the authored panel (and the feet tied G1, `footTie`),
 *   E6 what the fill's tie order costs against the authored heights near the feet (section 7.7).
 * - `tailfold`: the Shortboard's bottom fill (and deck fill) with one constant lam (the median
 *   natural ratio, and the min and max for sensitivity) and with each column's own (the fallback,
 *   not adopted): fold scans, densest toward the tail, and the seam readings.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  boundaryContinuity,
  createScratch,
  enclosedVolume,
  principalCurvatures,
  surfaceArea,
  surfaceDerivatives,
  surfaceEvalGridInto,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { RING_LINES, runRing } from './test-support/clean-ends';
import type { ApexTie } from './test-support/clean-ends';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { containFace, planLoopOf, polygonLoop } from './test-support/clean-contain';
import { FILL_BLEND, fillCorners, fillOf } from './test-support/clean-fills';
import type { Fill, FillStudy } from './test-support/clean-fills';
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
import type { Pebble, PebbleRun } from './test-support/clean-pebble';
import { foldGrid, foldScan } from './test-support/clean-tips';
import type { FoldRange } from './test-support/clean-tips';
import { curveLength } from '@openshaper/geom';
import { studyBoard } from './test-support/boards';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const PART = process.env.PATCH_PART ?? 'pebble';
const OUT = process.env.COMPILE_OUT;
const env = (n: string, d: string): string => process.env[n] ?? d;

function emit(file: string, text: string): void {
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    appendFileSync(join(OUT, file), text + '\n');
  } else console.log(text);
}

const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));
const f = (x: number, d = 3): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));
const DEG = 180 / Math.PI;

// ---------------------------------------------------------------------------------------------
// Readings
// ---------------------------------------------------------------------------------------------

interface SeamReading {
  readonly name: string;
  readonly gap: number;
  /** Degrees: the largest angle, and the largest outside the corner zone. */
  readonly angle: number;
  readonly angleOut: number;
  readonly curv: number;
  /** Where the largest curvature jump sits: its plan point and its distance to the nearest corner (cm). */
  readonly curvAt: string;
  /** The largest curvature jump outside the corner zone (1/cm). */
  readonly curvOut: number;
  /** The largest angle (degrees) and curvature jump (1/cm) beyond the reach of the corner blocks (the first three u columns at each end), on the long sides only. */
  readonly angleBody: number;
  readonly curvBody: number;
  /** Samples where the angle and curvatures are undefined (a 180-degree corner's point): their readings are not data. */
  readonly degenerate: number;
  /** The largest curvature beside the seam (1/cm), to read the jump against. */
  readonly kappa: number;
}

/** Continuity along a fill edge against a ring piece's foot edge; `corners` are plan points whose zone is excluded from `angleOut`. */
function seam(
  name: string,
  a: NurbsSurface,
  ea: SurfaceEdge,
  b: NurbsSurface,
  eb: SurfaceEdge,
  corners: readonly (readonly [number, number])[],
): SeamReading {
  const one = (same: boolean): ReturnType<typeof boundaryContinuity> =>
    boundaryContinuity(
      { surface: a, edge: ea, sameSense: true },
      { surface: b, edge: eb, sameSense: same },
    );
  let p = one(true);
  if (p.rms.normalAngle > Math.PI / 2) {
    const q = one(false);
    if (q.rms.normalAngle < p.rms.normalAngle) p = q;
  }
  let angleOut = 0;
  let curvOut = 0;
  let angleBody = 0;
  let curvBody = 0;
  const uk = a.u.knots;
  const [b0, b1] = [uk[6]!, uk[uk.length - 7]!];
  let kappa = 0;
  for (let i = 0; i < p.t.length; i++) {
    const t = p.t[i]!;
    const [u, v] =
      ea === 'v0' || ea === 'v1'
        ? [t, ea === 'v0' ? a.v.domain[0] : a.v.domain[1]]
        : [ea === 'u0' ? a.u.domain[0] : a.u.domain[1], t];
    const q = surfacePoint(a, u, v);
    const near = corners.some(([x, y]) => Math.hypot(q.x - x, q.y - y) < CLEAN_BUDGET.cornerZone);
    if ((ea === 'v0' || ea === 'v1') && t > b0 && t < b1) {
      angleBody = Math.max(angleBody, p.normalAngle[i]!);
      curvBody = Math.max(curvBody, p.curvatureMismatch[i]!);
    }
    if (!near) {
      angleOut = Math.max(angleOut, p.normalAngle[i]!);
      curvOut = Math.max(curvOut, p.curvatureMismatch[i]!);
      kappa = Math.max(kappa, p.curvature[i]!);
    }
  }
  return {
    name,
    gap: p.max.gap,
    angle: p.max.normalAngle * DEG,
    angleOut: angleOut * DEG,
    curv: p.max.curvatureMismatch,
    curvAt: (() => {
      const t = p.argmax.curvatureMismatch;
      const [u, v] =
        ea === 'v0' || ea === 'v1'
          ? [t, ea === 'v0' ? a.v.domain[0] : a.v.domain[1]]
          : [ea === 'u0' ? a.u.domain[0] : a.u.domain[1], t];
      const q = surfacePoint(a, u, v);
      const d = Math.min(Infinity, ...corners.map(([x, y]) => Math.hypot(q.x - x, q.y - y)));
      return `x ${f(q.x, 3)} y ${f(q.y, 3)}, ${e2(d)} cm from a corner`;
    })(),
    curvOut,
    angleBody: angleBody * DEG,
    curvBody,
    degenerate: p.degenerate,
    kappa,
  };
}

/** The four seams of a fill with the ring. */
function fillSeams(F: Fill): SeamReading[] {
  const e: SurfaceEdge = F.which === 'deck' ? 'v0' : 'v1';
  const S = F.surface;
  const c = [
    surfacePoint(S, F.sN, 0),
    surfacePoint(S, F.sT, 0),
    surfacePoint(S, F.sN, 1),
    surfacePoint(S, F.sT, 1),
  ].map((p) => [p.x, p.y] as const);
  return [
    seam(`${F.which} w=0 / ring +`, S, 'v0', F.mid, e, c),
    seam(`${F.which} w=1 / ring -`, S, 'v1', mirrored(F.mid), e, c),
    seam(`${F.which} u=sN / nose`, S, 'u0', F.nose, e, c),
    seam(`${F.which} u=sT / tail`, S, 'u1', F.tail, e, c),
  ];
}

/** The sign of a fill's plan Jacobian in its body (at its parameter centre). */
function planSignOf(S: NurbsSurface): -1 | 1 {
  const u = 0.5 * (S.u.domain[0] + S.u.domain[1]);
  const d = surfaceDerivatives(S, u, 0.25, 1);
  return d.Su.x * d.Sv.y - d.Su.y * d.Sv.x > 0 ? 1 : -1;
}

/** The fold scan of a fill: the whole of w, then each of the first two w spans at each foot. */
function fillFolds(F: Fill, us: Float64Array): ReturnType<typeof foldScan> {
  const S = F.surface;
  const k = S.v.knots;
  const L = k.length;
  const sign = planSignOf(S);
  const r = (name: string, v0: number, v1: number): FoldRange => ({ name, v0, v1, planSign: sign });
  return foldScan(
    S,
    [
      r('w all', 0, 1),
      r('w span 1 (+)', k[3]!, k[4]!),
      r('w span 2 (+)', k[4]!, k[5]!),
      r('w span 1 (-)', k[L - 5]!, k[L - 4]!),
      r('w span 2 (-)', k[L - 6]!, k[L - 5]!),
    ],
    us,
  );
}

/** foldGrid's s grid mapped onto a fill's u domain, with a denser geometric run toward the tail end when `tail` is set. */
function fillGrid(F: Fill, tail = false): Float64Array {
  const [a, b] = [F.sN, F.sT];
  const g = Array.from(foldGrid(), (t) => a + t * (b - a));
  if (tail) for (let q = 0; q <= 600; q++) g.push(b - (b - a) * 10 ** (-8 + (7 * q) / 600));
  return Float64Array.from([...new Set(g)].sort((x, y) => x - y));
}

/** A fold reading; runs in cm of outline from the nearer fill corner (N: the nose corner, T: the tail corner). */
const foldLine = (F: Fill, r: ReturnType<typeof foldScan>[number], half: number): string => {
  const at = (s: number): string =>
    s - F.sN < F.sT - s ? `N+${f((s - F.sN) * half, 3)}` : `T-${f((F.sT - s) * half, 3)}`;
  return (
    `  ${r.name}: flips ${r.flips}, plan-wrong ${r.planWrong}, skipped ${r.skipped}, samples ${r.samples}` +
    (r.runs.length > 0
      ? `; runs: ${r.runs
          .slice(0, 6)
          .map(([s0, s1]) => `${at(s0)}..${at(s1)}`)
          .join(', ')}${r.runs.length > 6 ? ' ...' : ''}`
      : '')
  );
};

/** The plan map against the w-tie (Fill.tieAngle): the largest angle in the body and in the blend zones, and its profile from the corners (cm). */
function tieAngleLine(F: Fill, half: number): string {
  const U = F.surface.u;
  const g = (i: number): number => (U.knots[i + 1]! + U.knots[i + 2]! + U.knots[i + 3]!) / 3;
  let body = 0;
  let blend = 0;
  const prof: string[] = [];
  for (let i = 0; i < U.count; i++) {
    const a = F.tieAngle[i]!;
    if (F.body[i]) body = Math.max(body, a);
    else blend = Math.max(blend, a);
  }
  for (const d of [0.1, 0.5, 1, 2, 4, 6]) {
    let iN = 0;
    let iT = U.count - 1;
    for (let i = 0; i < U.count; i++) {
      if (Math.abs((g(i) - F.sN) * half - d) < Math.abs((g(iN) - F.sN) * half - d)) iN = i;
      if (Math.abs((F.sT - g(i)) * half - d) < Math.abs((F.sT - g(iT)) * half - d)) iT = i;
    }
    prof.push(`${d}: N ${f(F.tieAngle[iN]!, 1)} T ${f(F.tieAngle[iT]!, 1)}`);
  }
  return `  plan map against the w-tie (deg): body max ${e2(body)}, blend zones max ${f(blend, 1)}; by cm from the corner ${prof.join('; ')}`;
}

/**
 * Fold counts by where they are along u, in cm of outline from the nearer fill corner: within
 * `cornerZone`, within the corner blocks' reach (the support of the first three u columns), in the
 * rest of the end blends (`FILL_BLEND`), and in the body. Each bin is scanned on its own isos (a
 * flip between two bins is not counted).
 */
function foldBins(F: Fill, half: number, us: Float64Array, split?: number): string[] {
  const k = F.surface.u.knots;
  const reachN = (k[6]! - F.sN) * half;
  const reachT = (F.sT - k[k.length - 7]!) * half;
  const cz = CLEAN_BUDGET.cornerZone;
  const out = [`  corner blocks' reach: nose ${f(reachN, 3)} cm, tail ${f(reachT, 3)} cm`];
  const line = (name: string, a: number, b: number, sel: number[]): void => {
    if (sel.length < 2) {
      out.push(`  ${name} [${f(a, 2)}, ${f(b, 2)}) cm: no isos`);
      return;
    }
    const r = fillFolds(F, Float64Array.from(sel));
    const feet = r.slice(1);
    const sum = (g: (x: (typeof r)[number]) => number): number =>
      feet.reduce((t, x) => t + g(x), 0);
    // the findings' extent, in cm from the nose corner (N) and the tail corner (T)
    const runs = r.flatMap((x) => x.runs);
    const lo = Math.min(...runs.map(([s0]) => s0));
    const hi = Math.max(...runs.map(([, s1]) => s1));
    const extent =
      runs.length === 0
        ? ''
        : `; findings from N+${f((lo - F.sN) * half, 2)} (T-${f((F.sT - lo) * half, 2)}) to N+${f((hi - F.sN) * half, 2)} (T-${f((F.sT - hi) * half, 2)}) cm`;
    out.push(
      `  ${name} [${f(a, 2)}, ${f(b, 2)}) cm, ${sel.length} isos: whole w flips ${r[0]!.flips} plan-wrong ${r[0]!.planWrong}; first two w spans at both feet flips ${sum((x) => x.flips)} plan-wrong ${sum((x) => x.planWrong)}${extent}`,
    );
  };
  for (const [end, reach] of [
    ['N', reachN],
    ['T', reachT],
  ] as const) {
    const bins: [string, number, number][] = [
      ['corner zone', 0, cz],
      [
        split === undefined ? 'corner block reach' : 'to the split',
        cz,
        split ?? Math.max(cz, reach),
      ],
      ['rest of the blend', split ?? Math.max(cz, reach), FILL_BLEND],
    ];
    for (const [name, a, b] of bins) {
      const sel = Array.from(us).filter((s) => {
        const dN = (s - F.sN) * half;
        const dT = (F.sT - s) * half;
        const [d, o] = end === 'N' ? [dN, dT] : [dT, dN];
        return d < o && d >= a && d < b;
      });
      line(`${end} ${name}`, a, b, sel);
    }
  }
  line(
    'body',
    FILL_BLEND,
    Infinity,
    Array.from(us).filter((s) => Math.min(s - F.sN, F.sT - s) * half >= FILL_BLEND),
  );
  return out;
}

/** A fill's plan area by the midpoint rule on a fine grid: [signed, absolute]; a fold's double cover counts twice in the second. */
function fillPlanArea(F: Fill): [number, number] {
  const NU = 1500;
  const NW = 800;
  const du = (F.sT - F.sN) / NU;
  const dw = 1 / NW;
  let signed = 0;
  let abs = 0;
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NW; j++) {
      const d = surfaceDerivatives(F.surface, F.sN + (i + 0.5) * du, (j + 0.5) * dw, 1);
      const J = (d.Su.x * d.Sv.y - d.Su.y * d.Sv.x) * du * dw;
      signed += J;
      abs += Math.abs(J);
    }
  return [signed, abs];
}

/**
 * A fill's share of the volume error: the integral of its height off the pebble's plane
 * (outward positive) against its signed plan Jacobian, by the midpoint rule on a fine grid.
 */
function fillDipVolume(F: Fill, h: number): number {
  const NU = 1500;
  const NW = 800;
  const du = (F.sT - F.sN) / NU;
  const dw = 1 / NW;
  let v = 0;
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NW; j++) {
      const d = surfaceDerivatives(F.surface, F.sN + (i + 0.5) * du, (j + 0.5) * dw, 1);
      const J = d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
      const off = F.which === 'deck' ? d.S.z - h : -h - d.S.z;
      v += off * J * du * dw;
    }
  return v;
}

// ---------------------------------------------------------------------------------------------
// The pebble
// ---------------------------------------------------------------------------------------------

interface PebbleReading {
  readonly V: number;
  readonly S: number;
  readonly dV: number;
  readonly dS: number;
  readonly areaErr: number;
  readonly areaConverged: boolean;
  /** Each face's area, in the faces' order (ring +, ring -, deck, bottom). */
  readonly areas: readonly number[];
  /** Pointwise |distance| to the pebble, per face: max and RMS (cm) and where the max is. */
  readonly dist: readonly { name: string; max: number; rms: number; at: string }[];
}

function readPebble(p: Pebble, run: PebbleRun): PebbleReading {
  const o = pebbleOracle(p);
  const V = enclosedVolume(run.faces.map((x) => ({ face: x.surface, sameSense: x.sameSense })));
  let S = 0;
  let areaErr = 0;
  let areaConverged = true;
  const areas: number[] = [];
  for (const x of run.faces) {
    const a = surfaceArea(x.surface, { quadRel: 1e-12 });
    areas.push(a.value);
    S += a.value;
    areaErr += a.errorEstimate;
    areaConverged &&= a.converged;
  }
  const dist = run.faces.map((x) => {
    const s = x.surface;
    const [u0, u1] = s.u.domain;
    const [v0, v1] = s.v.domain;
    const NU = 400;
    const NV = 80;
    let max = 0;
    let sum = 0;
    let at = '';
    for (let i = 0; i <= NU; i++)
      for (let j = 0; j <= NV; j++) {
        const u = u0 + ((u1 - u0) * i) / NU;
        const v = v0 + ((v1 - v0) * j) / NV;
        const q = surfacePoint(s, u, v);
        const d = Math.abs(pebbleDistance(p, q.x, q.y, q.z));
        sum += d * d;
        if (d > max) {
          max = d;
          at = `u ${f(u, 4)} v ${f(v, 4)} (x ${f(q.x, 2)} y ${f(q.y, 2)} z ${f(q.z, 3)})`;
        }
      }
    return { name: x.name, max, rms: Math.sqrt(sum / ((NU + 1) * (NV + 1))), at };
  });
  return {
    V: V.value,
    S,
    dV: (V.value - o.V) / o.V,
    dS: (S - o.S) / o.S,
    areaErr: areaErr / o.S,
    areaConverged,
    areas,
    dist,
  };
}

/** The ring's curvature across (the principal curvature whose direction is nearest R_v), times h. */
function railCurvature(
  p: Pebble,
  band: NurbsSurface,
): { min: number; max: number; mean: number; at: string } {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let n = 0;
  let at = '';
  for (let i = 0; i <= 400; i++)
    for (let j = 1; j < 40; j++) {
      const u = i / 400;
      const v = 1 + (2 * j) / 40;
      const c = principalCurvatures(band, u, v);
      if (c === null || c.d1 === null || c.d2 === null) continue;
      const sv = surfaceDerivatives(band, u, v, 1).Sv;
      const dot = (d: { x: number; y: number; z: number }): number =>
        Math.abs(d.x * sv.x + d.y * sv.y + d.z * sv.z);
      const k = Math.abs(dot(c.d1) >= dot(c.d2) ? c.k1 : c.k2) * p.h;
      if (k < min) {
        min = k;
        at = `u ${f(u, 4)} v ${f(v, 3)}`;
      }
      max = Math.max(max, k);
      sum += k;
      n++;
    }
  return { min, max, mean: sum / n, at };
}

const SPANS = JSON.parse(env('PEBBLE_SPANS', '[16, 32, 64, 128]')) as number[];
const FINE = Number(env('PEBBLE_FINE', '64'));
const LINES = JSON.parse(env('PEBBLE_LINES', '[3, 7, 15]')) as number[];
const ts = (n: number): number[] => Array.from({ length: n }, (_, k) => (k + 1) / (n + 1));

study('the fills: the pebble oracle', () => {
  it.skipIf(PART !== 'pebble')(
    'the pebble: volume, area, distance, rail curvature, seams, folds',
    () => {
      const p = PEBBLE;
      const o = pebbleOracle(p);
      emit(
        'pebble.txt',
        `pebble K_in ${p.length} x ${p.width}, h ${p.h}: V ${f(o.V, 6)} S ${f(o.S, 6)} kappa ${f(o.kappa, 4)}`,
      );
      const loop = pebbleOutline(p, 0.01);
      const full = polygonLoop(
        Float64Array.from([...loop.x, ...[...loop.x].reverse().slice(1, -1)]),
        Float64Array.from([
          ...loop.y,
          ...[...loop.y]
            .reverse()
            .slice(1, -1)
            .map((y) => -y),
        ]),
        0.01 ** 2 / (8 * (p.width / 2 + p.h)),
      );
      const table = (label: string, runs: [string, PebbleRun][]): void => {
        emit('pebble.txt', `\n## ${label}`);
        emit(
          'pebble.txt',
          "| run | K controls | dV/V | fills' dip dV/V (deck + bottom) | rest dV/V | dS/S | area est. | max dist ring / deck / bottom (cm) | rail k h min / mean / max | ms |",
        );
        let prev: { dV: number; dS: number; d: number } | null = null;
        for (const [name, run] of runs) {
          const r = readPebble(p, run);
          const k = railCurvature(p, run.ring.band);
          const dm = Math.max(...r.dist.map((d) => d.max));
          const ord = (a: number, b: number): string =>
            prev === null ? '' : ` (x${f(Math.abs(a) / Math.abs(b), 1)})`;
          const dip = (fillDipVolume(run.deck, p.h) + fillDipVolume(run.bottom, p.h)) / o.V;
          emit(
            'pebble.txt',
            `| ${name} | ${run.K.count} | ${e2(r.dV)} | ${e2(dip)} | ${e2(r.dV - dip)} | ${e2(r.dS)}${ord(prev?.dS ?? 0, r.dS)} | ${e2(r.areaErr)}${r.areaConverged ? '' : ' (not converged)'} | ${r.dist.map((d) => e2(d.max)).join(' / ')} | ${f(k.min, 5)} / ${f(k.mean, 5)} / ${f(k.max, 5)} | ${f(run.ms, 0)} |`,
          );
          prev = { dV: r.dV, dS: r.dS, d: dm };
          emit('pebble.txt', `    rail k h least at ${k.at}`);
          {
            const r0 = p.width / 2;
            const ls = p.length - p.width;
            const A = Math.PI * r0 * r0 + 2 * r0 * ls;
            const ring = Math.PI * p.h * (2 * Math.PI * r0 + 2 * ls) + 4 * Math.PI * p.h * p.h;
            const ar = r.areas[0]! + r.areas[1]!;
            const rel = (a: number, b: number): string => e2((a - b) / b);
            const plan = (F: Fill): string => {
              const [sg, ab] = fillPlanArea(F);
              return `${F.which} plan area signed ${f(sg, 5)} (${rel(sg, A)}), absolute ${f(ab, 5)} (double cover ${f((ab - sg) / 2, 4)} cm^2)`;
            };
            emit(
              'pebble.txt',
              `    areas: ring ${f(ar, 5)} against pi h P + 4 pi h^2 ${f(ring, 5)} (${rel(ar, ring)}); deck ${f(r.areas[2]!, 5)} (${rel(r.areas[2]!, A)}), bottom ${f(r.areas[3]!, 5)} (${rel(r.areas[3]!, A)}) against A ${f(A, 5)}; ${plan(run.deck)}; ${plan(run.bottom)}`,
            );
          }
          for (const d of r.dist)
            emit('pebble.txt', `    ${d.name}: max ${e2(d.max)} at ${d.at}; rms ${e2(d.rms)}`);
        }
      };
      const kRuns: [string, PebbleRun][] = SPANS.map((n) => [
        `${n} spans, 7 lines`,
        runPebble(p, { spans: n, ...RING_LINES }),
      ]);
      table('Refining K (seven lines, RING_LINES)', kRuns);
      const lRuns: [string, PebbleRun][] = LINES.map((n) => [
        `${FINE} spans, ${n} lines`,
        runPebble(p, { spans: FINE, gs: RING_LINES.gs, railTs: ts(n), tuckTs: ts(n) }),
      ]);
      table(`Refining the rail's lines (${FINE} spans)`, lRuns);

      // the detail of the default run: seams, folds, containment, lams, the deck's height
      const run = kRuns.find(([n]) => n.startsWith(`${FINE} `))?.[1] ?? kRuns[kRuns.length - 1]![1];
      emit('pebble.txt', `\n## Detail at ${run.K.count} K controls, seven lines`);
      emit(
        'pebble.txt',
        `faces' sense (outward): ${run.faces.map((x) => `${x.name} ${x.sameSense}`).join(', ')}`,
      );
      for (const e of ['u0', 'u1'] as const) {
        const t = seam(`ring ${e} / its mirror`, run.ring.band, e, mirrored(run.ring.band), e, []);
        emit(
          'pebble.txt',
          `stringer join ${e === 'u0' ? 'nose' : 'tail'}: G0 ${e2(t.gap)}, G1 ${e2(t.angle)} deg, G2 jump ${e2(t.curv)} /cm`,
        );
      }
      for (const F of [run.deck, run.bottom]) {
        emit(
          'pebble.txt',
          `${F.which}: corners s ${f(F.sN, 5)} / ${f(F.sT, 5)}; lam natural min ${f(Math.min(...F.natural), 4)} median ${f(F.used[4]!, 4)} max ${f(Math.max(...F.natural), 4)}; lamU ${F.lamU.map((x) => f(x, 4)).join(' / ')}; law fit ${e2(F.lawFit)} held ${e2(F.lawHeld)}; residual ${e2(F.residual)}; corner moves ${F.cornerMove.map(e2).join(' ')}`,
        );
        for (const s of fillSeams(F))
          emit(
            'pebble.txt',
            `  seam ${s.name}: G0 ${e2(s.gap)} (degenerate samples ${s.degenerate}), G1 ${e2(s.angle)} deg (outside cornerZone ${e2(s.angleOut)}, beyond the corner blocks ${e2(s.angleBody)}), G2 jump ${e2(s.curv)} /cm at ${s.curvAt} (outside cornerZone ${e2(s.curvOut)}, beyond the corner blocks ${e2(s.curvBody)}, curvature beside it there up to ${f(s.kappa, 3)})`,
          );
        emit('pebble.txt', tieAngleLine(F, pebbleHalfLength(p)));
        for (const r of fillFolds(F, fillGrid(F)))
          emit('pebble.txt', foldLine(F, r, pebbleHalfLength(p)));
        for (const l of foldBins(F, pebbleHalfLength(p), fillGrid(F))) emit('pebble.txt', l);
        const c = containFace(F.which, F.surface, full);
        emit(
          'pebble.txt',
          `  containment: ${c.outside} of ${c.samples} outside, worst ${e2(c.worst)}`,
        );
        let dz = 0;
        for (let i = 0; i <= 400; i++)
          for (let j = 0; j <= 200; j++) {
            const q = surfacePoint(F.surface, F.sN + ((F.sT - F.sN) * i) / 400, j / 200);
            dz = Math.max(dz, Math.abs(Math.abs(q.z) - p.h));
          }
        emit('pebble.txt', `  max |z| - h over the fill: ${e2(dz)} cm`);
      }
      expect(run.faces.length).toBe(4);
    },
    3_600_000,
  );
});

// ---------------------------------------------------------------------------------------------
// The Shortboard's bottom fill at the tail
// ---------------------------------------------------------------------------------------------

study('the fills: the Shortboard tail fold scan', () => {
  it.skipIf(PART !== 'tailfold')(
    'constant lam and per-column lam: folds at the tail',
    () => {
      const board = studyBoard('shortboard');
      const rr = runRing({ board: 'shortboard', ...RING_LINES, contours: 'lines' });
      const to = Math.max(...rr.half.dense.x);
      const sec = sectionOf(board, 0, to);
      const half = curveLength(rr.pb.O).value;
      const L = planLoopOf(board);
      emit(
        'tailfold.txt',
        `shortboard ring: ${f(rr.ms.native + rr.ms.ring, 0)} ms; half outline ${f(half, 2)} cm`,
      );
      for (const which of JSON.parse(env('FILL_WHICH', '["bottom", "deck"]')) as (
        | 'deck'
        | 'bottom'
      )[]) {
        const height = (x: number, y: number): number => sec.height(which, x, y);
        const base = fillOf(rr.ring.band, rr.pb.O, {
          which,
          gs: RING_LINES.gs,
          height,
          halfLength: half,
        });
        const nat = Array.from(base.natural.subarray(3, base.natural.length - 3));
        const lo = Math.min(...nat);
        const hi = Math.max(...nat);
        emit(
          'tailfold.txt',
          `\n## ${which} fill: corners s ${f(base.sN, 5)} / ${f(base.sT, 5)} (plan ${(() => {
            const a = surfacePoint(base.surface, base.sT, 0);
            const b = surfacePoint(base.surface, base.sN, 0);
            return `tail ${f(a.x, 2)}, ${f(a.y, 2)}; nose ${f(b.x, 2)}, ${f(b.y, 2)}`;
          })()}); ${base.surface.u.count} x ${base.surface.v.count} controls; natural lam min ${f(lo, 3)} median ${f(base.used[4]!, 3)} max ${f(hi, 3)}; lamU ${base.lamU.map((x) => f(x, 3)).join(' / ')}`,
        );
        emit(
          'tailfold.txt',
          `natural lam per column (u Greville s: lam), tail end: ${Array.from(base.natural)
            .slice(-12)
            .map((x) => f(x, 2))
            .join(' ')}`,
        );
        {
          const U = base.surface.u;
          const q = U.degree;
          const g = (i: number): number => {
            let a = 0;
            for (let k = 1; k <= q; k++) a += U.knots[i + k]!;
            return a / q;
          };
          emit(
            'tailfold.txt',
            `natural lam per column, nose end (Greville point as N+cm, as in the fold lines: lam): ${Array.from(
              { length: 16 },
              (_, i) => `${f((g(i) - base.sN) * half, 2)}: ${f(base.natural[i]!, 2)}`,
            ).join(', ')}`,
          );
        }
        const variants: [string, Fill][] = [
          [`constant lam = median ${f(base.used[4]!, 3)}`, base],
          [
            `constant lam = min ${f(lo, 3)}`,
            fillOf(rr.ring.band, rr.pb.O, {
              which,
              gs: RING_LINES.gs,
              height,
              halfLength: half,
              lam: lo,
            }),
          ],
          [
            `constant lam = max ${f(hi, 3)}`,
            fillOf(rr.ring.band, rr.pb.O, {
              which,
              gs: RING_LINES.gs,
              height,
              halfLength: half,
              lam: hi,
            }),
          ],
          [
            'per-column lam (fallback, not adopted)',
            fillOf(rr.ring.band, rr.pb.O, {
              which,
              gs: RING_LINES.gs,
              height,
              halfLength: half,
              lam: 'column',
            }),
          ],
        ];
        for (const [name, F] of variants) {
          emit(
            'tailfold.txt',
            `\n### ${which}, ${name}: law fit ${e2(F.lawFit)} held ${e2(F.lawHeld)}; residual ${e2(F.residual)}; corner moves ${F.cornerMove.map(e2).join(' ')}`,
          );
          emit('tailfold.txt', tieAngleLine(F, half));
          for (const r of fillFolds(F, fillGrid(F, true)))
            emit('tailfold.txt', foldLine(F, r, half));
          for (const l of foldBins(F, half, fillGrid(F, true))) emit('tailfold.txt', l);
          for (const s of fillSeams(F))
            emit(
              'tailfold.txt',
              `  seam ${s.name}: G0 ${e2(s.gap)} (degenerate samples ${s.degenerate}), G1 ${e2(s.angle)} deg (outside cornerZone ${e2(s.angleOut)}, beyond the corner blocks ${e2(s.angleBody)}), G2 jump ${e2(s.curv)} /cm at ${s.curvAt} (outside cornerZone ${e2(s.curvOut)}, beyond the corner blocks ${e2(s.curvBody)}, beside ${f(s.kappa, 3)})`,
            );
          const c = containFace(which, F.surface, L, 400, 120);
          emit(
            'tailfold.txt',
            `  containment: ${c.outside} of ${c.samples} outside, worst ${e2(c.worst)}`,
          );
        }
      }
      expect(rr.ring.band.u.count).toBeGreaterThan(0);
    },
    3_600_000,
  );
});

// ---------------------------------------------------------------------------------------------
// Stage 1b's premises (section 7.6)
// ---------------------------------------------------------------------------------------------

/** The zones of E1 and E3, in cm of outline from the nearer fill corner. */
const PREMISE_SPLIT = 1.5;

/** u samples over a fill: foldGrid's, with a dense geometric run toward both corners. */
function bothEnds(F: Fill): Float64Array {
  const [a, b] = [F.sN, F.sT];
  const g = Array.from(foldGrid(), (t) => a + t * (b - a));
  for (let q = 0; q <= 600; q++) {
    const e = (b - a) * 10 ** (-8 + (7 * q) / 600);
    g.push(a + e, b - e);
  }
  return Float64Array.from([...new Set(g)].sort((x, y) => x - y));
}

/**
 * E1: the plan Jacobian det [x_u x_w; y_u y_w] of a fill (built with ties 'plan', so its plan is
 * the plan map exactly), by zone: samples of the wrong sign (against the body's), sign changes
 * between neighbouring samples, the least signed value over the median |det J| and where.
 */
function planJacobian(F: Fill, half: number): string[] {
  const S = F.surface;
  const us = bothEnds(F);
  const ws: number[] = Array.from({ length: 241 }, (_, j) => j / 240);
  for (let q = 0; q <= 120; q++) {
    const e = 10 ** (-8 + (6 * q) / 120);
    ws.push(e, 1 - e);
  }
  const vs = Float64Array.from([...new Set(ws)].sort((x, y) => x - y));
  const out = new Float64Array(us.length * vs.length * 9);
  surfaceEvalGridInto(S, us, vs, 1, out, createScratch({ maxDegree: 3, maxDerivs: 1 }));
  const NV = vs.length;
  const det = new Float64Array(us.length * NV);
  for (let k = 0; k < det.length; k++)
    det[k] = out[9 * k + 3]! * out[9 * k + 7]! - out[9 * k + 4]! * out[9 * k + 6]!;
  const sign = planSignOf(S);
  const typical = (() => {
    const a = Array.from(det, Math.abs).sort((x, y) => x - y);
    return a[a.length >> 1]!;
  })();
  const zone = (u: number): string => {
    const dN = (u - F.sN) * half;
    const dT = (F.sT - u) * half;
    const [e, d] = dN <= dT ? ['N', dN] : ['T', dT];
    if (d >= FILL_BLEND) return 'body';
    return `${e} ${d < CLEAN_BUDGET.cornerZone ? '0-1' : d < PREMISE_SPLIT ? '1-1.5' : '1.5-6'}`;
  };
  const at = (u: number, w: number): string => {
    const dN = (u - F.sN) * half;
    const dT = (F.sT - u) * half;
    return `${dN <= dT ? `N+${e2(dN)}` : `T-${e2(dT)}`} cm, w ${e2(w)}`;
  };
  const z = new Map<string, { n: number; wrong: number; flips: number; min: number; at: string }>();
  for (let i = 0; i < us.length; i++)
    for (let j = 0; j < NV; j++) {
      const k = i * NV + j;
      const name = zone(us[i]!);
      const r = z.get(name) ?? { n: 0, wrong: 0, flips: 0, min: Infinity, at: '' };
      z.set(name, r);
      r.n++;
      const v = (sign * det[k]!) / typical;
      if (v < 0) r.wrong++;
      if (v < r.min) [r.min, r.at] = [v, at(us[i]!, vs[j]!)];
      if (j > 0 && det[k]! * det[k - 1]! < 0) r.flips++;
      if (i > 0 && det[k]! * det[k - NV]! < 0) r.flips++;
    }
  const order = ['N 0-1', 'N 1-1.5', 'N 1.5-6', 'body', 'T 1.5-6', 'T 1-1.5', 'T 0-1'];
  const lines = order
    .filter((n) => z.has(n))
    .map((n) => {
      const r = z.get(n)!;
      return `    ${n} cm: ${r.n} samples, wrong sign ${r.wrong}, sign changes ${r.flips}, least det J / median |det J| ${e2(r.min)} at ${r.at}`;
    });
  // the twist at each corner: c = P_uw . n_in, n_in the inward normal of the foot there
  const mid = surfacePoint(S, 0.5 * (F.sN + F.sT), 0.5);
  for (const [name, u, w] of [
    ['nose +', F.sN, 0],
    ['tail +', F.sT, 0],
    ['nose -', F.sN, 1],
    ['tail -', F.sT, 1],
  ] as const) {
    const d = surfaceDerivatives(S, u, w, 2);
    let n = [-d.Su.y, d.Su.x];
    if (n[0]! * (mid.x - d.S.x) + n[1]! * (mid.y - d.S.y) < 0) n = [-n[0]!, -n[1]!];
    const l = Math.hypot(n[0]!, n[1]!);
    const c = (d.Suv.x * n[0]! + d.Suv.y * n[1]!) / l;
    const a = Math.hypot(d.Su.x, d.Su.y);
    const b = Math.hypot(d.Sv.x, d.Sv.y);
    const ang = Math.acos((d.Su.x * d.Sv.x + d.Su.y * d.Sv.y) / (a * b)) * DEG;
    // det J one millimetre in along the diagonal, against the local model's sign
    const du = (0.1 / a) * (u === F.sN ? 1 : -1);
    const dw = (0.1 / b) * (w === 0 ? 1 : -1);
    const q = surfaceDerivatives(S, u + du, w + dw, 1);
    const dj = (sign * (q.Su.x * q.Sv.y - q.Su.y * q.Sv.x)) / (a * b);
    lines.push(
      `    corner ${name}: |P_u| ${f(a, 3)}, |P_w| ${f(b, 3)}, angle ${f(ang, 4)} deg, twist c = P_uw . n_in ${e2(c)} (c / (|P_u| |P_w|) ${e2(c / (a * b))}); signed det J / (|P_u||P_w|) 1 mm in on the diagonal ${e2(dj)}`,
    );
  }
  return lines;
}

const OUT_P = 'premises.txt';

/** E2: a fill's dip (as fillDipVolume) split into the end blends (within FILL_BLEND of a corner) and the body. */
function fillDipZones(F: Fill, h: number, half: number): [number, number] {
  const NU = 1500;
  const NW = 800;
  const du = (F.sT - F.sN) / NU;
  const dw = 1 / NW;
  let blend = 0;
  let body = 0;
  for (let i = 0; i < NU; i++) {
    const u = F.sN + (i + 0.5) * du;
    const inBody = Math.min(u - F.sN, F.sT - u) * half >= FILL_BLEND;
    for (let j = 0; j < NW; j++) {
      const d = surfaceDerivatives(F.surface, u, (j + 0.5) * dw, 1);
      const J = d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
      const off = F.which === 'deck' ? d.S.z - h : -h - d.S.z;
      if (inBody) body += off * J * du * dw;
      else blend += off * J * du * dw;
    }
  }
  return [blend, body];
}

/**
 * E2: the ring's deck foot (v = 1) against the pebble: the largest |z - h|, and the foot's slope
 * across (|R_v . z| / |R_v|) by zone: the ring's ends (outside the fill corners), the fill's end
 * blends, the fill's body (its largest and median).
 */
function footReading(band: NurbsSurface, F: Fill, h: number, half: number): string {
  let dz = 0;
  const bins = new Map<string, number[]>();
  for (let i = 0; i <= 4000; i++) {
    const u = i / 4000;
    const d = surfaceDerivatives(band, u, 1, 1);
    dz = Math.max(dz, Math.abs(d.S.z - h));
    const sl = Math.abs(d.Sv.z) / Math.hypot(d.Sv.x, d.Sv.y, d.Sv.z);
    const name =
      u < F.sN || u > F.sT
        ? 'ring ends'
        : Math.min(u - F.sN, F.sT - u) * half < FILL_BLEND
          ? 'end blends'
          : 'body';
    bins.set(name, [...(bins.get(name) ?? []), sl]);
  }
  const parts = ['ring ends', 'end blends', 'body'].map((n) => {
    const a = [...(bins.get(n) ?? [NaN])].sort((x, y) => x - y);
    return `${n} max ${e2(a[a.length - 1]!)} median ${e2(a[a.length >> 1]!)}`;
  });
  return `ring deck foot: max |z - h| ${e2(dz)} cm; slope across ${parts.join(', ')}`;
}

/** E4: the side seam's G1 angle (degrees) by zone along u: the largest in each, and the body's median. */
function g1Profile(F: Fill, half: number): string {
  const e: SurfaceEdge = F.which === 'deck' ? 'v0' : 'v1';
  const p = boundaryContinuity(
    { surface: F.surface, edge: 'v0', sameSense: true },
    { surface: F.mid, edge: e, sameSense: true },
  );
  const q = boundaryContinuity(
    { surface: F.surface, edge: 'v0', sameSense: true },
    { surface: F.mid, edge: e, sameSense: false },
  );
  const c = q.rms.normalAngle < p.rms.normalAngle ? q : p;
  const bins = new Map<string, number[]>();
  for (let i = 0; i < c.t.length; i++) {
    const u = c.t[i]!;
    const dN = (u - F.sN) * half;
    const dT = (F.sT - u) * half;
    const d = Math.min(dN, dT);
    const name =
      d < CLEAN_BUDGET.cornerZone
        ? 'corner zone'
        : d < FILL_BLEND
          ? `${dN < dT ? 'N' : 'T'} 1-6`
          : d < 30
            ? `${dN < dT ? 'N' : 'T'} 6-30`
            : 'mid body';
    bins.set(name, [...(bins.get(name) ?? []), c.normalAngle[i]! * DEG]);
  }
  return ['N 1-6', 'N 6-30', 'mid body', 'T 6-30', 'T 1-6']
    .filter((n) => bins.has(n))
    .map((n) => {
      const a = [...bins.get(n)!].sort((x, y) => x - y);
      return `${n}: max ${e2(a[a.length - 1]!)} median ${e2(a[a.length >> 1]!)}`;
    })
    .join('; ');
}

study('the fills: the premises (section 7.6)', () => {
  it.skipIf(PART !== 'premises')(
    'E1 to E4',
    () => {
      const p = PEBBLE;
      const ph = pebbleHalfLength(p);
      const o = pebbleOracle(p);
      const peb = (spans: number, st?: FillStudy): PebbleRun =>
        runPebble(p, { spans, ...RING_LINES, ...(st === undefined ? {} : { study: st }) });
      const board = studyBoard('shortboard');
      const rr = runRing({ board: 'shortboard', ...RING_LINES, contours: 'lines' });
      const sec = sectionOf(board, 0, Math.max(...rr.half.dense.x));
      const half = curveLength(rr.pb.O).value;
      const sb = (which: 'deck' | 'bottom', st?: FillStudy): Fill =>
        fillOf(rr.ring.band, rr.pb.O, {
          which,
          gs: RING_LINES.gs,
          height: (x, y) => sec.height(which, x, y),
          halfLength: half,
          ...(st === undefined ? {} : { study: st }),
        });

      // E1: the plan map alone
      emit(OUT_P, '## E1: the plan map alone (ties "plan": the net is the plan map, exactly)');
      for (const blend of [FILL_BLEND, 0]) {
        const r = peb(64, { ties: 'plan', blend });
        emit(OUT_P, `\n### pebble, 64 spans, blends ${blend} cm (deck foot)`);
        for (const l of planJacobian(r.deck, ph)) emit(OUT_P, l);
        for (const which of ['bottom', 'deck'] as const) {
          emit(OUT_P, `\n### Shortboard ${which}, blends ${blend} cm`);
          for (const l of planJacobian(sb(which, { ties: 'plan', blend }), half)) emit(OUT_P, l);
        }
      }

      // E2: the pebble with first-derivative ties
      emit(
        OUT_P,
        '\n## E2: the pebble, G2 ties (the design) against G1 ties (row 2 from the fair solve)',
      );
      emit(
        OUT_P,
        "| spans | ties | dV/V | fills' dip dV/V | rest dV/V | dS/S | max dist deck (cm) |",
      );
      for (const n of [32, 64, 128])
        for (const order of [2, 1] as const) {
          const run = peb(n, order === 2 ? undefined : { order });
          const r = readPebble(p, run);
          const dip = (fillDipVolume(run.deck, p.h) + fillDipVolume(run.bottom, p.h)) / o.V;
          emit(
            OUT_P,
            `| ${n} | G${order} | ${e2(r.dV)} | ${e2(dip)} | ${e2(r.dV - dip)} | ${e2(r.dS)} | ${e2(r.dist[2]!.max)} |`,
          );
          if (n === 64 && order === 1)
            for (const l of foldBins(run.deck, ph, fillGrid(run.deck), PREMISE_SPLIT))
              emit(OUT_P, `  (G1, 64 spans, deck folds)${l}`);
        }

      // E2, detail: where the dip lives, the ring's foot, and the lines under G1 ties
      for (const n of [64, 128])
        for (const order of [2, 1] as const) {
          const run = peb(n, order === 2 ? undefined : { order });
          const [b, d] = fillDipZones(run.deck, p.h, ph);
          const r = readPebble(p, run);
          emit(
            OUT_P,
            `  ${n} spans G${order}: deck dip (x2 fills, /V) in the end blends ${e2((2 * b) / o.V)}, in the body ${e2((2 * d) / o.V)}; deck max dist ${e2(r.dist[2]!.max)} at ${r.dist[2]!.at}; ${footReading(run.ring.band, run.deck, p.h, ph)}`,
          );
        }
      for (const nl of LINES) {
        const run = runPebble(p, {
          spans: FINE,
          gs: RING_LINES.gs,
          railTs: ts(nl),
          tuckTs: ts(nl),
          study: { order: 1 },
        });
        const r = readPebble(p, run);
        const dip = (fillDipVolume(run.deck, p.h) + fillDipVolume(run.bottom, p.h)) / o.V;
        emit(
          OUT_P,
          `  ${FINE} spans G1, ${nl} lines: dV/V ${e2(r.dV)}, dip ${e2(dip)}, rest ${e2(r.dV - dip)}, dS/S ${e2(r.dS)}; ${footReading(run.ring.band, run.deck, p.h, ph)}`,
        );
      }

      // E3: the folds, step by step
      const steps: [string, FillStudy][] = [
        ['(a) plan map, authored heights, no ties', { ties: 'plan' }],
        ['(b) + w-ties at every column', { ties: 'w' }],
        ['(c) + u-ties', { ties: 'wu' }],
        ['(d) + corner blocks (the design)', {}],
        ['(e) the design with G1 ties', { order: 1 }],
      ];
      emit(OUT_P, '\n## E3: folds as the steps are added');
      for (const [name, st] of steps) {
        const r = peb(64, st);
        emit(OUT_P, `\n### pebble 64 spans, deck: ${name}`);
        for (const l of foldBins(r.deck, ph, bothEnds(r.deck), PREMISE_SPLIT)) emit(OUT_P, l);
      }
      for (const which of ['bottom', 'deck'] as const)
        for (const [name, st] of steps) {
          const F = sb(which, st);
          emit(OUT_P, `\n### Shortboard ${which}: ${name}`);
          for (const l of foldBins(F, half, bothEnds(F), PREMISE_SPLIT)) emit(OUT_P, l);
        }

      // E4: row 1 from the ring's tangent plane
      emit(
        OUT_P,
        '\n## E4: row 1 on the ring tangent plane, against the G1 and G2 ties (the sides)',
      );
      const e4 = (label: string, F: Fill, h: number): void => {
        for (const s of fillSeams(F).slice(0, 2))
          emit(
            OUT_P,
            `  ${label}: seam ${s.name}: G0 ${e2(s.gap)}, G1 max ${e2(s.angle)} deg, outside cornerZone ${e2(s.angleOut)}, beyond the corner blocks ${e2(s.angleBody)}; G2 jump beyond the corner blocks ${e2(s.curvBody)} /cm`,
          );
        emit(OUT_P, `  ${label}: side seam G1 (deg) by zone: ${g1Profile(F, h)}`);
        const bins = foldBins(F, h, bothEnds(F), PREMISE_SPLIT);
        for (const l of bins.slice(1)) emit(OUT_P, `  ${label}:${l}`);
      };
      for (const [name, st] of [
        ['tangent-plane row 1', { tangentRow1: true }],
        ['G1 ties', { order: 1 }],
        ['G2 ties (design)', {}],
      ] as [string, FillStudy][]) {
        const r = peb(64, st);
        e4(`pebble 64, ${name}`, r.deck, ph);
        for (const which of ['bottom', 'deck'] as const)
          e4(`Shortboard ${which}, ${name}`, sb(which, st), half);
      }
      expect(o.V).toBeGreaterThan(0);
    },
    3_600_000,
  );
});

// ---------------------------------------------------------------------------------------------
// Round 3 (section 7.7): the ring's foot against the authored panel; the tie order's cost
// ---------------------------------------------------------------------------------------------

/** The finite-difference step (cm) on the authored panel's height for its slope and curvature. */
const PANEL_FD = 1e-3;
/** E6: half the width (cm, in x) of the strip a station reads, and how far in from the fill's edge. */
const STATION_BAND = 0.05;
const STATION_DEPTH = 3;
/** E6's stations, cm from the tail (x = 0) and from the nose tip. */
const STATIONS = [0.5, 1, 2, 5, 20, 60, 100];
const OUT_R = 'round3.txt';
/** E5's ring variants: the feet's tie rows and whether their tangent is held to the authored conics'. */
const FEET: readonly [string, ApexTie, boolean][] = [
  ['feet G2 tie (design)', 'g2', false],
  ['feet G1 tie', 'g1', false],
  ['feet G2 tie + authored tangent', 'g2', true],
  ['feet G1 tie + authored tangent (the device)', 'g1', true],
];

type Height = (x: number, y: number) => number;

/**
 * E5a: the ring's foot (the net's v = 1 on the deck, 3 on the bottom) against the authored panel
 * at the same plan point, along u, by zone (within `cornerZone` of the fill corners or beyond them
 * toward the ends; the body): the angle between the tangent planes; the normal curvature across
 * (in the direction of R_v) on the rail side, on the skirt side and of the panel, signed on the
 * panel's upward normal; and the foot's height off the panel.
 */
function footAgainst(
  net: NurbsSurface,
  which: 'deck' | 'bottom',
  H: Height,
  O: Parameters<typeof fillCorners>[0],
  half: number,
): string[] {
  const [sN, sT] = fillCorners(O);
  const v0 = which === 'deck' ? 1 : 3;
  const rail = which === 'deck' ? 'right' : 'left';
  const skirt = which === 'deck' ? 'left' : 'right';
  const cz = CLEAN_BUDGET.cornerZone / half;
  const bins = new Map<string, number[][]>();
  for (let i = 0; i <= 4000; i++) {
    const u = i / 4000;
    const r = surfaceDerivatives(net, u, v0, 2, { v: rail });
    const k = surfaceDerivatives(net, u, v0, 2, { v: skirt });
    const { x, y, z } = r.S;
    const e = PANEL_FD;
    const f0 = H(x, y);
    const fx = (H(x + e, y) - H(x - e, y)) / (2 * e);
    const fy = (H(x, y + e) - H(x, y - e)) / (2 * e);
    const np = [-fx, -fy, 1].map((c) => c / Math.hypot(fx, fy, 1));
    let nr = [
      r.Su.y * r.Sv.z - r.Su.z * r.Sv.y,
      r.Su.z * r.Sv.x - r.Su.x * r.Sv.z,
      r.Su.x * r.Sv.y - r.Su.y * r.Sv.x,
    ];
    const ln = Math.hypot(nr[0]!, nr[1]!, nr[2]!);
    nr = nr.map((c) => c / ln);
    if (nr[0]! * np[0]! + nr[1]! * np[1]! + nr[2]! * np[2]! < 0) nr = nr.map((c) => -c);
    const dot = nr[0]! * np[0]! + nr[1]! * np[1]! + nr[2]! * np[2]!;
    const angle = Math.acos(Math.min(1, dot)) * DEG;
    const kn = (d: typeof r): number =>
      (d.Svv.x * nr[0]! + d.Svv.y * nr[1]! + d.Svv.z * nr[2]!) /
      (d.Sv.x ** 2 + d.Sv.y ** 2 + d.Sv.z ** 2);
    const dl = Math.hypot(r.Sv.x, r.Sv.y);
    const [dx, dy] = [r.Sv.x / dl, r.Sv.y / dl];
    const fd = fx * dx + fy * dy;
    const fdd = (H(x + e * dx, y + e * dy) - 2 * f0 + H(x - e * dx, y - e * dy)) / (e * e);
    const kp = fdd / (Math.hypot(fx, fy, 1) * (1 + fd * fd));
    const zone = u < sN + cz ? 'nose' : u > sT - cz ? 'tail' : 'body';
    const a = bins.get(zone) ?? [];
    bins.set(zone, a);
    a.push([angle, kn(r), kn(k), kp, z - f0]);
  }
  const stat = (xs: number[]): string => {
    const t = [...xs].sort((p, q) => p - q);
    return `${e2(t[0]!)} / ${e2(t[t.length >> 1]!)} / ${e2(t[t.length - 1]!)}`;
  };
  return ['tail', 'body', 'nose'].map((zn) => {
    const a = bins.get(zn) ?? [];
    const col = (c: number): number[] => a.map((r) => r[c]!);
    const jump = a.map((r) => Math.abs(r[1]! - r[3]!));
    return `    ${which} foot, ${zn} (${a.length} samples): angle to the panel (deg) min/median/max ${stat(col(0))}; across curvature (1/cm) rail side ${stat(col(1))}, skirt side ${stat(col(2))}, panel ${stat(col(3))}, |rail - panel| max ${e2(Math.max(...jump))}; height off the panel (cm) ${stat(col(4))}`;
  });
}

/**
 * E6: delta = Z - the authored height at the fill's own plan point, in strips at x stations (from
 * the tail, x = 0, and from the nose tip), up to `STATION_DEPTH` in from the fill's edge (its foot
 * and end columns, plus half). Samples within `cornerZone` of a fill corner are left out and
 * counted.
 */
function smear(F: Fill, H: Height, xTip: number): string[] {
  const us = bothEnds(F);
  const ws: number[] = Array.from({ length: 401 }, (_, j) => (0.5 * j) / 400);
  for (let q = 0; q <= 60; q++) ws.push(10 ** (-6 + (5 * q) / 60) * 0.5);
  const vs = Float64Array.from([...new Set(ws)].sort((a, b) => a - b));
  const out = new Float64Array(us.length * vs.length * 3);
  surfaceEvalGridInto(F.surface, us, vs, 0, out, createScratch({ maxDegree: 3, maxDerivs: 0 }));
  const edge: [number, number][] = [];
  for (const u of us) {
    const p = surfacePoint(F.surface, u, 0);
    edge.push([p.x, p.y]);
  }
  for (const w of vs)
    for (const u of [F.sN, F.sT]) {
      const p = surfacePoint(F.surface, u, w);
      edge.push([p.x, p.y]);
    }
  const corners = [F.sN, F.sT].map((u) => surfacePoint(F.surface, u, 0));
  const stations: [string, number][] = [
    ...STATIONS.map((d): [string, number] => [`tail x ${d}`, d]),
    ...STATIONS.map((d): [string, number] => [`nose tip - ${d}`, xTip - d]),
  ];
  return stations.map(([name, x0]) => {
    let max = 0;
    let at = '';
    let n = 0;
    let skipped = 0;
    for (let k = 0; k < us.length * vs.length; k++) {
      const x = out[3 * k]!;
      if (Math.abs(x - x0) > STATION_BAND) continue;
      const y = out[3 * k + 1]!;
      if (corners.some((c) => Math.hypot(x - c.x, y - c.y) < CLEAN_BUDGET.cornerZone)) {
        skipped++;
        continue;
      }
      let din = Infinity;
      for (const [ex, ey] of edge) din = Math.min(din, Math.hypot(x - ex, y - ey));
      if (din > STATION_DEPTH) continue;
      n++;
      const d = out[3 * k + 2]! - H(x, y);
      if (Math.abs(d) > Math.abs(max))
        [max, at] = [d, `${f(din, 3)} cm in (x ${f(x, 2)} y ${f(y, 2)})`];
    }
    const d = Math.abs(x0 - (x0 > xTip / 2 ? xTip : 0));
    const gov = d < FILL_BLEND ? 'endThickness' : 'curveFit';
    const over = (k: 'endThickness' | 'curveFit'): string =>
      Math.abs(max) > CLEAN_BUDGET[k] ? `over ${k}` : `within ${k}`;
    return `    ${name} (governed by ${gov}): ${n} samples (${skipped} in a corner zone left out): largest |delta| ${e2(max)} at ${at}; ${over('curveFit')}, ${over('endThickness')}`;
  });
}

study('the fills: round 3 (section 7.7)', () => {
  it.skipIf(PART !== 'round3')(
    'E5 and E6',
    () => {
      const p = PEBBLE;
      const ph = pebbleHalfLength(p);
      const o = pebbleOracle(p);
      // E5a, the pebble
      emit(OUT_R, '## E5a: the ring foot against the authored panel');
      for (const [label, foot, tangent] of FEET) {
        const run = runPebble(p, { spans: 64, ...RING_LINES, footTie: foot, footTangent: tangent });
        emit(
          OUT_R,
          `\n### pebble, 64 spans, ${label}: the foot is the line at v = 1 (deck) and 3 (bottom) of every column, the knot's v; the columns' constraint residual ${e2(run.ring.residual)} cm`,
        );
        for (const [which, z] of [
          ['deck', p.h],
          ['bottom', -p.h],
        ] as const)
          for (const l of footAgainst(run.ring.net, which, () => z, run.O, ph)) emit(OUT_R, l);
      }
      // E5b, the pebble's volume and area with the feet tied G1
      emit(OUT_R, '\n## E5b: the pebble with the ring feet tied G1');
      emit(
        OUT_R,
        "| spans, lines | ring feet | fill ties | dV/V | fills' dip | rest | dS/S | deck max dist (cm) |",
      );
      for (const [n, nl] of [
        [64, 7],
        [128, 7],
        [128, 15],
      ] as const)
        for (const [label, foot, tangent] of [FEET[0]!, FEET[3]!])
          for (const order of [2, 1] as const) {
            const run = runPebble(p, {
              spans: n,
              gs: RING_LINES.gs,
              railTs: ts(nl),
              tuckTs: ts(nl),
              footTie: foot,
              footTangent: tangent,
              ...(order === 2 ? {} : { study: { order } }),
            });
            const r = readPebble(p, run);
            const dip = (fillDipVolume(run.deck, p.h) + fillDipVolume(run.bottom, p.h)) / o.V;
            emit(
              OUT_R,
              `| ${n}, ${nl} lines | ${label} | G${order} | ${e2(r.dV)} | ${e2(dip)} | ${e2(r.dV - dip)} | ${e2(r.dS)} | ${e2(r.dist[2]!.max)} |`,
            );
          }
      // E5a on the boards, and E6 on the Shortboard
      for (const board of ['shortboard', 'fish-shortboard', 'swallow-shortboard'])
        for (const [label, foot, tangent] of FEET) {
          const rr = runRing({
            board,
            ...RING_LINES,
            contours: 'lines',
            footTie: foot,
            footTangent: tangent,
          });
          const b = studyBoard(board);
          const xTip = Math.max(...rr.half.dense.x);
          const sec = sectionOf(b, 0, xTip);
          const half = curveLength(rr.pb.O).value;
          emit(OUT_R, `\n### ${board}, ${label}; residual ${e2(rr.ring.residual)} cm`);
          for (const which of ['deck', 'bottom'] as const)
            for (const l of footAgainst(
              rr.ring.net,
              which,
              (x, y) => sec.height(which, x, y),
              rr.pb.O,
              half,
            ))
              emit(OUT_R, l);
          if (board !== 'shortboard' || (label !== FEET[0]![0] && label !== FEET[3]![0])) continue;
          for (const which of ['deck', 'bottom'] as const)
            for (const order of [2, 1] as const) {
              const H: Height = (x, y) => sec.height(which, x, y);
              const F = fillOf(rr.ring.band, rr.pb.O, {
                which,
                gs: RING_LINES.gs,
                height: H,
                halfLength: half,
                ...(order === 2 ? {} : { study: { order } }),
              });
              emit(
                OUT_R,
                `  E6 ${which} fill, G${order} ties (median lam ${f(F.used[4]!, 3)}), ${label}:`,
              );
              for (const l of smear(F, H, xTip)) emit(OUT_R, l);
            }
        }
      expect(o.V).toBeGreaterThan(0);
    },
    3_600_000,
  );
});
