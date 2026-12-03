// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the clean model's tips (docs/design/clean-tips.md). A fold test that sees folds
 * at any distance from a tip, the readout of the net's columns near each tip, and the panel
 * placement rules the study compares.
 *
 * **The fold test.** A surface folds where its parametrisation turns over: the oriented
 * normal `Su x Sv` changes sense across a line on which `Su x Sv = 0`. Read on a grid fine
 * enough to straddle that line, two neighbouring samples' normals then point more than 90
 * degrees apart. The grid is uniform along the board (2,000 steps) plus a geometric run of
 * 120 steps from 1e-7 to 0.1 toward each tip, so a fold a micrometre from a tip is straddled;
 * across, 120 steps per range. On the deck and bottom panels, which are height fields over
 * the plan, the plan Jacobian `det(Su_xy, Sv_xy)` must also keep one sign (negative on the
 * deck, positive on the bottom, as the net is oriented): a sample of the wrong sign is a fold
 * in plan. Samples where `|Su x Sv|` is below 1e-14 (a pole, exactly) are skipped and counted.
 */
import {
  createScratch,
  curveDerivatives,
  curvePoint,
  makeCurve,
  isoCurve,
  makeDofMap,
  prepareFairSolver,
  solveFairInto,
  surfaceEvalGridInto,
  surfaceFromHomogeneous,
  surfacePoint,
} from '@openshaper/geom';
import type { DofRule, FairSolver, LinearConstraint, NurbsSurface } from '@openshaper/geom';
import type { PanelAt } from './clean-net';

/** The fold test's s grid: uniform plus geometric runs toward both tips, ascending. */
export function foldGrid(): Float64Array {
  const s = new Set<number>();
  for (let q = 1; q < 2000; q++) s.add(q / 2000);
  for (let q = 0; q <= 120; q++) {
    const e = 10 ** (-7 + (6 * q) / 120);
    s.add(e);
    s.add(1 - e);
  }
  return Float64Array.from([...s].sort((a, b) => a - b));
}

export interface FoldRange {
  readonly name: string;
  readonly v0: number;
  readonly v1: number;
  /** Expected sign of the plan Jacobian on a panel; 0 for a rail range (not a height field). */
  readonly planSign: -1 | 0 | 1;
}

export interface FoldReading {
  readonly name: string;
  readonly samples: number;
  readonly skipped: number;
  /** Samples whose plan Jacobian has the wrong sign (panels only). */
  readonly planWrong: number;
  /** Neighbouring sample pairs (along s or across v) whose normals are more than 90 degrees apart. */
  readonly flips: number;
  /** Isos (of the grid's s) on which the normal's z part changes sign across the range: the paper's scan. */
  readonly mixedIsos: number;
  /** The fold's reach: the largest s below 0.5 and the smallest s above 0.5 with any finding (NaN: none). */
  readonly noseReach: number;
  readonly tailReach: number;
  /** The stretches of s (runs of neighbouring grid isos) holding a finding. */
  readonly runs: readonly (readonly [number, number])[];
}

