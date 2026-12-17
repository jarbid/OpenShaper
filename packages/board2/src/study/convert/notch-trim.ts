// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the notch trim's fill (docs/design/convert-features.md, section 4; rungs R2 and R3) on the notch plan
 * map of clean-notch.ts. Study code, no default path reads it.
 *
 * What is built here, and what is not (the deviation from section 4 is stated in notch-trim.measure.test.ts).
 * - The plan map is the no-trim notch map (`heightsOf` with `tailCorner` and `tailBlend`: one corner shared by the
 *   deck and the bottom, a blend of 3 notch depths), whose tail edge u = sT is the ring's foot chain, so the trim
 *   curve is that iso-line: its pcurve is exact and nothing is projected.
 * - W is refined by exact knot insertion into the ring's K over the tail stretch (the midpoint of every span): the
 *   ring surface is unchanged, the fill's W and the notch chain's columns double.
 * - The tail-zone solve replaces the one column of heights that sets the fill's tangent plane at the edge (column
 *   nu - 2: with the edge column it fixes z_u there). `heightsOf` sets it by square collocation at W's Greville
 *   points; here it is a least squares by geom's solver on a dense sample (`PER_SPAN` per span), the end controls as
 *   `heightsOf` left them. Every other control is `heightsOf`'s.
 */
import {
  curvePoint,
  makeCurve,
  makeDofMap,
  makeSurface,
  prepareFairSolver,
  refineKnotsSurface,
  solveFairInto,
  surfaceDerivatives,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { stretchesOf } from '../test-support/clean-ends';
import { seamOf } from '../test-support/clean-gates';
import { heightsOf } from '../test-support/clean-heights';
import type { Heights } from '../test-support/clean-heights';
import { footCorner, wingCorner } from '../test-support/clean-notch';
import type { BoardRun } from '../test-support/clean-run';
import { CLEAN_BUDGET } from '../test-support/clean-budget';

/** The tail blend, in notch depths (clean-ends.md, 12.2 and 13.6: fold-free from 2.5). */
export const NOTCH_BLEND = 3;
/** Least-squares samples per distinct W span. */
export const PER_SPAN = 12;

export type Which = 'deck' | 'bottom';
const V_FOOT = { deck: 1, bottom: 3 } as const;
export const DEG = 180 / Math.PI;

/** The one corner both fills share (the mean of each foot's own, clean-ends.md 13.6), and each fill's notch depth. */
export function sharedCorner(run: BoardRun): { s: number; depth: Record<Which, number> } {
  const wc = wingCorner(run.rr.pb.O, run.rr.half);
  const own = (v: number): number => footCorner(run.band, v, wc.s0, wc.s1, (-3 * Math.PI) / 4);
  const s = 0.5 * (own(1) + own(3));
  const x = (v: number, t: number): number => surfaceDerivatives(run.band, t, v, 1).S.x;
  return {
    s,
    depth: { deck: x(1, 1) - x(1, s), bottom: x(3, 1) - x(3, s) },
  };
}

/** The ring's band with every K span from `s` to the crotch split in two (exact: the ring is the same surface). */
export function refineTail(band: NurbsSurface, s: number): NurbsSurface {
  const k = [...new Set(Array.from(band.u.knots))].sort((a, b) => a - b);
  const ins: number[] = [];
  for (let i = 0; i + 1 < k.length; i++)
    if (k[i]! >= s - 1e-12) ins.push(0.5 * (k[i]! + k[i + 1]!));
  return ins.length === 0 ? band : refineKnotsSurface(band, 'u', ins);
}

/** What the column solve read, for the report. */
export interface ColumnReport {
  readonly samples: number;
  /** The target's largest miss at the samples after the solve (cm of height), and the same for `heightsOf`'s column. */
  readonly lsqMiss: number;
  readonly collocationMiss: number;
  /** The largest change to a control of the column (cm). */
  readonly moved: number;
  /** Whether `heightsOf`'s column reproduces the target at its own Greville points (a check of this file's reading). */
  readonly checkAtGreville: number;
}

export interface NotchFill {
  readonly F: Heights;
  readonly band: NurbsSurface;
  readonly column: ColumnReport | null;
  readonly wControls: number;
  readonly ms: number;
}

/** The fill of one face on the notch plan map, W refined `wFactor` times (1 or 2), its column by `heightsOf` or the least squares. */
export function notchFill(
  run: BoardRun,
  which: Which,
  corner: { s: number; depth: Record<Which, number> },
  wFactor: 1 | 2,
  solve: 'collocation' | 'lsq',
): NotchFill {
  const t0 = performance.now();
  const band = wFactor === 1 ? run.band : refineTail(run.band, corner.s);
  const F0 = heightsOf(band, run.rr.pb.O, {
    ...run.base(which),
    tailCorner: corner.s,
    tailBlend: NOTCH_BLEND * corner.depth[which],
  });
  const wControls = F0.surface.v.count;
  if (solve === 'collocation')
    return { F: F0, band, column: null, wControls, ms: performance.now() - t0 };
  const S = F0.surface;
  const [U, W] = [S.u, S.v];
  const [nu, nw] = [U.count, W.count];
  const sT = F0.sT;
  const aT = 1 - sT;
  const vF = V_FOOT[which];
  const zAt = (i: number, j: number): number =>
    S.cw[4 * (i * nw + j) + 2]! / S.cw[4 * (i * nw + j) + 3]!;
  const L = U.knots.length;
  const huT = U.knots[L - 4]! - U.knots[L - 5]!;
  const edge = makeCurve({
    dim: 1,
    basis: W,
    points: Float64Array.from({ length: nw }, (_, j) => zAt(nu - 1, j)),
  });
  const col0 = makeCurve({
    dim: 1,
    basis: W,
    points: Float64Array.from({ length: nw }, (_, j) => zAt(nu - 2, j)),
  });
  // heightsOf's collocation target for the column (clean-heights.ts, `colTarget('tail', w)`)
  const target = (w: number): number => {
    const p = surfaceDerivatives(S, sT, w, 1).Su;
    const d = surfaceDerivatives(band, sT + 2 * aT * Math.min(w, 1 - w), vF, 1);
    const n = [
      d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
      d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
      d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
    ];
    if (w > 0.5) n[1] = -n[1]!;
    const g = -(n[0]! * p.x + n[1]! * p.y) / n[2]!;
    return (curvePoint(edge, w) as number) - (huT / 3) * g;
  };
  const kw = [...new Set(Array.from(W.knots))].sort((a, b) => a - b);
  const params: number[] = [];
  for (let i = 0; i + 1 < kw.length; i++)
    for (let q = 0; q < PER_SPAN; q++)
      params.push(kw[i]! + ((kw[i + 1]! - kw[i]!) * (q + 0.5)) / PER_SPAN);
  const points = params.map(target);
  const fix = [0, 1, nw - 2, nw - 1];
  const prep = prepareFairSolver({
    target: col0,
    dof: makeDofMap(
      col0,
      fix.map((cp) => ({ kind: 'fix' as const, cp })),
    ),
    fairness: { bend: 0, on: 'shape' },
    stiffness: 0,
    data: { params, points },
    constraints: [],
  });
  if (!prep.ok)
    throw new Error(`notchFill: column: ${prep.issues.map((i) => i.message).join('; ')}`);
  const out = new Float64Array(2 * nw);
  solveFairInto(prep.value, new Float64Array(0), out);
  const c = Float64Array.from({ length: nw }, (_, j) => out[2 * j]!);
  const colN = makeCurve({ dim: 1, basis: W, points: c });
  let [lsqMiss, collocationMiss, checkAtGreville] = [0, 0, 0];
  for (const w of params) {
    lsqMiss = Math.max(lsqMiss, Math.abs((curvePoint(colN, w) as number) - target(w)));
    collocationMiss = Math.max(
      collocationMiss,
      Math.abs((curvePoint(col0, w) as number) - target(w)),
    );
  }
  for (let j = 2; j <= nw - 3; j++) {
    const w = (W.knots[j + 1]! + W.knots[j + 2]! + W.knots[j + 3]!) / 3;
    checkAtGreville = Math.max(
      checkAtGreville,
      Math.abs((curvePoint(col0, w) as number) - target(w)),
    );
  }
  let moved = 0;
  const pts = new Float64Array(3 * nu * nw);
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nw; j++) {
      const k = i * nw + j;
      const z = i === nu - 2 ? c[j]! : zAt(i, j);
      if (i === nu - 2) moved = Math.max(moved, Math.abs(z - zAt(i, j)));
      pts.set([S.cw[4 * k]! / S.cw[4 * k + 3]!, S.cw[4 * k + 1]! / S.cw[4 * k + 3]!, z], 3 * k);
    }
  const F = { ...F0, surface: makeSurface({ u: U, v: W, points: pts }) };
  return {
    F,
    band,
    column: { samples: params.length, lsqMiss, collocationMiss, moved, checkAtGreville },
    wControls,
    ms: performance.now() - t0,
  };
}

