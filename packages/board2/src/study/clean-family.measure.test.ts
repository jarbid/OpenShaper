// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The round-tail family (docs/design/clean-ends.md, sections 9 to 11): the ring and the heights-only
 * fills at the stage-1b defaults (the smooth stringer, the refined U, FILL_BLEND, the device ring),
 * run unchanged and untuned on boards other than the Shortboard, and the Shortboard's gate table
 * (clean-heights.measure.test.ts, part `vizfills`) read off each. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_FAMILY='["funboard","longboard","mirror"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-family.measure.test.ts
 *
 * Per board: its facts first (length, width, tail and nose type, the ring's stretch kinds). A board
 * with a notch, or one that is not a mirror board, is skipped (notched tails have their own probe;
 * the ring joins mirrored halves). A ring or fill refusal (an exception) is recorded as data. Per fill
 * (deck, bottom) the rows are the Shortboard's judged rows against CLEAN_BUDGET, plus the reported
 * ones. An unmet row is reported, never failed: the test fails only if a board leaves no record.
 *
 * Output (in COMPILE_OUT): family.md (facts, a table per board, the judged rows by board), family.json,
 * family-facts.txt, family-lines.txt (the against-the-authored-panel reports per fill). The helpers below are copies of clean-heights.measure.test.ts's, kept apart so that
 * file is untouched.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  boundaryContinuity,
  curveLength,
  curvePoint,
  surfaceDerivatives,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { beforeAll, describe, expect, it } from 'vitest';
import { studyBoard } from './test-support/boards';
import { kernelOf } from './test-support/strip';
import { RING_LINES, halfLoopOf, runRing, stretchesOf } from './test-support/clean-ends';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { containFace, planLoopOf } from './test-support/clean-contain';
import { FILL_BLEND, fillCorners } from './test-support/clean-fills';
import { heightsOf } from './test-support/clean-heights';
import type { Heights, HeightsOptions } from './test-support/clean-heights';
import { sectionOf } from './test-support/clean-native';
import { mirrored } from './test-support/clean-patches';
import { foldScan } from './test-support/clean-tips';
import { TRIM } from '../params';
import { lawsFromKeys, railsAlong } from '../trim/keys';
import { buildLoop } from '../trim/loop';
import { loopDefOf } from '../trim/outline';
import { buildTrimMesh } from '../trim/solid';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const OUT = process.env.COMPILE_OUT;
const NAMES = JSON.parse(
  process.env.CLEAN_FAMILY ?? '["funboard","longboard","mirror"]',
) as string[];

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

type Height = (x: number, y: number) => number;

/** The authored panel's gradient at the stringer (x, 0+): h_x central, h_y one-sided with a Richardson step. */
const lawGradient =
  (H: Height) =>
  (x: number): readonly [number, number] => {
    const e = LAW_DY;
    const d = (h: number): number => (H(x, h) - H(x, 0)) / h;
    return [(H(x + e, 0) - H(x - e, 0)) / (2 * e), 2 * d(e / 2) - d(e)];
  };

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

// ---------------------------------------------------------------------------------------------
// The round-tail family
// ---------------------------------------------------------------------------------------------

/** The authored heights' finite-difference step at the stringer (as clean-heights.measure.test.ts). */
const LAW_DY = 1e-4;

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

/** The authored crease across the stringer at x: the angle between the panel's normals at (x, 0+) and (x, 0-). */
const creaseAt = (g: readonly [number, number]): number =>
  lineAngle([-g[0], -g[1], 1], [-g[0], g[1], 1]);
/** The device ring (as clean-heights.measure.test.ts's DEVICE). */
const DEVICE = { footTie: 'g1', footTangent: true } as const;
/** The finest of round 5's view meshes, whose rays read the thickness beside the authored panels. */
const MESH = 8;
const g1 = CLEAN_BUDGET.g1Degrees;
const msgOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

interface GateRow {
  readonly name: string;
  readonly value: string;
  readonly budget: string;
  /** null: reported, not judged. */
  readonly met: boolean | null;
}

interface Facts {
  readonly name: string;
  readonly title: string;
  readonly symmetry: string;
  readonly features: number;
  readonly length: number;
  readonly width: number;
  readonly tail: string;
  readonly nose: string;
  readonly kinds: string;
  readonly keep: boolean;
  readonly why: string;
}

interface BoardRecord {
  readonly name: string;
  readonly facts: Facts | null;
  readonly status: 'measured' | 'skipped' | 'refused';
  /** Why skipped, or the refusal's message verbatim. */
  readonly message: string;
  readonly rows: GateRow[];
}

const RECORDS: BoardRecord[] = [];

/** What the board is: its size, ends and the ring's stretches, and whether this study keeps it. */
function factsOf(name: string): Facts {
  const board = studyBoard(name);
  const half = halfLoopOf(board);
  const d = half.dense;
  let length = 0;
  let width = 0;
  for (let j = 0; j < d.x.length; j++) {
    length = Math.max(length, d.x[j]!);
    width = Math.max(width, 2 * d.y[j]!);
  }
  const widthAt = (x0: number): number => {
    let w = 0;
    for (let j = 1; j < d.x.length; j++) {
      const [xa, xb] = [d.x[j - 1]!, d.x[j]!];
      if ((xa - x0) * (xb - x0) <= 0 && xa !== xb)
        w = Math.max(w, d.y[j - 1]! + ((x0 - xa) / (xb - xa)) * (d.y[j]! - d.y[j - 1]!));
    }
    return w;
  };
  const stretches = stretchesOf(half);
  const kinds = stretches.map((s) => s.kind);
  const knots = board.outline.plus.knots;
  const first = knots[0]!;
  const last = knots[knots.length - 1]!;
  const notched = first.p[0] > 0 || kinds.includes('wall') || kinds.includes('crotch');
  const tail = notched
    ? `notched (first knot at x ${f(first.p[0], 2)}; stretches ${kinds.join(', ')})`
    : first.smooth === false
      ? `corner tail (tail knot not smooth, corners.tail radius ${board.corners.tail} cm; half width ${f(widthAt(1), 2)} at 1 cm, ${f(widthAt(5), 2)} at 5 cm)`
      : `round tail (smooth tail knot; half width ${f(widthAt(1), 2)} at 1 cm, ${f(widthAt(5), 2)} at 5 cm)`;
  const nose =
    last.smooth === false
      ? `blunt nose (nose knot not smooth, corners.nose radius ${board.corners.nose} cm; half width ${f(widthAt(length - 1), 2)} at 1 cm, ${f(widthAt(length - 5), 2)} at 5 cm from the tip)`
      : `round nose (smooth nose knot; half width ${f(widthAt(length - 1), 2)} at 1 cm, ${f(widthAt(length - 5), 2)} at 5 cm from the tip)`;
  const mirror = board.symmetry === 'mirror';
  return {
    name,
    title: board.meta.name,
    symmetry: board.symmetry,
    features: board.features.length,
    length,
    width,
    tail,
    nose,
    kinds: stretches.map((s) => `${s.kind} [${f(s.s0, 3)}, ${f(s.s1, 3)}]`).join(', '),
    keep: !notched && mirror,
    why: notched
      ? 'notched tail'
      : mirror
        ? ''
        : 'not a mirror board (the ring joins mirrored halves)',
  };
}

const factsLine = (a: Facts): string =>
  `${a.name} ("${a.title}"): symmetry ${a.symmetry}, ${a.features} bottom features, length ${f(a.length, 2)} cm, width ${f(a.width, 2)} cm; tail: ${a.tail}; nose: ${a.nose}; ring stretches (nose to tail, in s of the half outline): ${a.kinds}; ${a.keep ? 'KEPT' : `SKIPPED (${a.why})`}`;

/** The ring and the heights-only fills on one board; `rows` fills as it goes, so an exception keeps what was read. */
function measure(name: string, rows: GateRow[]): void {
  const row = (n: string, value: string, budget: string, met: boolean | null): void => {
    rows.push({ name: n, value, budget, met });
  };
  // a measurement that throws is data: its row says so, the others go on
  const attempt = (label: string, fn: () => void): void => {
    try {
      fn();
    } catch (e) {
      row(label, `EXCEPTION: ${msgOf(e)}`, '-', null);
    }
  };
  const board = studyBoard(name);
  const rr = runRing({ board: name, ...RING_LINES, contours: 'lines', ...DEVICE });
  row(
    'ring build: native + ring (ms)',
    `${f(rr.ms.native, 0)} + ${f(rr.ms.ring, 0)}`,
    'reported',
    null,
  );
  const to = Math.max(...rr.half.dense.x);
  const sec = sectionOf(board, 0, to);
  const half = curveLength(rr.pb.O).value;
  const loop = planLoopOf(board);
  const band = rr.ring.band;
  row(
    'ring band controls u x v (the fills start from this u)',
    `${band.u.count} x ${band.v.count}`,
    'reported',
    null,
  );
  const heightOf =
    (which: 'deck' | 'bottom'): Height =>
    (x, y) =>
      sec.height(which, x, y);
  const base = (which: 'deck' | 'bottom'): HeightsOptions => ({
    which,
    gs: RING_LINES.gs,
    height: heightOf(which),
    halfLength: half,
    across: lawGradient(heightOf(which)),
  });
  attempt('fill corners', () => {
    const [sN, sT] = fillCorners(rr.pb.O);
    const pN = curvePoint(rr.pb.O, sN);
    const pT = curvePoint(rr.pb.O, sT);
    row(
      'fill corners (fillCorners): tail corner x, y; nose corner x, y (cm); the nose corner from the tip; s nose / s tail; half outline',
      `tail ${f(pT.x, 3)}, ${f(pT.y, 3)}; nose ${f(pN.x, 3)}, ${f(pN.y, 3)}; ${f(to - pN.x, 3)} cm from the tip; s ${f(sN, 4)} / ${f(sT, 4)}; ${f(half, 2)} cm`,
      'reported',
      null,
    );
  });
  const fills: Heights[] = [];
  for (const which of ['deck', 'bottom'] as const)
    attempt(`${which} fill`, () => {
      fills.push(heightsOf(band, rr.pb.O, base(which)));
    });
  const seamCache = new Map<Heights, Seam[]>();
  const seamsFor = (F: Heights): Seam[] => {
    let s = seamCache.get(F);
    if (s === undefined) seamCache.set(F, (s = seamsOf(F)));
    return s;
  };
  for (const F of fills) {
    const w = F.which;
    attempt(`${w} folds and containment`, () => {
      const n = foldsOf(F, half).outside;
      row(`${w} folds (flips + plan-wrong), corner zones included`, `${n}`, '0', n === 0);
      const c = containFace(w, F.surface, loop, 400, 120).outside;
      row(`${w} containment, samples outside`, `${c}`, '0', c === 0);
    });
    attempt(`${w} seams`, () => {
      const seams = seamsFor(F);
      const g0 = Math.max(...seams.map((s) => s.gap));
      row(`${w} G0 along the foot, four seams (cm)`, e2(g0), '1e-9', g0 <= 1e-9);
      for (const [k, side] of [
        [0, '+'],
        [1, '-'],
      ] as const)
        for (const [e, end] of [
          [0, 'nose'],
          [1, 'tail'],
        ] as const) {
          const a = seams[k]!.ends[e]!.out;
          row(
            `${w} side-seam G1 outside cornerZone, ${end} ${side} (deg)`,
            Number.isNaN(a) ? 'not read (wholly inside cornerZone)' : e2(a),
            `${g1}`,
            Number.isNaN(a) ? null : a <= g1,
          );
        }
      row(
        `${w} side-seam G1 over ${g1} deg out to (cm from the corner): nose + / tail + / nose - / tail -`,
        [seams[0]!.ends[0]!, seams[0]!.ends[1]!, seams[1]!.ends[0]!, seams[1]!.ends[1]!]
          .map((x) => f(x.reach, 2))
          .join(' / '),
        'reported',
        null,
      );
      row(
        `${w} side-seam G1 max, corner zones included, plus / minus (deg)`,
        `${e2(seams[0]!.max)} / ${e2(seams[1]!.max)}`,
        'reported',
        null,
      );
      {
        const S = seams[0]!;
        const bins = [1, 3, 6, 12, 25, 50, Infinity];
        const byBin = (end: number): string =>
          bins
            .slice(0, -1)
            .map((lo, b) => {
              let m = -1;
              for (let i = 0; i < S.dist.length; i++)
                if (S.end[i] === end && S.dist[i]! >= lo && S.dist[i]! < bins[b + 1]!)
                  m = Math.max(m, S.profile.normalAngle[i]! * DEG);
              return m < 0 ? '-' : e2(m);
            })
            .join(' / ');
        row(
          `${w} side-seam G1 by distance from the corner, plus side (deg); bins 1-3 / 3-6 / 6-12 / 12-25 / 25-50 / 50+ cm`,
          `nose ${byBin(0)}; tail ${byBin(1)}`,
          'reported',
          null,
        );
      }
      for (const [k, end] of [
        [2, 'nose'],
        [3, 'tail'],
      ] as const) {
        const a = seams[k]!.out;
        row(
          `${w} ${end} end-seam G1 outside cornerZone (deg)`,
          Number.isNaN(a) ? 'not read (wholly inside cornerZone)' : e2(a),
          'reported',
          null,
        );
      }
      const cs = cornersOf(F);
      for (const S of seams) {
        if (S.name.startsWith('w=1')) continue;
        let top = -1;
        const kk = S.profile.curvatureMismatch;
        for (let i = 0; i < kk.length; i++)
          if (S.dist[i]! >= CLEAN_BUDGET.cornerZone && (top < 0 || kk[i]! > kk[top]!)) top = i;
        if (top < 0) {
          row(
            `${w} curvature jump peak outside cornerZone, ${S.name} (/cm)`,
            'wholly inside cornerZone',
            'reported',
            null,
          );
          continue;
        }
        const t = S.profile.t[top]!;
        const [u, v] = S.name.startsWith('w=')
          ? [t, 0]
          : [S.name.includes('nose') ? F.sN : F.sT, t];
        const q = surfacePoint(F.surface, u, v);
        const [nc, tc] = [0, 1].map((e) =>
          Math.min(
            ...cs.filter((_, j) => j % 2 === e).map(([x, y]) => Math.hypot(q.x - x, q.y - y)),
          ),
        );
        row(
          `${w} curvature jump peak outside cornerZone, ${S.name} (/cm)`,
          `${e2(kk[top]!)} at x ${f(q.x, 2)} y ${f(q.y, 2)}; ${f(nc!, 2)} cm from the nose corner, ${f(tc!, 2)} cm from the tail corner`,
          'reported',
          null,
        );
      }
    });
    attempt(`${w} stringer`, () => {
      let m = 0;
      for (const u of uGrid(F.sN, F.sT)) {
        if (Math.min(u - F.sN, F.sT - u) * half < CLEAN_BUDGET.cornerZone) continue;
        m = Math.max(
          m,
          angleOf(normalOf(F.surface, u, 0.5, 'left'), normalOf(F.surface, u, 0.5, 'right')),
        );
      }
      row(`${w} stringer G1, kink outside the corner zones (deg)`, e2(m), `${g1}`, m <= g1);
      const grad = lawGradient(heightOf(w));
      let [cMax, cAt] = [0, 0];
      for (const u of uGrid(F.sN, F.sT, 800)) {
        if (Math.min(u - F.sN, F.sT - u) * half < CLEAN_BUDGET.cornerZone) continue;
        const x = surfacePoint(F.surface, u, 0.5).x;
        const c = creaseAt(grad(x));
        if (c > cMax) [cMax, cAt] = [c, x];
      }
      row(
        `${w} the authored crease across the stringer, largest outside the corner zones (deg)`,
        `${e2(cMax)} at x ${f(cAt, 2)}`,
        'reported',
        null,
      );
    });
    attempt(`${w} against the authored panel`, () => {
      const A = againstAuthored(F, heightOf(w), to, half);
      for (const l of A.lines) emit('family-lines.txt', `${name} ${w}:${l}`);
      row(
        `${w} body against the authored panel (cm)`,
        `${e2(A.body)} at ${A.lines[1]!.replace(/^.* cm at /, '')}`,
        `${CLEAN_BUDGET.curveFit}`,
        Math.abs(A.body) <= CLEAN_BUDGET.curveFit,
      );
      const xb = Number(/ at x (-?[\d.]+)/.exec(A.lines[1]!)?.[1]);
      row(
        `${w} the authored crease across the stringer at the body miss's x (deg)`,
        Number.isFinite(xb)
          ? `${e2(creaseAt(lawGradient(heightOf(w))(xb)))} at x ${f(xb, 2)}`
          : 'n/a',
        'reported',
        null,
      );
      // where the misses start: the fill's own edges (G0 with the ring) against the authored panel
      const H = heightOf(w);
      const worstAlong = (pts: [number, number][]): string => {
        let [m, at] = [0, ''];
        for (const [u, v] of pts) {
          const q = surfacePoint(F.surface, u, v);
          const e = q.z - H(q.x, q.y);
          if (Math.abs(e) > Math.abs(m)) [m, at] = [e, `x ${f(q.x, 2)} y ${f(q.y, 2)}`];
        }
        return `${e2(m)} at ${at}`;
      };
      const across = Array.from({ length: 401 }, (_, j) => j / 400);
      const along = Array.from(uGrid(F.sN, F.sT, 800))
        .filter((u) => Math.min(u - F.sN, F.sT - u) * half >= CLEAN_BUDGET.cornerZone)
        .map((u): [number, number] => [u, 0]);
      row(
        `${w} the fill's edges less the authored panel (cm): tail edge / nose edge / side foot outside cornerZone`,
        `${worstAlong(across.map((v): [number, number] => [F.sT, v]))} / ${worstAlong(across.map((v): [number, number] => [F.sN, v]))} / ${worstAlong(along)}`,
        'reported',
        null,
      );
      for (const zone of ['tail', 'nose'] as const) {
        const zs = A.stations.filter((x) => x.name.startsWith(zone));
        const worst = zs.reduce((m, x) => (Math.abs(x.max) > Math.abs(m.max) ? x : m), zs[0]!);
        row(
          `${w} E6 ${zone} stations, largest abs(fill - authored) within 3 cm of the edge, corner zones included (cm)`,
          `${e2(worst.max)} (${worst.name})`,
          `${CLEAN_BUDGET.endThickness}`,
          Math.abs(worst.max) <= CLEAN_BUDGET.endThickness,
        );
      }
      const tip = A.stations.find((x) => x.name === 'nose tip - 0.5')!;
      row(
        `${w} E6 nose tip - 0.5 (cm)`,
        e2(tip.max),
        `${CLEAN_BUDGET.endThickness}`,
        Math.abs(tip.max) <= CLEAN_BUDGET.endThickness,
      );
    });
    row(
      `${w} fill build: time (ms); controls nu x nv`,
      `${f(F.ms, 0)} ms; ${F.surface.u.count} x ${F.surface.v.count}`,
      'reported',
      null,
    );
  }

  const deck = fills.find((F) => F.which === 'deck');
  const bottom = fills.find((F) => F.which === 'bottom');
  if (deck === undefined || bottom === undefined) {
    row('solid closure and thickness', 'not read: a fill was refused (above)', '-', null);
    return;
  }
  attempt('solid closure', () => {
    let least = Infinity;
    for (const u of uGrid(deck.sN, deck.sT, 400))
      for (let j = 1; j < 20; j++) {
        const v = (0.5 * j) / 20;
        least = Math.min(
          least,
          surfacePoint(deck.surface, u, v).z - surfacePoint(bottom.surface, u, v).z,
        );
      }
    const shared = deck.sN === bottom.sN && deck.sT === bottom.sT;
    const g0 = [deck, bottom].every((F) => Math.max(...seamsFor(F).map((s) => s.gap)) <= 1e-9);
    row(
      'solid closure: the fills share the ring corners, every seam G0, deck over bottom (least deck - bottom inside, cm)',
      `${shared ? 'corners shared' : 'CORNERS DIFFER'}; ${e2(least)}`,
      'shared, > 0',
      shared && least > 0 && g0,
    );
  });
  attempt('thickness', () => {
    const zDeck = heightOver(deck.surface, [deck.sN, deck.sT, 0, 0.5]);
    const zBottom = heightOver(bottom.surface, [bottom.sN, bottom.sT, 0, 0.5]);
    const zRingTop = heightOver(band, [0, 1, 1, 2], 2000, 40);
    const zRingBottom = heightOver(band, [0, 1, 2, 3], 2000, 40);
    // today's mesh at 1/MESH of its face size: its rays, read beside the authored panels
    const t0 = performance.now();
    const rays = (() => {
      try {
        const K = kernelOf(board, false);
        const plus = railsAlong(board.rails.plus);
        const minus = board.rails.minus !== undefined ? railsAlong(board.rails.minus) : plus;
        const l = buildLoop(loopDefOf(board.outline, board.corners), {
          spacingMax: TRIM.spacingMax / MESH,
        });
        const fine = buildTrimMesh(
          l,
          lawsFromKeys(l, plus, minus),
          K.built.panels,
          TRIM.viewGrid / MESH,
          { deckRows: TRIM.deckRows * MESH, tuckRows: TRIM.tuckRows * MESH },
        );
        return rayCaster(fine.positions, fine.indices);
      } catch (e) {
        row(`thickness: the 1/${MESH} mesh's rays`, `EXCEPTION: ${msgOf(e)}`, '-', null);
        return null;
      }
    })();
    row(
      `thickness: the 1/${MESH} mesh built, rays ready (ms)`,
      rays === null ? 'not built' : f(performance.now() - t0, 0),
      'reported',
      null,
    );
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
      let wd = 0;
      for (let j = 1; j < d.x.length; j++) {
        const [xa, xb] = [d.x[j - 1]!, d.x[j]!];
        if ((xa - x0) * (xb - x0) <= 0 && xa !== xb)
          wd = Math.max(wd, d.y[j - 1]! + ((x0 - xa) / (xb - xa)) * (d.y[j]! - d.y[j - 1]!));
      }
      return wd;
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
        const t = rays === null ? null : rays(x, y);
        if (t !== null && Math.abs(o.t - (t.top - t.bottom)) > Math.abs(r))
          r = o.t - (t.top - t.bottom);
      }
      return { a, r, n };
    };
    const text = (t: { a: number; r: number; n: number }): string =>
      t.n === 0
        ? 'no point'
        : `${e2(t.a)} (${t.n} points; ours less the rays ${rays === null ? 'n/a' : e2(t.r)})`;
    const judge = (t: { a: number; n: number }): boolean | null =>
      t.n === 0 ? null : Math.abs(t.a) <= budgetT;
    for (const dx of [0.1, 0.5, 1, 2, 3]) {
      const x = xTail + dx;
      const wd = widthAt(x);
      const pts = Array.from({ length: 61 }, (_, k): [number, number] => [
        x,
        ((wd - 0.1) * k) / 60,
      ]);
      const both = readAt(pts, false);
      row(
        `thickness less the authored panels, tail x ${dx}, inside both fills (cm)`,
        text(both),
        `${budgetT}`,
        judge(both),
      );
      const ring = readAt(pts, true);
      row(
        `thickness less the authored panels, tail x ${dx}, ring only (cm)`,
        text(ring),
        `${budgetT}`,
        judge(ring),
      );
    }
    const pts: [number, number][] = [];
    for (let j = 1; j < d.x.length - 1; j++) {
      if (d.x[j]! > xTail + 3) continue;
      const tx = d.x[j + 1]! - d.x[j - 1]!;
      const ty = d.y[j + 1]! - d.y[j - 1]!;
      const l = Math.hypot(tx, ty);
      pts.push([d.x[j]! - (0.1 * ty) / l, d.y[j]! + (0.1 * tx) / l]);
    }
    const both = readAt(pts, false);
    row(
      'thickness less the authored panels, 1 mm in along the tail, inside both fills (cm)',
      text(both),
      `${budgetT}`,
      judge(both),
    );
    const ring = readAt(pts, true);
    row(
      'thickness less the authored panels, 1 mm in along the tail, ring only (cm)',
      text(ring),
      `${budgetT}`,
      judge(ring),
    );
  });
}

