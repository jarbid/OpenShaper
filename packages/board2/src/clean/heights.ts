// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The heights-only fill of docs/design/clean-ends.md (section 8.1, built in section
 * 9). The plan comes first and stays fixed; the unknowns are the net's heights alone.
 *
 * - **Plan.** The plan map of clean-fills.ts (its `ties: 'plan'` net: the Coons map of the foot
 *   loop with the end blends, as exact tensor controls on the ring's u basis U and the fill's w
 *   basis W). Its x and y are the net's, unchanged.
 * - **G0.** Rows 0 and nw - 1 are the ring's foot row (B and its mirror), columns 0 and nu - 1
 *   the ring's nose and tail stretches' feet on W (Cn, Ct): heights shared with the ring.
 * - **G1 at the sides and the ends: collocation.** With N the ring's normal at the foot and P the
 *   plan map, the height slope that puts the fill's partial in the ring's tangent plane is
 *   `g = -(N_x P_x + N_y P_y) / N_z`. Row 1 is the curve on U through `Z(u, 0) + (h_w / 3) g(u)` at
 *   U's interior Greville points (the clamped end's first derivative is `(3 / h_w)(Z_i1 - Z_i0)`);
 *   columns 1 and nu - 2 the same on W with u and w exchanged. Each is a square interpolation on the given
 *   knots, every row hard, solved by geom's constrained solver with no energy (`approximateCurve`
 *   refuses it: its count of data per control ignores the held ends).
 * - **The corners.** Row 1 and column 1 share the control Z_11 at each corner, so the four chains
 *   together carry four equations more than unknowns, one per corner. They are solved in order
 *   (`first`: the rows, by default): the second chain holds the shared control as an end
 *   derivative and drops its equation at the first Greville point beside each corner. The
 *   dropped equations' residuals are the redundancy, reported.
 * - **The stringer.** W has a triple knot at w = 1/2. Unless `across` is `'free'`, every interior
 *   column holds `Z_w(u, 1/2-)` to a target collocated on U as row 1 is, and the mirror on the
 *   other side. By default (`stringer: 'smooth'`; owner decision 2026-12-09: the stringer is
 *   smooth, the authored vee crease is not copied) the target is `h_x P_x,w`: the authored rocker
 *   slope along the stringer, level across it, so the stringer is G1 on both fills.
 *   `stringer: 'authored'` holds the authored panel's tangent plane, `h_x P_x,w + h_y P_y,w`
 *   (h the authored height, its gradient at y = 0+): the authored crease where it has one.
 * - **The interior.** Each interior column's remaining heights: geom's fair solve in w (bending,
 *   parametric), through the contour rows' law heights (clean-fills.ts's row laws) and the
 *   stringer rows, rows 0 and 1 and their mirrors held.
 * - **`ties: 'g0'`** (a study's option, docs/design/clean-ends-formulation.md section 9; never a default).
 *   The fill is tied to the ring by G0 only: rows 0 and nw - 1 and columns 0 and nu - 1 stay the ring's
 *   heights, and nothing reads a slope of the ring or of the authored panel. No row 1 and no end column 1
 *   are collocated: every column 1 to nu - 2 goes through the fair solve with no derivative row at the
 *   feet, through one more height row (the same construction as the contour rows, on the same U0, then
 *   the same knot insertions) at w = gw(1), W's first interior Greville point, and its mirror. The
 *   fill's slope at the foot is then whatever its heights imply.
 */
import {
  approximateCurve,
  curvePoint as curvePointOf,
  makeCurve,
  makeDofMap,
  makeSurface,
  prepareFairSolver,
  refineKnots,
  refineKnotsSurface,
  solveFairInto,
  surfaceDerivatives,
  surfacePoint,
} from '@openshaper/geom';
import type {
  Basis,
  CurveConstraint,
  LinearConstraint,
  NurbsCurve,
  NurbsSurface,
} from '@openshaper/geom';
import { GUARD } from './budget';
import { LAW_BEND } from './curves';
import { FILL_LAW_SAMPLES, FILL_REFINE, FILL_REFINE_REACH, fillOf } from './fills';
import type { FillWhich } from './fills';

/** A refinement factor: the same at both ends, or per end. */
export type RefineFactor = number | { readonly nose: number; readonly tail: number };

export interface HeightsOptions {
  readonly which: FillWhich;
  /** The contour rows' fractions (0 the stringer, 1 the foot), as the body's `gs`. */
  readonly gs: readonly number[];
  /** The authored panel's height at a plan point. */
  readonly height: (x: number, y: number) => number;
  /** The half outline's length (cm): s to cm for the plan map's end blends. */
  readonly halfLength: number;
  /**
   * The authored panel's gradient at the stringer, `[h_x, h_y]` at (x, 0+), which the stringer
   * rows hold; `'free'` leaves the stringer to the column solves (clean-fills.ts's join).
   */
  readonly across: ((x: number) => readonly [number, number]) | 'free';
  /** The stringer rows' target (module comment): `'smooth'` (the default) or the `'authored'` crease. */
  readonly stringer?: 'smooth' | 'authored';
  /** Which chains are solved first at the corners (module comment); default `'rows'`. */
  readonly first?: 'rows' | 'columns';
  /** How the fill meets the ring (module comment): `'g1'` (the default) or `'g0'`. */
  readonly ties?: 'g1' | 'g0';
  /** The plan map's end blends' reach (cm; clean-fills.ts's `FillStudy.blend`), `FILL_BLEND` if omitted: a study's switch. */
  readonly blend?: number;
  /**
   * The notch plan map's hook (clean-notch.ts; docs/design/clean-ends.md, section 12.2): the tail fill corner's s on K,
   * in place of the outline's last 45-degree point (clean-fills.ts's `FillStudy.tailCorner`). On a notched tail the
   * fill's tail edge is then the ring's foot from that corner round the wing tip, the walls and the crotch.
   */
  readonly tailCorner?: number;
  /** The tail end blend's reach (cm; `FillStudy.tailBlend`), `blend`'s if omitted: 3 notch depths on a notched tail. */
  readonly tailBlend?: number;
  /**
   * Split every U span that starts within `reach` cm (of outline, from the corner) of either end
   * into `factor` equal spans, by knot insertion into the
   * plan map, the foot row and the row laws. The plan, G0 and the seams' parametrisation are
   * unchanged (insertion is exact); only the fill's resolution near the corners grows. `double`
   * also raises each of U's simple knots inside the window to multiplicity 2 (C1 there: the
   * ring's normal is only C1 across its knots). Default `FILL_REFINE` (per end) within `FILL_REFINE_REACH`
   * (fills.ts); `'off'` is round 4's fill on the ring's own U.
   */
  readonly refine?:
    | { readonly factor: RefineFactor; readonly reach: number; readonly double?: boolean }
    | 'off';
}

/** The knots `refine` inserts into U (`HeightsOptions.refine`). */
export function refineInsertions(
  U: Basis,
  sN: number,
  sT: number,
  halfLength: number,
  r: { readonly factor: RefineFactor; readonly reach: number; readonly double?: boolean },
): number[] {
  const [fN, fT] =
    typeof r.factor === 'number' ? [r.factor, r.factor] : [r.factor.nose, r.factor.tail];
  const ds = r.reach / halfLength;
  const ks = [...new Set(U.knots)].sort((a, b) => a - b);
  const out: number[] = [];
  for (let k = 0; k + 1 < ks.length; k++) {
    const a = ks[k]!;
    const b = ks[k + 1]!;
    if (a < sN || b > sT) continue;
    if (a > sN + ds && b < sT - ds) continue;
    // a span in both windows (a short fill) takes the larger factor
    const nearN = a <= sN + ds;
    const nearT = b >= sT - ds;
    const fac = Math.max(nearN ? fN : 1, nearT ? fT : 1);
    for (let q = 1; q < fac; q++) out.push(a + ((b - a) * q) / fac);
    const inWindow = b <= sN + ds || b >= sT - ds;
    if (r.double === true && b < sT && inWindow && U.knots.filter((t) => t === b).length === 1)
      out.push(b);
  }
  return out.sort((a, b) => a - b);
}

/** Controls (`dim` per control, weights 1) of a curve on `U` refined by `ins`. */
const refined = (U: Basis, dim: 1 | 3, pts: Float64Array, ins: readonly number[]): Float64Array => {
  const c = refineKnots(makeCurve({ dim, basis: U, points: pts }), ins);
  const n = c.basis.count;
  const out = new Float64Array(n * dim);
  for (let i = 0; i < n; i++)
    for (let d = 0; d < dim; d++) out[dim * i + d] = c.cw[(dim + 1) * i + d]!;
  return out;
};

/** One collocation chain: its controls, the interpolation's largest miss, and `||A^-1||_inf` over its data rows. */
export interface ChainReport {
  readonly name: string;
  readonly count: number;
  /** The rows (data and held ends) and the independent rows geom's solver found. */
  readonly rows: number;
  readonly rank: number;
  readonly maxError: number;
  /** `||A^-1||_inf` over the data rows (the rows are B-spline values, `||A||_inf` = 1): the collocation's condition. */
  readonly kappa: number;
}

/** A dropped corner equation (module comment). */
export interface Redundancy {
  readonly corner: 'nose +' | 'nose -' | 'tail +' | 'tail -';
  /** Where: the fill's (u, w). */
  readonly u: number;
  readonly w: number;
  /** The miss in the height slope across the seam (the dropped row's residual times 3 / h). */
  readonly slope: number;
  /** The plan distance (cm) from the corner point. */
  readonly fromCorner: number;
}

export interface Heights {
  readonly which: FillWhich;
  /** u in [sN, sT], w in [0, 1]. */
  readonly surface: NurbsSurface;
  readonly sN: number;
  readonly sT: number;
  /** The ring's pieces this fill meets, as clean-fills.ts's. */
  readonly mid: NurbsSurface;
  readonly nose: NurbsSurface;
  readonly tail: NurbsSurface;
  /** The ring's v at this fill's foot (1 deck, 3 bottom). */
  readonly vFoot: number;
  readonly rowW: readonly number[];
  readonly chains: readonly ChainReport[];
  readonly redundancy: readonly Redundancy[];
  /** The largest stringer target `|Z_w(u, 1/2-)|` held (0 when `'free'`). */
  readonly stringerTarget: number;
  /** The column solves: constraint rows, independent rows, largest constraint residual (cm). */
  readonly columns: { readonly rows: number; readonly rank: number; readonly residual: number };
  /** The row height laws' largest held-out and fitted-sample errors (cm; clean-fills.ts's `Fill.lawHeld` and `lawFit`). */
  readonly law: { readonly held: number; readonly fit: number };
  /** `ties: 'g0'` only: the extra height row's w, and its law's fit and held-out errors (cm). */
  readonly extraRow?: { readonly w: number; readonly fit: number; readonly held: number };
  readonly ms: number;
}

export const greville = (b: Basis, i: number): number =>
  (b.knots[i + 1]! + b.knots[i + 2]! + b.knots[i + 3]!) / 3;

/**
 * A square scalar collocation on `basis`: every row hard (the data rows as point conditions at
 * `params`, then `cons`), solved by geom's constrained solver with no energy (the constraints
 * determine the curve: `prepareFairSolver`'s singular-K route). Also its condition over the data
 * rows, from unit right-hand sides.
 */
function collocate(
  name: string,
  basis: Basis,
  params: readonly number[],
  values: readonly number[],
  cons: readonly CurveConstraint<1>[],
): { c: Float64Array; curve: NurbsCurve; report: ChainReport } {
  const n = basis.count;
  const target = makeCurve({ dim: 1, basis, points: new Float64Array(n) });
  const rows: LinearConstraint[] = [
    ...params.map((t) => ({ kind: 'point' as const, t, value: 0 })),
    ...cons,
  ];
  const prep = prepareFairSolver({
    target,
    dof: makeDofMap(target, []),
    fairness: { bend: 0, on: 'shape' },
    stiffness: 0,
    constraints: rows,
  });
  if (!prep.ok)
    throw new Error(`heightsOf: ${name}: ${prep.issues.map((i) => i.message).join('; ')}`);
  const vals = new Float64Array(3 * rows.length);
  const out = new Float64Array(2 * n);
  const solve = (): Float64Array => {
    solveFairInto(prep.value, vals, out);
    return Float64Array.from({ length: n }, (_, i) => out[2 * i]!);
  };
  // A^-1's columns over the data rows: unit data, the other rows zero
  const rowSum = new Float64Array(n);
  for (let k = 0; k < params.length; k++) {
    vals.fill(0);
    vals[3 * k] = 1;
    const x = solve();
    for (let i = 0; i < n; i++) rowSum[i] = rowSum[i]! + Math.abs(x[i]!);
  }
  const kappa = rowSum.reduce((m, v) => Math.max(m, v), 0);
  vals.fill(0);
  values.forEach((v, k) => (vals[3 * k] = v));
  cons.forEach((k, q) => {
    if (k.kind !== 'tangentDirection') vals[3 * (params.length + q)] = k.value;
  });
  const c = solve();
  const curve = makeCurve({ dim: 1, basis, points: c });
  let maxError = 0;
  params.forEach((t, k) => {
    maxError = Math.max(maxError, Math.abs((curvePointOf(curve, t) as number) - values[k]!));
  });
  return {
    c,
    curve,
    report: {
      name,
      count: n,
      rows: prep.value.constraintCount,
      rank: prep.value.rank,
      maxError,
      kappa,
    },
  };
}

const crossOf = (
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): [number, number, number] => [
  a.y * b.z - a.z * b.y,
  a.z * b.x - a.x * b.z,
  a.x * b.y - a.y * b.x,
];

/** The height slope that puts the plan direction (dx, dy) in the plane of normal N. */
const slopeIn = (N: readonly number[], dx: number, dy: number): number =>
  -(N[0]! * dx + N[1]! * dy) / N[2]!;

/** The heights-only fill of `band` (the ring's plus half) inside its deck or tuck foot (module comment). */
export function heightsOf(band: NurbsSurface, O: NurbsCurve<2>, o: HeightsOptions): Heights {
  const t0 = performance.now();
  const base = fillOf(band, O, {
    which: o.which,
    gs: o.gs,
    height: o.height,
    halfLength: o.halfLength,
    study: {
      ties: 'plan',
      ...(o.blend !== undefined ? { blend: o.blend } : {}),
      ...(o.tailCorner !== undefined ? { tailCorner: o.tailCorner } : {}),
      ...(o.tailBlend !== undefined ? { tailBlend: o.tailBlend } : {}),
    },
  });
  const { sN, sT } = base;
  const refine = o.refine ?? { factor: FILL_REFINE, reach: FILL_REFINE_REACH };
  const ins =
    refine === 'off' ? [] : refineInsertions(base.surface.u, sN, sT, o.halfLength, refine);
  const net = ins.length > 0 ? refineKnotsSurface(base.surface, 'u', ins) : base.surface;
  const U = net.u;
  const W = net.v;
  const nu = U.count;
  const nw = W.count;
  const { Cn, Ct } = base.frame;
  const U0 = base.surface.u;
  const B = ins.length > 0 ? refined(U0, 3, base.frame.B, ins) : base.frame.B;
  const zRows =
    ins.length > 0 ? base.frame.zRows.map((z) => refined(U0, 1, z, ins)) : base.frame.zRows;
  const vFoot = o.which === 'deck' ? 1 : 3;
  const g0 = (o.ties ?? 'g1') === 'g0';

  // the plan, fixed: the plan map's controls with z = 0, for its partials
  const xy = new Float64Array(nu * nw * 3);
  for (let k = 0; k < nu * nw; k++) {
    xy[3 * k] = net.cw[4 * k]!;
    xy[3 * k + 1] = net.cw[4 * k + 1]!;
  }
  const plan = makeSurface({ u: U, v: W, points: xy });

  // the ring's normal at the foot: on the sides at s = u; on the end stretches at the s a column's w maps to
  const ringN = (s: number, minus: boolean): number[] => {
    const d = surfaceDerivatives(band, s, vFoot, 1);
    const n = crossOf(d.Su, d.Sv);
    return minus ? [n[0], -n[1], n[2]] : n;
  };
  const aT = 1 - sT;
  const noseS = (w: number): number => sN - 2 * sN * Math.min(w, 1 - w);
  const tailS = (w: number): number => sT + 2 * aT * Math.min(w, 1 - w);

  // the net's heights, u-major; G0 from the ring
  const Z = new Float64Array(nu * nw);
  const at = (i: number, j: number): number => i * nw + j;
  for (let j = 0; j < nw; j++) {
    Z[at(0, j)] = Cn[3 * j + 2]!;
    Z[at(nu - 1, j)] = Ct[3 * j + 2]!;
  }
  for (let i = 0; i < nu; i++) {
    Z[at(i, 0)] = B[3 * i + 2]!;
    Z[at(i, nw - 1)] = B[3 * i + 2]!;
  }

  // the collocation targets
  const hw = W.knots[4]! - W.knots[3]!;
  const L = U.knots.length;
  const huN = U.knots[4]! - U.knots[3]!;
  const huT = U.knots[L - 4]! - U.knots[L - 5]!;
  const row0 = makeCurve({
    dim: 1,
    basis: U,
    points: Float64Array.from(B.filter((_, k) => k % 3 === 2)),
  });
  const colN0 = makeCurve({
    dim: 1,
    basis: W,
    points: Float64Array.from(Cn.filter((_, k) => k % 3 === 2)),
  });
  const colT0 = makeCurve({
    dim: 1,
    basis: W,
    points: Float64Array.from(Ct.filter((_, k) => k % 3 === 2)),
  });
  const rowTarget = (u: number): number => {
    const p = surfaceDerivatives(plan, u, 0, 1).Sv;
    return (curvePointOf(row0, u) as number) + (hw / 3) * slopeIn(ringN(u, false), p.x, p.y);
  };
  const colTarget = (end: 'nose' | 'tail', w: number): number => {
    const p = surfaceDerivatives(plan, end === 'nose' ? sN : sT, w, 1).Su;
    const N = ringN(end === 'nose' ? noseS(w) : tailS(w), w > 0.5);
    const g = slopeIn(N, p.x, p.y);
    return end === 'nose'
      ? (curvePointOf(colN0, w) as number) + (huN / 3) * g
      : (curvePointOf(colT0, w) as number) - (huT / 3) * g;
  };
  const gu = (i: number): number => greville(U, i);
  const gw = (j: number): number => greville(W, j);
  const range = (a: number, b: number): number[] =>
    Array.from({ length: b - a + 1 }, (_, k) => a + k);

  const chains: ChainReport[] = [];
  const redundancy: Redundancy[] = [];
  const cornerXY = (i: number, j: number): [number, number] => [
    xy[3 * at(i, j)]!,
    xy[3 * at(i, j) + 1]!,
  ];
  const planAt = (u: number, w: number): [number, number] => {
    const p = surfaceDerivatives(plan, u, w, 1).S;
    return [p.x, p.y];
  };
  const drop = (
    corner: Redundancy['corner'],
    u: number,
    w: number,
    miss: number,
    h: number,
  ): void => {
    const [x, y] = planAt(u, w);
    const ci = corner.startsWith('nose') ? 0 : nu - 1;
    const cj = corner.endsWith('+') ? 0 : nw - 1;
    const [cx, cy] = cornerXY(ci, cj);
    redundancy.push({
      corner,
      u,
      w,
      slope: (3 / h) * miss,
      fromCorner: Math.hypot(x - cx, y - cy),
    });
  };

  const rowsFirst = (o.first ?? 'rows') === 'rows';
  const rowParams = rowsFirst ? range(1, nu - 2).map(gu) : range(2, nu - 3).map(gu);
  const colParams = rowsFirst ? range(2, nw - 3).map(gw) : range(1, nw - 2).map(gw);
  const solveRow = (): void => {
    const cons: CurveConstraint<1>[] = [
      { kind: 'point', t: sN, value: Z[at(0, 1)]! },
      { kind: 'point', t: sT, value: Z[at(nu - 1, 1)]! },
    ];
    if (!rowsFirst)
      cons.push(
        { kind: 'derivative', t: sN, order: 1, value: (3 / huN) * (Z[at(1, 1)]! - Z[at(0, 1)]!) },
        {
          kind: 'derivative',
          t: sT,
          order: 1,
          value: (3 / huT) * (Z[at(nu - 1, 1)]! - Z[at(nu - 2, 1)]!),
        },
      );
    const r = collocate('row 1', U, rowParams, rowParams.map(rowTarget), cons);
    chains.push(r.report);
    for (let i = 1; i < nu - 1; i++) {
      Z[at(i, 1)] = r.c[i]!;
      Z[at(i, nw - 2)] = r.c[i]!;
    }
    if (!rowsFirst)
      for (const [k, corner] of [
        [1, 'nose'],
        [nu - 2, 'tail'],
      ] as const) {
        const u = gu(k);
        const miss = (curvePointOf(r.curve, u) as number) - rowTarget(u);
        drop(`${corner} +`, u, 0, miss, hw);
        drop(`${corner} -`, u, 1, miss, hw);
      }
  };
  const solveCol = (end: 'nose' | 'tail'): void => {
    const i = end === 'nose' ? 1 : nu - 2;
    const z0 = Z[at(i, 0)]!;
    const cons: CurveConstraint<1>[] = [
      { kind: 'point', t: 0, value: z0 },
      { kind: 'point', t: 1, value: z0 },
    ];
    if (rowsFirst)
      cons.push(
        { kind: 'derivative', t: 0, order: 1, value: (3 / hw) * (Z[at(i, 1)]! - z0) },
        { kind: 'derivative', t: 1, order: 1, value: (3 / hw) * (z0 - Z[at(i, 1)]!) },
      );
    const r = collocate(
      `column ${i}`,
      W,
      colParams,
      colParams.map((w) => colTarget(end, w)),
      cons,
    );
    chains.push(r.report);
    for (let j = 1; j < nw - 1; j++) Z[at(i, j)] = r.c[j]!;
    if (rowsFirst) {
      const h = end === 'nose' ? huN : huT;
      const u = end === 'nose' ? sN : sT;
      for (const [j, side] of [
        [1, '+'],
        [nw - 2, '-'],
      ] as const) {
        const w = gw(j);
        const miss = (curvePointOf(r.curve, w) as number) - colTarget(end, w);
        drop(`${end} ${side}`, u, w, end === 'nose' ? miss : -miss, h);
      }
    }
  };
  if (g0) {
    // G0 only: no collocation chain at the feet (module comment)
  } else if (rowsFirst) {
    solveRow();
    solveCol('nose');
    solveCol('tail');
  } else {
    solveCol('nose');
    solveCol('tail');
    solveRow();
  }

  // the stringer: the control c on w = 1/2, the spans either side
  const c = range(0, nw - 1).find((j) => Math.abs(gw(j) - 0.5) < GUARD.sameRow)!;
  const hl = 0.5 - W.knots[c]!;
  const hr = W.knots[c + 4]! - 0.5;
  let sigma: Float64Array | null = null;
  let stringerTarget = 0;
  if (o.across !== 'free') {
    const across = o.across;
    const authored = o.stringer === 'authored';
    const ps = range(0, nu - 1).map(gu);
    const vs = ps.map((u) => {
      const d = surfaceDerivatives(plan, u, 0.5, 1, { v: 'left' });
      const [hx, hy] = across(d.S.x);
      return hx * d.Sv.x + (authored ? hy : 0) * d.Sv.y;
    });
    stringerTarget = vs.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const r = collocate('stringer', U, ps, vs, []);
    chains.push(r.report);
    sigma = r.c;
  }

  // the interior columns: a fair solve in w through the rows, rows 0 and 1 held
  const rowW = base.rowW;
  const m = (rowW.length - 1) / 2;
  const zOf = (i: number, k: number): number => zRows[k <= m ? k : 2 * m - k]![i]!;
  // `ties: 'g0'`: one more height row at w = gw(1) and its mirror, the contour rows' construction (module comment)
  const wE = gw(1);
  const wEm = gw(nw - 2);
  let zE: Float64Array | null = null;
  let extraRow: Heights['extraRow'];
  if (g0) {
    const params: number[] = [];
    for (let k = 3; k < U0.knots.length - 4; k++) {
      const a = U0.knots[k]!;
      const b = U0.knots[k + 1]!;
      if (b > a)
        for (let q = 0; q < FILL_LAW_SAMPLES; q++)
          params.push(a + ((b - a) * q) / FILL_LAW_SAMPLES);
    }
    params.push(sT);
    const z = params.map((s) => {
      const p = surfacePoint(plan, s, wE);
      return o.height(p.x, p.y);
    });
    const used = (k: number): boolean => k % 2 === 0 || k === params.length - 1;
    const r = approximateCurve(
      z.filter((_, k) => used(k)),
      1,
      {
        params: params.filter((_, k) => used(k)),
        knots: U0.knots,
        fairness: { bend: LAW_BEND },
      },
    );
    if (!r.ok)
      throw new Error(`heightsOf: extra row law: ${r.issues.map((i) => i.message).join('; ')}`);
    let [fit, held] = [0, 0];
    params.forEach((s, k) => {
      const e = Math.abs((curvePointOf(r.value.curve, s) as number) - z[k]!);
      if (used(k)) fit = Math.max(fit, e);
      else held = Math.max(held, e);
    });
    const c0 = Float64Array.from(
      { length: U0.count },
      (_, i) => r.value.curve.cw[2 * i]! / r.value.curve.cw[2 * i + 1]!,
    );
    zE = ins.length > 0 ? refined(U0, 1, c0, ins) : c0;
    extraRow = { w: wE, fit, held };
  }
  const cons: LinearConstraint[] = g0
    ? [
        { kind: 'point', t: 0, value: 0 },
        { kind: 'point', t: wE, value: 0 },
        ...rowW.map((t) => ({ kind: 'point' as const, t, value: 0 })),
        { kind: 'point', t: wEm, value: 0 },
        { kind: 'point', t: 1, value: 0 },
      ]
    : [
        { kind: 'point', t: 0, value: 0 },
        { kind: 'derivative', t: 0, order: 1, value: 0 },
        ...rowW.map((t) => ({ kind: 'point' as const, t, value: 0 })),
        { kind: 'point', t: 1, value: 0 },
        { kind: 'derivative', t: 1, order: 1, value: 0 },
      ];
  if (sigma !== null)
    for (const side of [c - 1, c + 1])
      cons.push({
        kind: 'raw',
        terms: [
          { cp: side, axis: 0, coeff: 1 },
          { cp: c, axis: 0, coeff: -1 },
        ],
        rhs: 0,
      });
  const target = makeCurve({ dim: 1, basis: W, points: new Float64Array(nw) });
  const prep = prepareFairSolver({
    target,
    dof: makeDofMap(target, []),
    fairness: { bend: 1, on: 'shape', metric: 'parametric' },
    stiffness: 0,
    constraints: cons,
  });
  if (!prep.ok)
    throw new Error(`heightsOf: column solver: ${prep.issues.map((i) => i.message).join('; ')}`);
  const vals = new Float64Array(3 * cons.length);
  const col = new Float64Array(nw * 2);
  let residual = 0;
  for (let i = g0 ? 1 : 2; i < (g0 ? nu - 1 : nu - 2); i++) {
    const z0 = Z[at(i, 0)]!;
    let v: number[];
    if (g0) v = [z0, zE![i]!, ...rowW.map((_, k) => zOf(i, k)), zE![i]!, z0];
    else {
      const d1 = (3 / hw) * (Z[at(i, 1)]! - z0);
      v = [z0, d1, ...rowW.map((_, k) => zOf(i, k)), z0, -d1];
    }
    if (sigma !== null) v.push(-(hl / 3) * sigma[i]!, -(hr / 3) * sigma[i]!);
    v.forEach((x, k) => (vals[3 * k] = x));
    const rep = solveFairInto(prep.value, vals, col);
    residual = Math.max(residual, rep.constraintResidual);
    for (let j = g0 ? 1 : 2; j < (g0 ? nw - 1 : nw - 2); j++) Z[at(i, j)] = col[2 * j]!;
  }

  const pts = new Float64Array(nu * nw * 3);
  for (let k = 0; k < nu * nw; k++) {
    pts[3 * k] = xy[3 * k]!;
    pts[3 * k + 1] = xy[3 * k + 1]!;
    pts[3 * k + 2] = Z[k]!;
  }
  return {
    which: o.which,
    surface: makeSurface({ u: U, v: W, points: pts }),
    sN,
    sT,
    mid: base.mid,
    nose: base.nose,
    tail: base.tail,
    vFoot,
    rowW,
    chains,
    redundancy,
    stringerTarget,
    columns: { rows: prep.value.constraintCount, rank: prep.value.rank, residual },
    law: { held: base.lawHeld, fit: base.lawFit },
    ...(extraRow !== undefined ? { extraRow } : {}),
    ms: performance.now() - t0,
  };
}