/** The fold test on `ranges` of `S` (module comment). */
export function foldScan(
  S: NurbsSurface,
  ranges: readonly FoldRange[],
  us: Float64Array = foldGrid(),
): FoldReading[] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const NV = 121;
  return ranges.map((r) => {
    const vs = Float64Array.from({ length: NV }, (_, j) => r.v0 + ((r.v1 - r.v0) * j) / (NV - 1));
    const out = new Float64Array(us.length * NV * 9);
    surfaceEvalGridInto(S, us, vs, 1, out, sc);
    const nrm = new Float64Array(us.length * NV * 3);
    const ok = new Uint8Array(us.length * NV);
    let skipped = 0;
    let planWrong = 0;
    let flips = 0;
    let mixedIsos = 0;
    let noseReach = NaN;
    let tailReach = NaN;
    const hit = new Uint8Array(us.length);
    const mark = (s: number, i: number): void => {
      hit[i] = 1;
      if (s < 0.5) noseReach = Number.isNaN(noseReach) ? s : Math.max(noseReach, s);
      else tailReach = Number.isNaN(tailReach) ? s : Math.min(tailReach, s);
    };
    for (let i = 0; i < us.length; i++) {
      let pos = 0;
      let neg = 0;
      for (let j = 0; j < NV; j++) {
        const o = (i * NV + j) * 9;
        const ux = out[o + 3]!;
        const uy = out[o + 4]!;
        const uz = out[o + 5]!;
        const vx = out[o + 6]!;
        const vy = out[o + 7]!;
        const vz = out[o + 8]!;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        const k = i * NV + j;
        if (!(l > 1e-14)) {
          skipped++;
          continue;
        }
        ok[k] = 1;
        nrm[3 * k] = nx / l;
        nrm[3 * k + 1] = ny / l;
        nrm[3 * k + 2] = nz / l;
        if (nz > 0) pos++;
        else if (nz < 0) neg++;
        if (r.planSign !== 0) {
          // sine of the plan angle between Su and Sv, signed
          const sin = nz / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
          if (sin * r.planSign < -1e-9) {
            planWrong++;
            mark(us[i]!, i);
          }
        }
      }
      if (r.planSign !== 0 && pos > 0 && neg > 0) mixedIsos++;
      for (let j = 0; j < NV; j++) {
        const k = i * NV + j;
        if (!ok[k]) continue;
        const dot = (m: number): number =>
          nrm[3 * k]! * nrm[3 * m]! +
          nrm[3 * k + 1]! * nrm[3 * m + 1]! +
          nrm[3 * k + 2]! * nrm[3 * m + 2]!;
        if (j > 0 && ok[k - 1] && dot(k - 1) < 0) {
          flips++;
          mark(us[i]!, i);
        }
        if (i > 0 && ok[k - NV] && dot(k - NV) < 0) {
          flips++;
          mark(us[i]!, i);
        }
      }
    }
    const runs: [number, number][] = [];
    for (let i = 0; i < us.length; i++) {
      if (!hit[i]) continue;
      const last = runs[runs.length - 1];
      if (last !== undefined && hit[i - 1]) last[1] = us[i]!;
      else runs.push([us[i]!, us[i]!]);
    }
    return {
      name: r.name,
      runs,
      samples: us.length * NV,
      skipped,
      planWrong,
      flips,
      mixedIsos,
      noseReach,
      tailReach,
    };
  });
}

/** The four ranges across of a net with breaks at the band edge, apex and tuck edge. */
export function rangesOf(vBe: number, vApex: number, vTe: number, vEnd: number): FoldRange[] {
  return [
    { name: 'deck panel', v0: 0, v1: vBe, planSign: -1 },
    { name: 'deck rail', v0: vBe, v1: vApex, planSign: 0 },
    { name: 'tuck', v0: vApex, v1: vTe, planSign: 0 },
    { name: 'bottom panel', v0: vTe, v1: vEnd, planSign: 1 },
  ];
}

/**
 * The column `i` of a net as a curve across (its control row `i`), and the largest distance
 * of that curve, over `[v0, v1]`, from the point `P` (cm): how far a column that should be one
 * point (a pole) strays from it.
 */
export function columnSpread(
  S: NurbsSurface,
  s: number,
  v0: number,
  v1: number,
  P: { x: number; y: number; z: number },
): number {
  const c = isoCurve(S, 'u', s);
  let worst = 0;
  for (let j = 0; j <= 400; j++) {
    const q = curvePoint(c, v0 + ((v1 - v0) * j) / 400) as { x: number; y: number; z: number };
    worst = Math.max(worst, Math.hypot(q.x - P.x, q.y - P.y, q.z - P.z));
  }
  return worst;
}