const cellOf = (r: GateRow | undefined): string =>
  r === undefined ? '-' : r.met === null ? r.value : `${r.value} ${r.met ? '(met)' : '(NOT met)'}`;

const tableOf = (rows: readonly GateRow[]): string[] => [
  '| Row | Value | Budget | Met |',
  '| --- | --- | --- | --- |',
  ...rows.map(
    (r) =>
      `| ${r.name} | ${r.value} | ${r.budget} | ${r.met === null ? 'reported' : r.met ? 'met' : '**NOT met**'} |`,
  ),
];

/**
 * The Shortboard's gate table (clean-heights.measure.test.ts, part `vizfills`) in its own grouping:
 * the combined rows count once (folds, containment, G0, the stringer), the side-seam G1 is the plus
 * side's four ends, the thickness is read inside both fills at x 0.1 to 3 and 1 mm in, and ring only
 * at x 0.1 and 1 mm in. This table's minus-side ends and its ring-only readings at x 0.5 to 3 are extras.
 */
function vizGroups(rows: readonly GateRow[]): { name: string; met: boolean | null }[] {
  const sides = ['deck', 'bottom'] as const;
  const groups: [string, RegExp][] = [
    ['folds', /folds/],
    ['containment', /containment/],
    ['G0', /G0 along the foot/],
    ['closure', /solid closure/],
    ...sides.flatMap((w): [string, RegExp][] => [
      [`${w} G1 nose +`, new RegExp(`^${w} side-seam G1 outside cornerZone, nose \\+`)],
      [`${w} G1 tail +`, new RegExp(`^${w} side-seam G1 outside cornerZone, tail \\+`)],
    ]),
    ['stringer', /stringer G1/],
    ['deck body', /^deck body/],
    ['bottom body', /^bottom body/],
    ...sides.flatMap((w): [string, RegExp][] => [
      [`${w} E6 tail`, new RegExp(`^${w} E6 tail`)],
      [`${w} E6 nose`, new RegExp(`^${w} E6 nose stations`)],
      [`${w} E6 nose tip`, new RegExp(`^${w} E6 nose tip`)],
    ]),
    ...[0.1, 0.5, 1, 2, 3].map((x): [string, RegExp] => [
      `thickness x ${x}`,
      new RegExp(`tail x ${x}, inside both fills`),
    ]),
    ['thickness 1 mm', /1 mm in along the tail, inside both fills/],
    ['ring only x 0.1', /tail x 0\.1, ring only/],
    ['ring only 1 mm', /1 mm in along the tail, ring only/],
  ];
  return groups.map(([name, re]) => {
    const judged = rows.filter((r) => re.test(r.name) && r.met !== null);
    return { name, met: judged.length === 0 ? null : judged.every((r) => r.met === true) };
  });
}

