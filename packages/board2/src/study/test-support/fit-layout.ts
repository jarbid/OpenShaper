// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: where a least-squares net of one half of a mirror board takes its data from the
 * kernel (docs/design/compile-study.md, stage 6).
 *
 * The net is one tensor-product surface H(s, v) per half. `s` runs along the half of the outline
 * loop, from the nose's crossing of the stringer (s = 0) to the tail's (s = 1), by the loop's own
 * arc length: the loop is regular at both tips, so no edge of the net has the square-root speed
 * that x has there. `v` runs across in four ranges, each one engine patch:
 *
 *   0  deck panel   stringer -> deck band edge     (the panel's iso at the band edge's x)
 *   1  deck blend   deck band edge -> apex         (the kernel's conic, its t from 0 to 1)
 *   2  tuck         apex -> bottom band edge        (the tuck's conic, t from 1 to 0)
 *   3  bottom panel bottom band edge -> stringer
 *
 * so the band edges and the apex are knot lines of the net, shared by the patches either side by
 * construction. A panel's iso pairs the band edge with the stringer point at the same x; that is
 * defined while the band edge's x is monotone along the half (checked by {@link footMonotone}).
 *
 * **Sites.** The data are placed at fixed sites: a loop sample `i` and, per range, a fixed
 * across position `tau` in [0, 1]. A site's kernel point is computed from its *native* across
 * parameter (the y-fraction of a panel's iso, the conic's t), which is frozen with the layout,
 * so an edit re-evaluates the kernel at the same native parameters and changes only the data,
 * never the parameters (the fit's matrix stays the same).
 *
 * **Matched speeds.** A net that is C1 or C2 across a knot line can only follow data whose
 * parameter speed is the same on both sides. Each range's width in v is the median of its arc
 * length across over the half, so the natural speed L / w is near 1; within a range, at each
 * sample, a quintic map from tau to the arc-length fraction phi takes the harmonic mean of the
 * two natural speeds at each seam and has zero second derivative at both ends, so the parameter
 * is C1 with no tangential acceleration at every seam and the data are as C2 as the geometry.
 * Every map is checked to be monotone.
 */
import type { Kernel } from './strip';
import { railPlace } from '../../trim/solid';
import type { RailPlace, RailSection } from '../../trim/solid';

/** Number of across ranges (engine patches across a half). */
export const RANGES = 4;
export const RANGE_NAMES = ['deck', 'deck blend', 'tuck', 'bottom'] as const;

/** Native samples per range used to tabulate arc length across (the map from phi to native). */
const ARC_TABLE = 256;

/** One loop sample's section: the place, the kernel's section and the two band-edge points. */
export interface Iso {
  readonly i: number;
  readonly place: RailPlace;
  readonly section: RailSection;
}

/** The native across parameter of a range at arc fraction `phi`, per range, tabulated. */
interface ArcTable {
  /** Cumulative arc length at native `j / ARC_TABLE`, in the range's travel direction. */
  readonly arc: Float64Array;
  readonly length: number;
}

export interface HalfLayout {
  readonly kernel: Kernel;
  /** Loop samples of the half, nose to tail, and their s. */
  readonly samples: readonly number[];
  readonly sOf: ReadonlyMap<number, number>;
  /** Loop arc length (cm) from sample 0 to the tail's crossing of the stringer. */
  readonly sEnd: number;
  /** The x (cm) of the tail's crossing and the fraction between the two samples it lies between. */
  readonly tailBetween: readonly [number, number, number];
  /** Range widths in v and the breaks (cumulative): `breaks[k]` starts range k; `breaks[4]` = v end. */
  readonly widths: readonly number[];
  readonly breaks: readonly number[];
  /** Fixed across positions per range, tau in [0, 1]. */
  readonly taus: readonly (readonly number[])[];
  /**
   * Native across parameter per (sample, range, tau index), frozen: `native.get(i)![k][j]`.
   */
  readonly native: ReadonlyMap<number, readonly Float64Array[]>;
  /** The smallest and largest end slope dphi/dtau of the speed maps, and their least dphi/dtau anywhere. */
  readonly slopes: { readonly min: number; readonly max: number; readonly least: number };
}

/** A sample's place and section on the kernel. */
export function isoOf(k: Kernel, i: number): Iso {
  const place = railPlace(k.mesh.loop, k.built.laws, i);
  return { i, place, section: k.strips.section(place) };
}

const heights = new Float64Array(6);
const lift = new Float64Array(3);

/**
 * The kernel point of range `range` at native parameter `g`, into `out`: a panel's point at
 * y-fraction `g` of its band edge's half width (with the relief at full value on the bottom, as
 * the mesh places it), or a strip's point at conic parameter `g`.
 */
export function nativePoint(
  k: Kernel,
  iso: Iso,
  range: number,
  g: number,
  out: Float64Array,
): void {
  const panels = k.mesh.panels;
  if (range === 1 || range === 2) {
    k.strips.point(iso.place, iso.section, range === 1 ? 0 : 1, g, out);
    return;
  }
  const foot = range === 0 ? iso.section.deck : iso.section.tuck;
  const x = foot.qx;
  const y = g * foot.qy;
  panels.both!(x, y, heights);
  let z = heights[range === 0 ? 0 : 3]!;
  if (range === 3 && panels.relief !== undefined) {
    panels.relief(x, y, lift);
    z += lift[0]!;
  }
  out[0] = x;
  out[1] = y;
  out[2] = z;
}

/** Native parameter at the start (travel tau = 0) and end of range `range`. */
const nativeEnds = (range: number): readonly [number, number] =>
  range === 0 ? [0, 1] : range === 1 ? [0, 1] : range === 2 ? [1, 0] : [1, 0];

function arcTable(k: Kernel, iso: Iso, range: number): ArcTable {
  const [g0, g1] = nativeEnds(range);
  const arc = new Float64Array(ARC_TABLE + 1);
  const p = new Float64Array(3);
  const q = new Float64Array(3);
  nativePoint(k, iso, range, g0, q);
  for (let j = 1; j <= ARC_TABLE; j++) {
    nativePoint(k, iso, range, g0 + ((g1 - g0) * j) / ARC_TABLE, p);
    arc[j] = arc[j - 1]! + Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
    q.set(p);
  }
  return { arc, length: arc[ARC_TABLE]! };
}

/** The native parameter at arc fraction `phi` of a table (linear between its entries). */
function nativeAt(t: ArcTable, range: number, phi: number): number {
  const [g0, g1] = nativeEnds(range);
  if (!(t.length > 0)) return g0 + (g1 - g0) * phi;
  const target = phi * t.length;
  let lo = 0;
  let hi = ARC_TABLE;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t.arc[mid]! <= target) lo = mid;
    else hi = mid;
  }
  const a = t.arc[lo]!;
  const b = t.arc[hi]!;
  const f = b > a ? (target - a) / (b - a) : 0;
  const j = Math.min(ARC_TABLE, Math.max(0, lo + f));
  return g0 + ((g1 - g0) * j) / ARC_TABLE;
}

/** The quintic phi(tau) with phi(0) = 0, phi(1) = 1, phi'(0) = m0, phi'(1) = m1, phi'' = 0 at both ends. */
export function speedMap(tau: number, m0: number, m1: number): number {
  const t = tau;
  const t3 = t * t * t;
  const t4 = t3 * t;
  const t5 = t4 * t;
  return (
    10 * t3 -
    15 * t4 +
    6 * t5 +
    m0 * (t - 6 * t3 + 8 * t4 - 3 * t5) +
    m1 * (-4 * t3 + 7 * t4 - 3 * t5)
  );
}

/** The least of dphi/dtau of {@link speedMap} on [0, 1] (sampled finely): negative means not monotone. */
export function leastSlope(m0: number, m1: number): number {
  let least = Infinity;
  for (let j = 0; j <= 200; j++) {
    const t = j / 200;
    const d =
      30 * t * t * (1 - t) * (1 - t) +
      m0 * (1 - 18 * t * t + 32 * t * t * t - 15 * t ** 4) +
      m1 * (-12 * t * t + 28 * t * t * t - 15 * t ** 4);
    least = Math.min(least, d);
  }
  return least;
}

/** Whether the band edge's x is monotone along the loop samples `samples` (both band edges). */
export function footMonotone(
  k: Kernel,
  samples: readonly number[],
): { deck: number; bottom: number } {
  const turns = (which: 'deck' | 'tuck'): number => {
    let n = 0;
    let prev = 0;
    let last = NaN;
    for (const i of samples) {
      const iso = isoOf(k, i);
      const x = iso.section[which].qx;
      if (Number.isFinite(last)) {
        const d = Math.sign(x - last);
        if (d !== 0 && prev !== 0 && d !== prev) n++;
        if (d !== 0) prev = d;
      }
      last = x;
    }
    return n;
  };
  return { deck: turns('deck'), bottom: turns('tuck') };
}

/** Median of a list. */
const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? 0 : s[Math.floor(s.length / 2)]!;
};