/**
 * Fix 1 of the paper, as a quadratic Bezier in plan from the stringer point to the edge point:
 * it leaves the stringer along y and arrives at the edge point `q` along `-n`, the direction
 * the rail continues in, so a column has no corner in plan at the edge. Its middle control
 * point is `C = q + tau n` and its start `(C.x, 0)`. The line at fraction `g` is the curve's
 * point at parameter `g`.
 *
 * `tau(qy) = mu qy` keeps a pole at each tip (`tau = 0` where `qy = 0`); with `mu = 1/2` and
 * `n = (0, -1)` the curve is the straight segment from `(qx, 0)` to `q` at uniform speed, which
 * is the paper's rule. `tau = mu sqrt(qy^2 + r^2)` with `r > 0` keeps the panel a strip of
 * width about `mu r` at the tip instead of a point (no pole).
 */
export function bezierPanel(mu: number, r = 0): PanelAt {
  return (qx, qy, nx, ny, g, out) => {
    const tau = r > 0 ? mu * Math.hypot(qy, r) : mu * qy;
    const cx = qx + tau * nx;
    const cy = qy + tau * ny;
    const a = (1 - g) * (1 - g);
    const b = 2 * g * (1 - g);
    const c = g * g;
    out[0] = (a + b) * cx + c * qx;
    out[1] = b * cy + c * qy;
  };
}

/**
 * The Bezier panel with `tau = qy (1 + nx) / 2`: half the panel's width in the body (the
 * paper's straight line at even spacing), the whole width where the normal points along +x
 * (a square tail's edge: the panel's columns there sweep quarter-ellipses, not one line), and
 * of third order in s where it points along -x (a pointed nose, so the stringer point leaves
 * the tip at zero speed, as the paper's rule does).
 */
export const bezierBlend: PanelAt = (qx, qy, nx, ny, g, out) => {
  const tau = 0.5 * qy * (1 + nx);
  const cx = qx + tau * nx;
  const cy = qy + tau * ny;
  const a = (1 - g) * (1 - g);
  const b = 2 * g * (1 - g);
  const c = g * g;
  out[0] = (a + b) * cx + c * qx;
  out[1] = b * cy + c * qy;
};

/** Options of {@link fairCap}. */
export interface CapOptions {
  /** Columns taken over by the cap at the nose (0, 1, ...) and at the tail (the last ones). */
  readonly nose: number;
  readonly tail: number;
  /** v of the apex line (the outline). */
  readonly vApex: number;
  /**
   * How the outline and the stringer lines are kept in the cap: `'exact'` (default) holds
   * every cap column's apex point (the outline's control point and the apex height), its
   * plan derivative across (zero: vertical) and its two stringer control points, so the lines
   * stay exactly the design's; a number holds them at that many sample s per cap instead.
   */
  readonly holds?: 'exact' | number;
  /**
   * With `holds: 'exact'`, what of the stringer lines is held in the cap: `'exact'` (default)
   * their control points, or `'heights'` their heights only, their x then faired with the rest.
   */
  readonly stringers?: 'exact' | 'heights';
  /**
   * A soft pull toward the lines inside the caps: every line's point on `S` (which carries the
   * lines exactly) at 24 s per cap, with this weight against the bending energy (default 0).
   */
  readonly pull?: number;
  /** v of every line, for `pull`. */
  readonly lineVs?: readonly number[];
}

/**
 * Tip caps inside the one net: the first `nose` and last `tail` columns of `S` are not built
 * from the lines but faired by `geom` (least bending energy of the surface's shape), with the
 * body's columns fixed. Because the cap's columns are columns of the same C2 net, the seam
 * between a cap and the body is C2 (so G2) whatever the cap's control points are.
 *
 * Kept in the cap: the outline as the apex line, its height, and the sheet vertical there (the
 * outline stays the silhouette), and the deck and bottom stringer lines, all held at `holds`
 * sample s per cap (their values on `S`, which carries them exactly). The mirror conditions are
 * exact, as DOF rules: on each stringer row and on each tip column the control points sit in
 * the plane y = 0 and their neighbours inward differ from them along y only (the sheet meets
 * its mirror square, G1), and the tip column's second derivative along s has no y part (G2).
 * Every other line (contours, band and tuck edges, rail lines) is not held in the cap: there
 * the sheet is the smoothest one that meets the rest.
 */