function render(): string {
  const out: string[] = ['# The round-tail family', ''];
  for (const r of RECORDS) {
    const judged = r.rows.filter((x) => x.met !== null);
    const unmet = judged.filter((x) => x.met === false).map((x) => x.name);
    out.push(`## ${r.name}: ${r.status}${r.message === '' ? '' : ` (${r.message})`}`, '');
    if (r.facts !== null) out.push(factsLine(r.facts), '');
    if (r.rows.length > 0) {
      const vg = vizGroups(r.rows).filter((g) => g.met !== null);
      const vgUnmet = vg.filter((g) => g.met === false).map((g) => g.name);
      out.push(
        `Judged rows met: ${judged.length - unmet.length} of ${judged.length}; not met: ${unmet.join('; ') || 'none'}`,
        `In the Shortboard table's own grouping (vizfills): met ${vg.length - vgUnmet.length} of ${vg.length}; not met: ${vgUnmet.join('; ') || 'none'}`,
        '',
        ...tableOf(r.rows),
        '',
      );
    }
  }
  const read = RECORDS.filter((r) => r.rows.length > 0);
  const names: string[] = [];
  for (const r of read)
    for (const x of r.rows) if (x.met !== null && !names.includes(x.name)) names.push(x.name);
  out.push(
    '## Judged rows by board',
    '',
    `| Row | ${read.map((r) => r.name).join(' | ')} |`,
    `| --- |${read.map(() => ' --- |').join('')}`,
    ...names.map(
      (n) => `| ${n} | ${read.map((r) => cellOf(r.rows.find((x) => x.name === n))).join(' | ')} |`,
    ),
    '',
  );
  return out.join('\n');
}