export interface LayoutOptions {
  /** Fixed across positions per range (tau in [0, 1], ends included). */
  readonly taus: readonly (readonly number[])[];
}

/**
 * The layout of the plus half of a mirror board `k`: its loop samples from the nose (sample 0,
 * which lies on the stringer) to the last sample before the tail's crossing of the stringer, its
 * s, the range widths, and every sample's frozen native parameters.
 */
export function halfLayout(k: Kernel, opts: LayoutOptions): HalfLayout {
  const loop = k.mesh.loop;
  if (Math.abs(loop.y[0]!) > 1e-9) throw new Error('the loop does not start on the stringer');
  const samples: number[] = [];
  let i = 0;
  while (i < loop.n && loop.y[i]! >= 0) samples.push(i++);
  const a = samples[samples.length - 1]!;
  const b = (a + 1) % loop.n;
  const f = loop.y[a]! / (loop.y[a]! - loop.y[b]!);
  const sEnd = loop.s[a]! + f * (loop.s[a + 1]! - loop.s[a]!);
  const sOf = new Map<number, number>();
  for (const j of samples) sOf.set(j, loop.s[j]! / sEnd);
  const isos = samples.map((j) => isoOf(k, j));
  const tables = isos.map((iso) => [0, 1, 2, 3].map((r) => arcTable(k, iso, r)));
  const widths = [0, 1, 2, 3].map((r) => median(tables.map((t) => t[r]!.length)));
  const breaks = [0];
  for (const w of widths) breaks.push(breaks[breaks.length - 1]! + w);
  const native = new Map<number, Float64Array[]>();
  let min = Infinity;
  let max = -Infinity;
  let least = Infinity;
  isos.forEach((iso, n) => {
    const t = tables[n]!;
    const nu = [0, 1, 2, 3].map((r) => t[r]!.length / widths[r]!);
    // the seam speed between ranges r and r + 1: the harmonic mean of their natural speeds
    const seam = [0, 1, 2].map((r) => {
      const x = nu[r]!;
      const y = nu[r + 1]!;
      return x + y > 0 ? (2 * x * y) / (x + y) : 0;
    });
    const per: Float64Array[] = [];
    for (let r = 0; r < RANGES; r++) {
      // end slopes dphi/dtau: 1 at the stringer (the natural speed), sigma / nu at a seam
      const m0 = r === 0 ? 1 : nu[r]! > 0 ? seam[r - 1]! / nu[r]! : 1;
      const m1 = r === 3 ? 1 : nu[r]! > 0 ? seam[r]! / nu[r]! : 1;
      min = Math.min(min, m0, m1);
      max = Math.max(max, m0, m1);
      least = Math.min(least, leastSlope(m0, m1));
      const taus = opts.taus[r]!;
      const g = new Float64Array(taus.length);
      taus.forEach((tau, j) => {
        g[j] = nativeAt(t[r]!, r, speedMap(tau, m0, m1));
      });
      per.push(g);
    }
    native.set(iso.i, per);
  });
  return {
    kernel: k,
    samples,
    sOf,
    sEnd,
    tailBetween: [a, b, f],
    widths,
    breaks,
    taus: opts.taus,
    native,
    slopes: { min, max, least },
  };
}

