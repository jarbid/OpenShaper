// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: how far a fitted half net is from the kernel, on points the fit did not use, by
 * region, in both directions (docs/design/compile-study.md, stage 6).
 *
 * **Ground truth.** Where the kernel is analytic it is read analytically:
 *
 * - The panels are height fields defined at any (x, y) (`TrimMesh.panels`, held to the least
 *   thickness; the bottom with its relief at full value, as the mesh places it). Kernel to net:
 *   a dense plan grid inside the band edge, each point projected onto the net (closest point,
 *   `geom`'s projection, seeded from the nearest fit site). Net to kernel: net points at
 *   across positions the fit did not use, on the held-out samples' s, measured by the normal
 *   distance to the height field to first order, |dz| / sqrt(1 + |grad z|^2) (exact to the
 *   square of the distance times the curvature; the panels are extended past the band edge, so
 *   a net point a little outside it is measured on the panel's continuation).
 * - The rail strips are exact across at each built loop sample and linear between them, so
 *   only the held-out samples (the odd ones; the fit uses the even ones) are truth. Kernel to
 *   net: dense strip points projected onto the net. Net to kernel: the net's iso at the sample's
 *   s, measured in the sample's section plane (the plane of the loop normal and z) to the
 *   kernel's conics; the part along the loop is a slip of the parameter, not of the surface. The
 *   loop spacing (0.5 to 0.6 cm) bounds what can be resolved along the loop.
 *
 * **Regions.** Each point is put in the first that applies: the ends (within 5 cm of either
 * tip in x), near the band edge or the apex (within 3 mm of it, in plan for a panel point, in
 * 3D for a strip point), near the stringer (a panel point within 5 mm of it), near a rail key
 * (within 2 cm of a key's x), else the body.
 */
import { projectPointsToSurfaceInto, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { isoOf, RANGES } from './fit-layout';
import type { HalfLayout, Iso } from './fit-layout';
import type { Kernel } from './strip';

export const REGIONS = ['body', 'keys', 'band edge', 'apex', 'stringer', 'ends'] as const;
export type Region = (typeof REGIONS)[number];

/** cm: the ends, the seams' neighbourhood, the stringer's, a key's. */
/** cm: a projection farther than this is rechecked by brute force. */
const RECHECK = 0.02;

export const NEAR = { end: 5, seam: 0.3, stringer: 0.5, key: 2 } as const;

/** Count, max, 99th percentile and root mean square of a set of distances (cm). */
export interface Dev {
  readonly n: number;
  readonly max: number;
  readonly p99: number;
  readonly rms: number;
}

export function devOf(all: readonly number[]): Dev {
  const v = all.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return { n: 0, max: 0, p99: 0, rms: 0 };
  let sq = 0;
  for (const x of v) sq += x * x;
  return {
    n: v.length,
    max: v[v.length - 1]!,
    p99: v[Math.min(v.length - 1, Math.floor(0.99 * v.length))]!,
    rms: Math.sqrt(sq / v.length),
  };
}

export interface RegionStats {
  readonly kernelToNet: Readonly<Record<Region, Dev>>;
  readonly netToKernel: Readonly<Record<Region, Dev>>;
  /** Projections that did not converge (counted as far). */
  readonly failed: number;
  /** Projections a brute-force search improved on. */
  readonly rechecked: number;
  /** Where each direction's largest distance is: [distance, x, y, z] per region. */
  readonly worst: Readonly<Record<'kernelToNet' | 'netToKernel', Record<Region, number[]>>>;
}

export interface MeasureOptions {
  /** Plan grid step (cm) of the panels' kernel points. */
  readonly grid: number;
  /** Points across each strip side at a held-out sample. */
  readonly stripSteps: number;
  /** Net points across each range on a held-out iso. */
  readonly netSteps: number;
  /** Only points whose x passes are measured (both directions); default every point. */
  readonly keep?: (x: number) => boolean;
}

/** Distance from (px, py) to the segment a-b. */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const ex = bx - ax;
  const ey = by - ay;
  const ee = ex * ex + ey * ey;
  const f = ee > 0 ? Math.min(1, Math.max(0, ((px - ax) * ex + (py - ay) * ey) / ee)) : 0;
  return Math.hypot(px - ax - f * ex, py - ay - f * ey);
}

/** A band edge as a polyline in plan, closed along the stringer, with a cell index for distance. */
interface Edge {
  readonly pts: Float64Array;
  readonly inside: (x: number, y: number) => boolean;
  readonly dist: (x: number, y: number) => number;
}

function edgeOf(isos: readonly Iso[], which: 'deck' | 'tuck'): Edge {
  const pts = new Float64Array(2 * isos.length);
  isos.forEach((iso, j) => {
    pts[2 * j] = iso.section[which].qx;
    pts[2 * j + 1] = iso.section[which].qy;
  });
  const n = isos.length;
  return {
    pts,
    inside: (x, y) => {
      if (y < 0) return false;
      // even-odd over the polyline closed by the stringer (y = 0) between its ends
      let c = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = pts[2 * i]!;
        const yi = i === 0 || i === n - 1 ? Math.max(0, pts[2 * i + 1]!) : pts[2 * i + 1]!;
        const xj = pts[2 * j]!;
        const yj = j === 0 || j === n - 1 ? Math.max(0, pts[2 * j + 1]!) : pts[2 * j + 1]!;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    },
    dist: (x, y) => {
      let best = Infinity;
      for (let i = 0; i + 1 < n; i++) {
        best = Math.min(
          best,
          segDist(x, y, pts[2 * i]!, pts[2 * i + 1]!, pts[2 * i + 2]!, pts[2 * i + 3]!),
        );
      }
      return best;
    },
  };
}

/** Plan bucket grid over the fit sites of one range, for seeding projections. */
function seedIndex(
  points: Float64Array,
  uv: Float64Array,
  keep: (q: number) => boolean,
  cell: number,
): (x: number, y: number, z: number, out: Float64Array, o: number) => void {
  const cells = new Map<string, number[]>();
  const n = uv.length / 2;
  for (let q = 0; q < n; q++) {
    if (!keep(q)) continue;
    const key = `${Math.floor(points[3 * q]! / cell)},${Math.floor(points[3 * q + 1]! / cell)}`;
    let l = cells.get(key);
    if (l === undefined) cells.set(key, (l = []));
    l.push(q);
  }
  return (x, y, z, out, o) => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    let best = -1;
    let bd = Infinity;
    for (let r = 1; best < 0 && r < 64; r++) {
      for (let a = cx - r; a <= cx + r; a++) {
        for (let b = cy - r; b <= cy + r; b++) {
          for (const q of cells.get(`${a},${b}`) ?? []) {
            const d =
              (points[3 * q]! - x) ** 2 +
              (points[3 * q + 1]! - y) ** 2 +
              (points[3 * q + 2]! - z) ** 2;
            if (d < bd) {
              bd = d;
              best = q;
            }
          }
        }
      }
    }
    out[o] = uv[2 * Math.max(0, best)]!;
    out[o + 1] = uv[2 * Math.max(0, best) + 1]!;
  };
}

/** The kernel's two conics at sample `iso`, as polylines in its section plane (d along n, z). */
function sectionPolyline(k: Kernel, iso: Iso, steps: number): Float64Array {
  const out = new Float64Array(2 * (2 * steps + 1));
  const p = new Float64Array(3);
  let q = 0;
  // deck blend foot -> apex, then tuck apex -> foot
  for (let j = 0; j <= steps; j++) {
    k.strips.point(iso.place, iso.section, 0, j / steps, p);
    out[q++] = (p[0]! - iso.place.x) * iso.place.nx + (p[1]! - iso.place.y) * iso.place.ny;
    out[q++] = p[2]!;
  }
  for (let j = steps - 1; j >= 0; j--) {
    k.strips.point(iso.place, iso.section, 1, j / steps, p);
    out[q++] = (p[0]! - iso.place.x) * iso.place.nx + (p[1]! - iso.place.y) * iso.place.ny;
    out[q++] = p[2]!;
  }
  return out;
}

function polyDist(d: number, z: number, c: Float64Array): number {
  let best = Infinity;
  for (let j = 0; j + 3 < c.length; j += 2) {
    best = Math.min(best, segDist(d, z, c[j]!, c[j + 1]!, c[j + 2]!, c[j + 3]!));
  }
  return best;
}

const keysOf = (k: Kernel): number[] =>
  k.board.rails.plus
    .map((key) => key.x)
    .filter((x) => x > k.built.xiMin + 1e-6 && x < k.built.xiMax - 1e-6);

/**
 * The held-out deviation of net `S` (one half, the layout's) from kernel `k`, by region, both
 * directions. `fitPoints`/`fitUV` are the fit's data (seeds only). `held` are the held-out
 * samples.
 */
export function measureNet(
  layout: HalfLayout,
  k: Kernel,
  S: NurbsSurface,
  fitPoints: Float64Array,
  fitUV: Float64Array,
  held: readonly number[],
  opts: MeasureOptions,
): RegionStats {
  const keys = keysOf(k);
  const x0 = k.built.xiMin;
  const x1 = k.built.xiMax;
  const region = (x: number, band: boolean, apex: boolean, stringer: boolean): Region => {
    if (x < x0 + NEAR.end || x > x1 - NEAR.end) return 'ends';
    if (band) return 'band edge';
    if (apex) return 'apex';
    if (stringer) return 'stringer';
    if (keys.some((kx) => Math.abs(kx - x) < NEAR.key)) return 'keys';
    return 'body';
  };
  const k2n: Record<Region, number[]> = {
    body: [],
    keys: [],
    'band edge': [],
    apex: [],
    stringer: [],
    ends: [],
  };
  const n2k: Record<Region, number[]> = {
    body: [],
    keys: [],
    'band edge': [],
    apex: [],
    stringer: [],
    ends: [],
  };
  const allIsos = layout.samples.map((i) => isoOf(k, i));
  const edges = [edgeOf(allIsos, 'deck'), edgeOf(allIsos, 'tuck')] as const;
  const breaks = layout.breaks;
  const panels = k.mesh.panels;
  const g = new Float64Array(6);
  const lift = new Float64Array(3);
  const heightAt = (which: 0 | 1, x: number, y: number): { z: number; scale: number } => {
    panels.both!(x, y, g);
    let z = g[3 * which]!;
    let gx = g[3 * which + 1]!;
    let gy = g[3 * which + 2]!;
    if (which === 1 && panels.relief !== undefined) {
      panels.relief(x, y, lift);
      z += lift[0]!;
      gx += lift[1]!;
      gy += lift[2]!;
    }
    return { z, scale: 1 / Math.hypot(1, gx, gy) };
  };
  let failed = 0;
  let rechecked = 0;
  /**
   * A projection that reports more than `RECHECK` cm is checked by brute force over the whole
   * width of the net, 0.02 either side of its s, on a 41 x 801 grid: near a pole Newton can stop
   * on the wrong sheet. The smaller distance is kept.
   */
  const recheck = (P: Float64Array, uvOut: Float64Array, d: Float64Array): void => {
    const vEnd = breaks[4]!;
    for (let q = 0; q < d.length; q++) {
      if (!(d[q]! > RECHECK)) continue;
      const s0 = uvOut[2 * q]!;
      let best = d[q]!;
      for (let a = 0; a <= 40; a++) {
        const s = Math.min(1, Math.max(0, s0 - 0.02 + (0.04 * a) / 40));
        for (let b = 0; b <= 800; b++) {
          const p = surfacePoint(S, s, (vEnd * b) / 800);
          best = Math.min(
            best,
            Math.hypot(p.x - P[3 * q]!, p.y - P[3 * q + 1]!, p.z - P[3 * q + 2]!),
          );
        }
      }
      if (best < d[q]!) {
        d[q] = best;
        rechecked++;
      }
    }
  };
  const empty = (): Record<Region, number[]> =>
    Object.fromEntries(REGIONS.map((r) => [r, [0, 0, 0, 0]])) as Record<Region, number[]>;
  const worst = { kernelToNet: empty(), netToKernel: empty() };
  const note = (
    dir: 'kernelToNet' | 'netToKernel',
    g: Region,
    d: number,
    x: number,
    y: number,
    z: number,
  ): void => {
    if (d > worst[dir][g][0]!) worst[dir][g] = [d, x, y, z];
  };

  // --- kernel to net: panels on a plan grid ---------------------------------------------------
  for (const which of [0, 1] as const) {
    const edge = edges[which];
    const range = which === 0 ? 0 : 3;
    const seed = seedIndex(
      fitPoints,
      fitUV,
      (q) => {
        const v = fitUV[2 * q + 1]!;
        return v >= breaks[range]! - 1e-9 && v <= breaks[range + 1]! + 1e-9;
      },
      1,
    );
    const pts: number[] = [];
    const meta: Region[] = [];
    let ymax = 0;
    for (let j = 1; j < edge.pts.length; j += 2) ymax = Math.max(ymax, edge.pts[j]!);
    for (let x = x0 + opts.grid / 2; x < x1; x += opts.grid) {
      for (let y = opts.grid / 4; y < ymax; y += opts.grid / 2) {
        if (!edge.inside(x, y)) continue;
        if (opts.keep !== undefined && !opts.keep(x)) continue;
        const { z } = heightAt(which, x, y);
        pts.push(x, y, z);
        meta.push(region(x, edge.dist(x, y) < NEAR.seam, false, y < NEAR.stringer));
      }
    }
    const P = Float64Array.from(pts);
    const n = meta.length;
    const seeds = new Float64Array(2 * n);
    for (let q = 0; q < n; q++) seed(P[3 * q]!, P[3 * q + 1]!, P[3 * q + 2]!, seeds, 2 * q);
    const outUV = new Float64Array(2 * n);
    const outD = new Float64Array(n);
    failed += projectPointsToSurfaceInto(S, P, outUV, outD, { seeds });
    recheck(P, outUV, outD);
    for (let q = 0; q < n; q++) {
      k2n[meta[q]!].push(outD[q]!);
      note('kernelToNet', meta[q]!, outD[q]!, P[3 * q]!, P[3 * q + 1]!, P[3 * q + 2]!);
    }
  }

  // --- kernel to net: strips at held-out samples -----------------------------------------------
  {
    const pts: number[] = [];
    const meta: Region[] = [];
    const seeds: number[] = [];
    const p = new Float64Array(3);
    for (const i of held) {
      const iso = isoOf(k, i);
      const s = layout.sOf.get(i)!;
      const ends = [iso.section.deck, iso.section.tuck] as const;
      for (const side of [0, 1] as const) {
        for (let j = 0; j <= opts.stripSteps; j++) {
          const t = j / opts.stripSteps;
          k.strips.point(iso.place, iso.section, side, t, p);
          if (opts.keep !== undefined && !opts.keep(p[0]!)) continue;
          pts.push(p[0]!, p[1]!, p[2]!);
          const foot = ends[side];
          const nearBand = Math.hypot(p[0]! - foot.qx, p[1]! - foot.qy, p[2]! - foot.z) < NEAR.seam;
          const nearApex =
            Math.hypot(p[0]! - iso.place.x, p[1]! - iso.place.y, p[2]! - iso.section.apex) <
            NEAR.seam;
          meta.push(region(p[0]!, nearBand, nearApex, false));
          const v =
            side === 0
              ? breaks[1]! + t * layout.widths[1]!
              : breaks[2]! + (1 - t) * layout.widths[2]!;
          seeds.push(s, v);
        }
      }
    }
    const P = Float64Array.from(pts);
    const n = meta.length;
    const outUV = new Float64Array(2 * n);
    const outD = new Float64Array(n);
    failed += projectPointsToSurfaceInto(S, P, outUV, outD, { seeds: Float64Array.from(seeds) });
    recheck(P, outUV, outD);
    for (let q = 0; q < n; q++) {
      k2n[meta[q]!].push(outD[q]!);
      note('kernelToNet', meta[q]!, outD[q]!, P[3 * q]!, P[3 * q + 1]!, P[3 * q + 2]!);
    }
  }

  // --- net to kernel: held-out isos -------------------------------------------------------------
  for (const i of held) {
    const iso = isoOf(k, i);
    const s = layout.sOf.get(i)!;
    // the panels are measured half way to the next sample: the fit may hold panel data at
    // every sample, the strips only at the even ones
    const next = layout.sOf.get(i + 1);
    const sPanel = next === undefined ? s : 0.5 * (s + next);
    const poly = sectionPolyline(k, iso, 200);
    for (let r = 0; r < RANGES; r++) {
      for (let j = 0; j <= opts.netSteps; j++) {
        // across positions between the fit's own (offset by half a step)
        const f = Math.min(1, (j + 0.5) / (opts.netSteps + 1));
        const v = breaks[r]! + f * layout.widths[r]!;
        const P = surfacePoint(S, r === 0 || r === 3 ? sPanel : s, v);
        if (opts.keep !== undefined && !opts.keep(P.x)) continue;
        let d: number;
        let nearBand: boolean;
        let nearApex = false;
        let nearStringer = false;
        if (r === 0 || r === 3) {
          const which = r === 0 ? 0 : 1;
          const h = heightAt(which, P.x, P.y);
          d = Math.abs(P.z - h.z) * h.scale;
          nearBand = edges[which].dist(P.x, P.y) < NEAR.seam;
          nearStringer = P.y < NEAR.stringer;
        } else {
          const dd = (P.x - iso.place.x) * iso.place.nx + (P.y - iso.place.y) * iso.place.ny;
          d = polyDist(dd, P.z, poly);
          const foot = r === 1 ? iso.section.deck : iso.section.tuck;
          nearBand = Math.hypot(P.x - foot.qx, P.y - foot.qy, P.z - foot.z) < NEAR.seam;
          nearApex =
            Math.hypot(P.x - iso.place.x, P.y - iso.place.y, P.z - iso.section.apex) < NEAR.seam;
        }
        const g = region(P.x, nearBand, nearApex, nearStringer);
        n2k[g].push(d);
        note('netToKernel', g, d, P.x, P.y, P.z);
      }
    }
  }
  const out = (m: Record<Region, number[]>): Record<Region, Dev> =>
    Object.fromEntries(REGIONS.map((r) => [r, devOf(m[r])])) as Record<Region, Dev>;
  return { kernelToNet: out(k2n), netToKernel: out(n2k), failed, rechecked, worst };
}