export function fairCap(S: NurbsSurface, o: CapOptions): NurbsSurface {
  return capSolverOf(S, o).solve();
}

/** A cap's factored solve: `solve()` re-solves with the held values read off `S` again. */
export interface CapSolver {
  readonly solver: FairSolver;
  readonly values: Float64Array;
  readonly solve: () => NurbsSurface;
}

/** {@link fairCap}'s set-up, kept for re-solves (the factor depends only on the net's layout). */
export function capSolverOf(S: NurbsSurface, o: CapOptions): CapSolver {
  const nu = S.u.count;
  const nv = S.v.count;
  const cp = (i: number, j: number): number => i * nv + j;
  const inCap = (i: number): boolean => i < o.nose || i >= nu - o.tail;
  const rules: DofRule[] = [];
  const exact = o.holds === undefined || o.holds === 'exact';
  // y and z (heights only) or every coordinate of a stringer control point
  const holdStringer = (c: number): DofRule =>
    o.stringers === 'heights' ? { kind: 'fixAxes', cp: c, axes: 6 } : { kind: 'fix', cp: c };
  const Y = { x: 0, y: 1, z: 0 };
  const tipCols = [
    ...(o.nose > 0 ? [[0, 1] as const] : []),
    ...(o.tail > 0 ? [[nu - 1, nu - 2] as const] : []),
  ];
  const tipOf = (i: number): readonly [number, number] | undefined =>
    tipCols.find(([t, n]) => i === t || i === n);
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const c = cp(i, j);
      if (!inCap(i)) {
        rules.push({ kind: 'fix', cp: c });
        continue;
      }
      const edgeRow = j === 0 ? 0 : j === nv - 1 ? nv - 1 : -1;
      const nextRow = j === 1 ? 0 : j === nv - 2 ? nv - 1 : -1;
      const tip = tipOf(i);
      const onTipCol = tip !== undefined && i === tip[0];
      const nextTipCol = tip !== undefined && i === tip[1];
      if ((edgeRow >= 0 || nextRow >= 0) && (onTipCol || nextTipCol)) {
        // a corner where a stringer row meets a tip column: the four points collapse onto the
        // corner point, but for the inner one, which moves off it along y
        const corner = cp(tip![0], edgeRow >= 0 ? edgeRow : nextRow);
        if (c === corner)
          rules.push(exact ? { kind: 'fix', cp: c } : { kind: 'fixAxes', cp: c, axes: 2 });
        else if (edgeRow >= 0 || onTipCol) rules.push({ kind: 'copy', cp: c, master: corner });
        else rules.push({ kind: 'offsetFrom', cp: c, master: corner, dirs: [Y] });
      } else if (edgeRow >= 0 && exact) rules.push(holdStringer(c));
      else if (edgeRow >= 0 || onTipCol) rules.push({ kind: 'fixAxes', cp: c, axes: 2 });
      else if (nextRow >= 0)
        rules.push({ kind: 'offsetFrom', cp: c, master: cp(i, nextRow), dirs: [Y] });
      else if (nextTipCol)
        rules.push({ kind: 'offsetFrom', cp: c, master: cp(tip![0], j), dirs: [Y] });
    }
  }
  const constraints: LinearConstraint[] = [];
  // the value each constraint carries (zero for the derivative conditions)
  const held: { x: number; y: number; z: number }[] = [];
  const zero = { x: 0, y: 0, z: 0 };
  const holds = typeof o.holds === 'number' ? o.holds : 0;
  const vEnd = S.v.domain[1];
  const sNose = S.u.knots[o.nose + 1]!;
  const sTail = S.u.knots[nu - o.tail + 2]!;
  const spans: [number, number][] = [];
  if (o.nose > 0) spans.push([0, sNose]);
  if (o.tail > 0) spans.push([sTail, 1]);
  if (exact) {
    // the across basis's values and first derivatives at the apex, by evaluating unit rows
    const w0 = new Float64Array(nv);
    const w1 = new Float64Array(nv);
    for (let j = 0; j < nv; j++) {
      const e = new Float64Array(nv);
      e[j] = 1;
      const unit = makeCurve({ dim: 1, basis: S.v, points: e });
      const d = curveDerivatives(unit, o.vApex, 1) as unknown as number[];
      w0[j] = d[0]!;
      w1[j] = d[1]!;
    }
    for (let i = 0; i < nu; i++) {
      if (!inCap(i)) continue;
      // the column's apex point on the target, which is the outline's control point and the apex height
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (let j = 0; j < nv; j++) {
        const h = S.cw[4 * cp(i, j) + 3]!;
        ax += w0[j]! * (S.cw[4 * cp(i, j)]! / h);
        ay += w0[j]! * (S.cw[4 * cp(i, j) + 1]! / h);
        az += w0[j]! * (S.cw[4 * cp(i, j) + 2]! / h);
      }
      const row = (w: Float64Array, axis: 0 | 1 | 2, rhs: number): void => {
        const terms = [];
        for (let j = 0; j < nv; j++)
          if (w[j] !== 0) terms.push({ cp: cp(i, j), axis, coeff: w[j]! });
        constraints.push({ kind: 'raw', terms, rhs });
        held.push({ x: rhs, y: 0, z: 0 });
      };
      row(w0, 0, ax);
      row(w0, 1, ay);
      row(w0, 2, az);
      row(w1, 0, 0);
      row(w1, 1, 0);
    }
  }
  for (const [a, b] of spans) {
    if (exact) break;
    for (let k = 0; k <= holds; k++) {
      const s = a + ((b - a) * k) / holds;
      for (const v of [0, o.vApex, vEnd]) {
        const P = surfacePoint(S, s, v);
        constraints.push({ kind: 'point', uv: { u: s, v }, value: P });
        held.push(P);
      }
      // vertical at the apex: no plan part of the derivative across
      constraints.push({
        kind: 'derivative',
        uv: { u: s, v: o.vApex },
        du: 0,
        dv: 1,
        value: zero,
        axes: 3,
      });
      held.push(zero);
    }
  }
  // G2 with the mirror at each tip column: no y part of the second derivative along s
  const kv = S.v.knots;
  for (const [t] of tipCols) {
    const u = t === 0 ? 0 : 1;
    for (let j = 0; j < nv; j++) {
      const g = (kv[j + 1]! + kv[j + 2]! + kv[j + 3]!) / 3;
      constraints.push({
        kind: 'derivative',
        uv: { u, v: g },
        du: 2,
        dv: 0,
        value: zero,
        axes: 2,
      });
      held.push(zero);
    }
  }
  const dof = makeDofMap(S, rules);
  const params: number[] = [];
  const points: number[] = [];
  if ((o.pull ?? 0) > 0 && o.lineVs !== undefined) {
    for (const [a, b] of spans)
      for (let k = 0; k <= 24; k++) {
        const s = a + ((b - a) * k) / 24;
        for (const v of o.lineVs) {
          const P = surfacePoint(S, s, v);
          params.push(s, v);
          points.push(P.x, P.y, P.z);
        }
      }
  }
  const r = prepareFairSolver({
    target: S,
    dof,
    fairness: { bend: 1, on: 'shape' },
    stiffness: 0,
    constraints,
    ...(params.length > 0
      ? { data: { params, points, weights: new Float64Array(params.length / 2).fill(o.pull!) } }
      : {}),
  });
  if (!r.ok) throw new Error(`cap solver: ${r.issues.map((i) => i.message).join('; ')}`);
  const values = new Float64Array(3 * constraints.length);
  held.forEach((P, k) => {
    values[3 * k] = P.x;
    values[3 * k + 1] = P.y;
    values[3 * k + 2] = P.z;
  });
  const cw = new Float64Array(S.cw.length);
  return {
    solver: r.value,
    values,
    solve: () => {
      solveFairInto(r.value, values, cw);
      return surfaceFromHomogeneous({ u: S.u, v: S.v, cw });
    },
  };
}
