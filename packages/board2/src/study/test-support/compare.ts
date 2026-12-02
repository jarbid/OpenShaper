// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: an exact panel surface against the kernel's panel, and the continuity of a panel
 * along its knot lines (docs/design/compile-study.md, stage 2).
 *
 * The kernel's panel is a height field z(x, y) held to the least thickness (`TrimMesh.panels`),
 * and it is the surface only inside its band edge: outside, the rail strip replaces it. A
 * distance between the two is read vertically and scaled by the kernel panel's slope,
 * `|Δz| / √(1 + |∇z|²)`, the normal distance to first order.
 */
import {
  curvePoint,
  isoCurve,
  knotContinuity,
  surfaceNormal,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsCurve, NurbsSurface } from '@openshaper/geom';
import type { Panels } from '../../trim/solid';
import { interiorBreaks } from './bspline-ops';

/** A closed polygon `[x0, y0, x1, y1, …]`. */
export type Polygon = Float64Array;

/** Whether (x, y) is inside `poly` (even-odd rule). */
export function inside(poly: Polygon, x: number, y: number): boolean {
  let c = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[2 * i]!;
    const yi = poly[2 * i + 1]!;
    const xj = poly[2 * j]!;
    const yj = poly[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** v of the panel at board x: X(v) is affine between the end stations. */
export const vOf = (x: number, x0: number, x1: number): number => (x - x0) / (x1 - x0);

/** The kernel panel's height and the normal-distance scale at (x, y). */
function kernelHeight(
  panels: Panels,
  which: 0 | 1,
  x: number,
  y: number,
  g: Float64Array,
): {
  z: number;
  scale: number;
} {
  panels.both!(x, y, g);
  const z = g[3 * which]!;
  const gx = g[3 * which + 1]!;
  const gy = g[3 * which + 2]!;
  return { z, scale: 1 / Math.hypot(1, gx, gy) };
}

/** The panel's t at which its iso-curve in t reaches half width `y` (bisection; Y rises with t). */
export function tAtY(iso: NurbsCurve<3>, y: number, steps: number): number | null {
  let lo = 0;
  let hi = 1;
  // at the stringer a skinned panel's Y(0) can be a rounding above 0: y there is t = 0
  if (y <= curvePoint(iso, 0).y) return 0;
  if (y > curvePoint(iso, 1).y) return null;
  for (let k = 0; k < steps; k++) {
    const m = 0.5 * (lo + hi);
    if (curvePoint(iso, m).y < y) lo = m;
    else hi = m;
  }
  return 0.5 * (lo + hi);
}

/** Distances of the exact panel from the kernel's, in both directions, cm. */
export interface PanelDeviation {
  /** Exact-panel points to the kernel, at board x off the stations, and at the stations. */
  readonly toKernel: number[];
  readonly toKernelAtStations: number[];
  /** Kernel points to the exact panel, off the stations. */
  readonly fromKernel: number[];
  /** The largest change the least thickness makes to the kernel panel at the points read. */
  readonly leastThickness: number;
  /** Where the largest exact-to-kernel distance off the stations is: x and t. */
  readonly worst: { d: number; x: number; t: number };
}

/**
 * Compares `surface` (plus side, `which` 0 deck or 1 bottom) with the kernel's panels inside
 * `region`, at board `xs`, `ts` across the exact panel and `ys` fractions of the half width.
 */
export function panelDeviation(
  surface: NurbsSurface,
  held: Panels,
  base: Panels,
  which: 0 | 1,
  region: Polygon,
  span: { x0: number; x1: number },
  xs: readonly number[],
  stations: readonly number[],
  ts: readonly number[],
  fractions: readonly number[],
  halfWidth: (x: number) => number,
  bisections: number,
): PanelDeviation {
  const g = new Float64Array(6);
  const toKernel: number[] = [];
  const toKernelAtStations: number[] = [];
  const fromKernel: number[] = [];
  let least = 0;
  let worst = { d: 0, x: 0, t: 0 };
  const read = (x: number, list: number[], track: boolean): void => {
    const v = vOf(x, span.x0, span.x1);
    for (const t of ts) {
      const p = surfacePoint(surface, t, v);
      if (!inside(region, p.x, p.y)) continue;
      const k = kernelHeight(held, which, p.x, p.y, g);
      const d = Math.abs(p.z - k.z) * k.scale;
      list.push(d);
      if (track && d > worst.d) worst = { d, x, t };
      const b = kernelHeight(base, which, p.x, p.y, g);
      least = Math.max(least, Math.abs(k.z - b.z));
    }
  };
  for (const x of xs) {
    read(x, toKernel, true);
    // the kernel to the exact panel, at the same x: its points on the panel's iso-curve in t
    const iso = isoCurve(surface, 'v', vOf(x, span.x0, span.x1));
    const w = halfWidth(x);
    for (const f of fractions) {
      const y = f * w;
      if (!inside(region, x, y)) continue;
      const t = tAtY(iso, y, bisections);
      if (t === null) {
        fromKernel.push(Infinity);
        continue;
      }
      const k = kernelHeight(held, which, x, y, g);
      fromKernel.push(Math.abs(curvePoint(iso, t).z - k.z) * k.scale);
    }
  }
  for (const x of stations) read(x, toKernelAtStations, false);
  return { toKernel, toKernelAtStations, fromKernel, leastThickness: least, worst };
}

/** The worst tangent angle (degrees) and curvature jump (1/cm) of a family of curves at their interior knots. */
export interface KnotLines {
  readonly lines: number;
  readonly angleDeg: number;
  readonly curvatureJump: number;
}

/**
 * The surface's continuity across its interior knot lines in one direction: along each of
 * `samples` iso-curves running across those lines, `knotContinuity` at each line it crosses.
 * `dir` 'v' reads the knot lines of v (lines along the board's stations' blend), 'u' those of u.
 * `skip` leaves out knot values (designed creases) from the maxima.
 */
export function knotLines(
  s: NurbsSurface,
  dir: 'u' | 'v',
  samples: readonly number[],
  skip: ReadonlySet<number> = new Set(),
): KnotLines {
  const basis = dir === 'v' ? s.v : s.u;
  if (basis.kind !== 'clamped') throw new Error('knotLines: clamped surfaces only');
  const breaks = interiorBreaks(basis).filter((b) => !skip.has(b));
  let angle = 0;
  let jump = 0;
  for (const a of samples) {
    // an iso-curve at fixed u runs in v and crosses the v knot lines
    const c = isoCurve(s, dir === 'v' ? 'u' : 'v', a);
    for (const b of breaks) {
      const k = knotContinuity(c, b);
      if (k.degenerate) continue;
      angle = Math.max(angle, (k.jumps.tangentAngle * 180) / Math.PI);
      jump = Math.max(jump, k.jumps.curvature);
    }
  }
  return { lines: breaks.length, angleDeg: angle, curvatureJump: jump };
}

/**
 * The angle (degrees) between the panel's normal at the stringer (t = 0) and its mirror image
 * across y = 0, at each v in `vs`: the G1 angle of the panel with its other half.
 */
export function stringerAngle(s: NurbsSurface, vs: readonly number[]): number {
  let worst = 0;
  for (const v of vs) {
    const r = surfaceNormal(s, 0, v);
    if (r.kind !== 'regular') continue;
    const n = r.n;
    // the mirror's normal, oriented the same way up: (nx, -ny, nz)
    const dot = n.x * n.x - n.y * n.y + n.z * n.z;
    const cross = Math.hypot(2 * n.y * n.z, 0, 2 * n.x * n.y);
    worst = Math.max(worst, (Math.atan2(cross, dot) * 180) / Math.PI);
  }
  return worst;
}
