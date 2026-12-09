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
 * - `tailfold`: the Shortboard's bottom fill (and deck fill) with one constant lam (the median
 *   natural ratio, and the min and max for sensitivity) and with each column's own (the fallback,
 *   not adopted): fold scans, densest toward the tail, and the seam readings.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  boundaryContinuity,
  enclosedVolume,
  principalCurvatures,
  surfaceArea,
  surfaceDerivatives,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { RING_LINES, runRing } from './test-support/clean-ends';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { containFace, planLoopOf, polygonLoop } from './test-support/clean-contain';
import { FILL_BLEND, fillOf } from './test-support/clean-fills';
import type { Fill } from './test-support/clean-fills';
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
function foldBins(F: Fill, half: number, us: Float64Array): string[] {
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
      ['corner block reach', cz, Math.max(cz, reach)],
      ['rest of the blend', Math.max(cz, reach), FILL_BLEND],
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
