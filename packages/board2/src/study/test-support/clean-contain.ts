// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the plan-containment check (docs/design/clean-patches.md, section 5). A board's
 * faces must lie inside its outline: a sheet that crosses a tail's V cut-out covers air. The
 * fold test, the continuity tests and the analytic oracles can all pass on such a sheet, so
 * this is the check that encodes the complaint "the top deck runs over the V".
 *
 * Every face is sampled on a grid, each sample is projected to plan (x, y) and tested against
 * the full closed outline loop of the authored board (the exact outline with its corner
 * radii: `buildLoop(loopDefOf(outline, corners))`, the loop the clean model's outline curve is
 * fitted to). A sample outside it reports its distance to the loop. The tolerance is the clean
 * budget's own `curveFit` (the outline is held to it) plus the loop polyline's chord sagitta.
 */
import { surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { buildLoop } from '../../trim/loop';
import { loopDefOf } from '../../trim/outline';
import { CLEAN_BUDGET } from './clean-budget';
import type { RailsBoard } from '../../trim/board';

/** A closed plan polygon (the full outline, both sides). */
export interface PlanLoop {
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** The largest chord sagitta of the polyline against its true curve at the smallest corner radius (cm). */
  readonly sagitta: number;
  /** Edge indices by y bin, for the even-odd ray test. */
  readonly bins: readonly Int32Array[];
  readonly yMin: number;
  readonly binH: number;
}

/** A closed polygon `(x, y)` as a plan loop; `sagitta` is its chord sagitta against the true curve (cm). */
export function polygonLoop(x: Float64Array, y: Float64Array, sagitta: number): PlanLoop {
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < x.length; i++) {
    yMin = Math.min(yMin, y[i]!);
    yMax = Math.max(yMax, y[i]!);
  }
  const binH = 0.5;
  const nb = Math.max(1, Math.ceil((yMax - yMin) / binH) + 1);
  const lists: number[][] = Array.from({ length: nb }, () => []);
  const n = x.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = Math.floor((Math.min(y[i]!, y[j]!) - yMin) / binH);
    const b = Math.floor((Math.max(y[i]!, y[j]!) - yMin) / binH);
    for (let k = Math.max(0, a); k <= Math.min(nb - 1, b); k++) lists[k]!.push(i);
  }
  return { x, y, sagitta, bins: lists.map((l) => Int32Array.from(l)), yMin, binH };
}

/** The outline of `board` as a closed polygon whose vertices are at most `spacing` cm apart. */
export function planLoopOf(board: RailsBoard, spacing = 0.02): PlanLoop {
  const loop = buildLoop(loopDefOf(board.outline, board.corners), { spacingMax: spacing });
  const x = Float64Array.from(loop.x.subarray(0, loop.n));
  const y = Float64Array.from(loop.y.subarray(0, loop.n));
  const rMin = Math.min(
    ...[board.corners.nose, board.corners.tail, ...board.corners.plus].filter((r) => r > 0),
  );
  return polygonLoop(x, y, (spacing * spacing) / (8 * rMin));
}

/** Whether (px, py) is inside the loop (even-odd, a ray along +x). */
export function insideLoop(L: PlanLoop, px: number, py: number): boolean {
  const k = Math.floor((py - L.yMin) / L.binH);
  if (k < 0 || k >= L.bins.length) return false;
  const n = L.x.length;
  let inside = false;
  for (const i of L.bins[k]!) {
    const j = (i + 1) % n;
    const yi = L.y[i]!;
    const yj = L.y[j]!;
    if (yi > py === yj > py) continue;
    const xc = L.x[i]! + ((py - yi) / (yj - yi)) * (L.x[j]! - L.x[i]!);
    if (xc > px) inside = !inside;
  }
  return inside;
}

/** The distance from (px, py) to the loop's polyline. */
export function distanceToLoop(L: PlanLoop, px: number, py: number): number {
  const n = L.x.length;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const vx = L.x[j]! - L.x[i]!;
    const vy = L.y[j]! - L.y[i]!;
    const l2 = vx * vx + vy * vy;
    const t =
      l2 > 0 ? Math.min(1, Math.max(0, ((px - L.x[i]!) * vx + (py - L.y[i]!) * vy) / l2)) : 0;
    const d = Math.hypot(px - L.x[i]! - t * vx, py - L.y[i]! - t * vy);
    if (d < best) best = d;
  }
  return best;
}

/** What the containment check found on one face. */
export interface Containment {
  readonly name: string;
  readonly samples: number;
  /** Samples outside the loop by more than the tolerance. */
  readonly outside: number;
  /** The largest distance outside the loop over all the face's samples (cm; 0 if none outside). */
  readonly worst: number;
  /** Where the worst one is: plan point and the face's (u, v). */
  readonly at: {
    readonly x: number;
    readonly y: number;
    readonly u: number;
    readonly v: number;
  } | null;
}

/** The tolerance a face must meet: the outline's budget plus the reference polyline's sagitta (cm). */
export const containTolerance = (L: PlanLoop): number => CLEAN_BUDGET.curveFit + L.sagitta;

/**
 * Samples `S` on an `nu` x `nv` grid over its whole domain and reports what lies outside `L`.
 * Only samples outside by more than `tol` are counted; `worst` is the largest distance seen.
 */
export function containFace(
  name: string,
  S: NurbsSurface,
  L: PlanLoop,
  nu = 120,
  nv = 40,
  tol = containTolerance(L),
): Containment {
  const [u0, u1] = S.u.domain;
  const [v0, v1] = S.v.domain;
  let outside = 0;
  let worst = 0;
  let at: Containment['at'] = null;
  for (let i = 0; i < nu; i++) {
    const u = u0 + ((u1 - u0) * i) / (nu - 1);
    for (let j = 0; j < nv; j++) {
      const v = v0 + ((v1 - v0) * j) / (nv - 1);
      const p = surfacePoint(S, u, v);
      if (insideLoop(L, p.x, p.y)) continue;
      const d = distanceToLoop(L, p.x, p.y);
      if (d > tol) outside++;
      if (d > worst) {
        worst = d;
        at = { x: p.x, y: p.y, u, v };
      }
    }
  }
  return { name, samples: nu * nv, outside, worst, at };
}