/** One kind of the ring's stretches along the notch edge. */
export interface EdgeRead {
  readonly kind: string;
  readonly n: number;
  readonly gap: number;
  /** The largest angle (deg) at samples at least `cornerZone` from a corner, and where (w); NaN: none. */
  readonly out: number;
  readonly outW: number;
  /** The largest angle anywhere on the stretch (deg), corner zones included. */
  readonly any: number;
}

/** The notch edge's gap and tangent-plane angle against the ring, by stretch, at geom's 16 Gauss samples per span. */
export function edgeRead(run: BoardRun, nf: NotchFill): EdgeRead[] {
  const { F } = nf;
  const S = seamOf(F, 'u=sT / tail', 'u1', F.tail);
  const P = S.profile;
  const st = stretchesOf(run.rr.half);
  const aT = 1 - F.sT;
  const names: Record<string, string> = {
    corner: 'wing-tip fillet',
    wall: 'wall',
    crotch: 'crotch',
    rail: 'rail',
    nose: 'nose',
  };
  const kindOf = (w: number): string => {
    const s = F.sT + 2 * aT * Math.min(w, 1 - w);
    return names[st.find((x) => s >= x.s0 && s <= x.s1)?.kind ?? 'rail']!;
  };
  const by = new Map<string, { n: number; gap: number; out: number; outW: number; any: number }>();
  for (let i = 0; i < P.t.length; i++) {
    const k = kindOf(P.t[i]!);
    let g = by.get(k);
    if (g === undefined) by.set(k, (g = { n: 0, gap: 0, out: NaN, outW: NaN, any: 0 }));
    g.n++;
    g.gap = Math.max(g.gap, P.gap[i]!);
    const a = P.normalAngle[i]! * DEG;
    g.any = Math.max(g.any, a);
    if (S.dist[i]! >= CLEAN_BUDGET.cornerZone && !(a <= g.out)) [g.out, g.outW] = [a, P.t[i]!];
  }
  return [...by].map(([kind, g]) => ({ kind, ...g }));
}