/** Even fractions `0, 1/n, …, 1`. */
export const evenTaus = (n: number): number[] => Array.from({ length: n + 1 }, (_, j) => j / n);

/** Fit data: points, their (s, v), and the blocks of points that share a sample. */
export interface SiteData {
  readonly points: Float64Array;
  readonly uv: Float64Array;
  /** Start of each sample's block of points, and the end: `starts.length` = blocks + 1. */
  readonly starts: readonly number[];
  /** Whether a block holds the strips' points too (else only the panels'). */
  readonly full: readonly boolean[];
  /** Time the kernel evaluation took (ms). */
  readonly ms: number;
}

/**
 * The data of a layout's samples, evaluated on kernel `k` (the layout's own, or an edited
 * board's, at the layout's frozen native parameters): every range at the samples `use`, and
 * the panels only at the samples `panelsOnly` (the panels are analytic between the strips'
 * samples; the strips are not).
 */
export function siteData(
  layout: HalfLayout,
  k: Kernel,
  use: readonly number[],
  panelsOnly: readonly number[] = [],
): SiteData {
  const all = [...use.map((i) => [i, 1] as const), ...panelsOnly.map((i) => [i, 0] as const)].sort(
    (a, b) => a[0] - b[0],
  );
  const pts: number[] = [];
  const uvs: number[] = [];
  const starts: number[] = [];
  const full: boolean[] = [];
  const p = new Float64Array(3);
  const t0 = performance.now();
  for (const [i, f] of all) {
    starts.push(uvs.length / 2);
    full.push(f === 1);
    const iso = isoOf(k, i);
    const native = layout.native.get(i)!;
    const s = layout.sOf.get(i)!;
    for (let r = 0; r < RANGES; r++) {
      if (f === 0 && (r === 1 || r === 2)) continue;
      const taus = layout.taus[r]!;
      const g = native[r]!;
      for (let j = 0; j < taus.length; j++) {
        nativePoint(k, iso, r, g[j]!, p);
        pts.push(p[0]!, p[1]!, p[2]!);
        uvs.push(s, layout.breaks[r]! + taus[j]! * layout.widths[r]!);
      }
    }
  }
  starts.push(uvs.length / 2);
  return {
    points: Float64Array.from(pts),
    uv: Float64Array.from(uvs),
    starts,
    full,
    ms: performance.now() - t0,
  };
}