function writeOutputs(): void {
  if (OUT === undefined) {
    console.log(render());
    return;
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'family.md'), render());
  writeFileSync(join(OUT, 'family.json'), JSON.stringify(RECORDS, null, 1));
}

study('the round-tail family: the ring and the heights-only fills at the defaults', () => {
  beforeAll(() => {
    if (OUT === undefined) return;
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'family-facts.txt'), '');
    writeFileSync(join(OUT, 'family-lines.txt'), '');
  });
  for (const name of NAMES)
    it(`${name}: facts, then the ring and both fills`, () => {
      const rows: GateRow[] = [];
      let facts: Facts | null = null;
      let rec: BoardRecord;
      try {
        facts = factsOf(name);
        emit('family-facts.txt', factsLine(facts));
        if (!facts.keep) rec = { name, facts, status: 'skipped', message: facts.why, rows };
        else {
          measure(name, rows);
          rec = { name, facts, status: 'measured', message: '', rows };
        }
      } catch (e) {
        // a refusal is data: its message, verbatim, and the rows read before it
        emit('family-facts.txt', `${name}: REFUSED: ${msgOf(e)}`);
        rec = { name, facts, status: 'refused', message: msgOf(e), rows };
      }
      RECORDS.push(rec);
      writeOutputs();
      expect(RECORDS.some((r) => r.name === name)).toBe(true);
    }, 3_600_000);
});
