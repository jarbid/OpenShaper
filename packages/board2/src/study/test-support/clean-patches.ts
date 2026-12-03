// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the clean model with one surface per element (docs/design/clean-patches.md,
 * section 2). The body of the board, between the two caps, is built one control column of `K`
 * at a time from the paper's lines (`clean-net.ts`, rules 1 to 4), as a chain of four cubic
 * pieces, one per element:
 *
 *   v in [0, 1]  deck, full width: band edge -, contour lines, stringer (0.5), band edge +
 *   v in [1, 2]  deck rail (+): band edge, the conic's lines, apex
 *   v in [2, 3]  tuck (+): apex, the tuck conic's lines, tuck edge
 *   v in [3, 4]  bottom, full width: tuck edge +, contour lines, stringer (3.5), tuck edge -
 *
 * with a triple knot at each seam (v = 1, 2, 3), so the pieces share only their seam point,
 * and a tie across each seam: `c'(v+) = lam c'(v-)`, `c''(v+) = lam^2 c''(v-)`, which gives the
 * right piece the left one's tangent direction and curvature vector at the seam. The deck and
 * the bottom are mirror-symmetric in y by geom's `mirror` rule, so the minus side's rails (the
 * mirror of the plus side's) meet them in the same way. Each column is the cubic of least
 * bending energy that meets its lines, its ties, its vertical apex and its mirror rule: geom's
 * fair solver, no solver of this file's own.
 *
 * `lam` is either one constant per seam for every column (`'exact'`: the surface's cross
 * derivatives either side of a seam are then exact multiples, G1 and G2 by construction), or
 * each column's own natural ratio (`'column'`: the speed the right piece's lines ask for over
 * the left piece's, so neither piece changes speed at the seam; G1 and G2 then hold exactly at
 * the columns only, and are measured between).
 */
import {
  basisDersInto,
  clampedBasis,
  createScratch,
  findSpan,
  makeCurve,
  makeDofMap,
  prepareFairSolver,
  solveFairInto,
  surfaceFromHomogeneous,
} from '@openshaper/geom';
import type {
  ClampedBasis,
  DofRule,
  FairSolver,
  LinearConstraint,
  NurbsSurface,
} from '@openshaper/geom';
import { linePointsOf } from './clean-net';
import type { Builder } from './clean-net';

/** The seams of the chain, in v. */
export const SEAMS = [1, 2, 3] as const;

export type TieKind = 'exact' | 'column';

/** The chain's layout across: its knots and where each of the paper's lines sits in it. */
export interface ChainLayout {
  readonly V: ClampedBasis;
  /** v of each of the paper's lines (plus side, in `Across.lines` order). */
  readonly lineV: readonly number[];
  /** Index in the paper's lines of the deck's last line before the band edge, etc. */
  readonly around: readonly (readonly [number, number, number])[];
  /** Control-point index of each seam's shared point. */
  readonly seamCp: readonly number[];
  /** The deck's and the bottom's control-point ranges (inclusive). */
  readonly deck: readonly [number, number];
  readonly bottom: readonly [number, number];
}

/**
 * The chain's layout for contour fractions `gs` and conic parameters `railTs`, `tuckTs` (the
 * paper's), with a spare knot in each piece's first and last span.
 */
export function chainLayout(
  gs: readonly number[],
  railTs: readonly number[],
  tuckTs: readonly number[],
): ChainLayout {
  const lineV: number[] = [];
  lineV.push(0.5);
  for (const g of gs) lineV.push(0.5 + g / 2);
  lineV.push(1);
  for (const t of railTs) lineV.push(1 + t);
  lineV.push(2);
  for (const t of [...tuckTs].reverse()) lineV.push(2 + (1 - t));
  lineV.push(3);
  for (const g of [...gs].reverse()) lineV.push(3 + (1 - g) / 2);
  lineV.push(3.5);
  const G = gs.length;
  const be = 1 + G;
  const ap = be + railTs.length + 1;
  const te = ap + tuckTs.length + 1;
  // the deck's and bottom's knots: every line on both sides of the stringer
  const deckK = [0.5, ...gs.flatMap((g) => [0.5 - g / 2, 0.5 + g / 2])];
  const bottomK = deckK.map((v) => v + 3);
  const railK = railTs.map((t) => 1 + t);
  const tuckK = tuckTs.map((t) => 2 + (1 - t));
  const spare = (a: number, b: number): number => 0.5 * (a + b);
  const gMax = Math.max(...gs);
  const tMin = Math.min(...railTs);
  const tMax = Math.max(...railTs);
  const uMin = Math.min(...tuckTs);
  const uMax = Math.max(...tuckTs);
  const interior = [
    ...deckK,
    spare(0, 0.5 - gMax / 2),
    spare(0.5 + gMax / 2, 1),
    1,
    1,
    1,
    ...railK,
    spare(1, 1 + tMin),
    spare(1 + tMax, 2),
    2,
    2,
    2,
    ...tuckK,
    spare(2, 3 - uMax),
    spare(3 - uMin, 3),
    3,
    3,
    3,
    ...bottomK,
    spare(3, 3.5 - gMax / 2),
    spare(3.5 + gMax / 2, 4),
  ].sort((a, b) => a - b);
  const V = clampedBasis(3, [0, 0, 0, 0, ...interior, 4, 4, 4, 4]);
  // the shared control point of a triple knot at v: the knot's first index minus one... read
  // off the knot vector: the control point whose Greville abscissa is v
  const seamCp = SEAMS.map((v) => {
    const k = V.knots;
    for (let i = 0; i < V.count; i++) if ((k[i + 1]! + k[i + 2]! + k[i + 3]!) / 3 === v) return i;
    throw new Error(`no control point at the seam ${v}`);
  });
  return {
    V,
    lineV,
    around: [
      [be - 1, be, be + 1],
      [ap - 1, ap, ap + 1],
      [te - 1, te, te + 1],
    ],
    seamCp,
    deck: [0, seamCp[0]!],
    bottom: [seamCp[2]!, V.count - 1],
  };
}

/** One-sided basis derivatives (orders 1 and 2) at `v`: `[cp, d1, d2][]`. */
function oneSided(V: ClampedBasis, v: number, side: 'left' | 'right'): [number, number, number][] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  const span = findSpan(V, v, side);
  const out = new Float64Array(3 * 4);
  basisDersInto(V, span, v, 2, out, 0, sc);
  const r: [number, number, number][] = [];
  for (let j = 0; j <= 3; j++) r.push([span - 3 + j, out[4 + j]!, out[8 + j]!]);
  return r;
}

/** The raw rows of the tie at seam `v` with ratio `lam`: three per order, zero right-hand side. */
function tieRows(V: ClampedBasis, v: number, lam: number): LinearConstraint[] {
  const L = oneSided(V, v, 'left');
  const R = oneSided(V, v, 'right');
  const rows: LinearConstraint[] = [];
  for (const order of [1, 2] as const) {
    const f = order === 1 ? lam : lam * lam;
    const acc = new Map<number, number>();
    for (const [cp, d1, d2] of R) acc.set(cp, (acc.get(cp) ?? 0) + (order === 1 ? d1 : d2));
    for (const [cp, d1, d2] of L) acc.set(cp, (acc.get(cp) ?? 0) - f * (order === 1 ? d1 : d2));
    for (const axis of [0, 1, 2] as const) {
      const terms = [...acc.entries()]
        .filter(([, c]) => c !== 0)
        .map(([cp, coeff]) => ({ cp, axis, coeff }));
      rows.push({ kind: 'raw', terms, rhs: 0 });
    }
  }
  return rows;
}

/**
 * How each piece's bending energy is weighed: `'parametric'` integrates in each piece's own v,
 * so a piece 25 cm wide and one 1 mm wide, both spanning one unit of v, are weighed very
 * differently and the wide one's energy decides the narrow one's shape; `'scaled'` (geom's
 * metric) weighs each knot span by a reference column's speed there, so every piece's energy
 * is near its arc-length form.
 */
export type ChainMetric = 'parametric' | 'scaled';

/**
 * A column's reference for the scaled metric: its line points (both sides of the deck and the
 * bottom, by mirror) joined by straight segments in v, read at each control point's Greville
 * abscissa. It only weighs the energy's spans; the solve does not move toward it.
 */
export function chainReference(lay: ChainLayout, pts: Float64Array): Float64Array {
  const nl = lay.lineV.length;
  const at: [number, number, number, number][] = [];
  for (let l = 0; l < nl; l++) {
    const v = lay.lineV[l]!;
    const P: [number, number, number, number] = [v, pts[3 * l]!, pts[3 * l + 1]!, pts[3 * l + 2]!];
    at.push(P);
    // the mirror side of the deck (v below 0.5) and of the bottom (v above 3.5)
    if (v > 0.5 && v <= 1) at.push([1 - v, P[1], -P[2], P[3]]);
    if (v >= 3 && v < 3.5) at.push([7 - v, P[1], -P[2], P[3]]);
  }
  at.sort((a, b) => a[0] - b[0]);
  const V = lay.V;
  const out = new Float64Array(3 * V.count);
  for (let j = 0; j < V.count; j++) {
    const g = (V.knots[j + 1]! + V.knots[j + 2]! + V.knots[j + 3]!) / 3;
    let k = 0;
    while (k + 2 < at.length && at[k + 1]![0] < g) k++;
    const [v0, x0, y0, z0] = at[k]!;
    const [v1, x1, y1, z1] = at[k + 1]!;
    const f = v1 > v0 ? Math.min(1, Math.max(0, (g - v0) / (v1 - v0))) : 0;
    out[3 * j] = x0 + f * (x1 - x0);
    out[3 * j + 1] = y0 + f * (y1 - y0);
    out[3 * j + 2] = z0 + f * (z1 - z0);
  }
  return out;
}

/**
 * A column's fair solve for seam ratios `lams` (one per seam); with `ref` (a column's
 * {@link chainReference}) the energy is geom's scaled metric on that reference's speeds.
 */
export function chainSolver(
  lay: ChainLayout,
  lams: readonly number[],
  ref?: Float64Array,
): FairSolver {
  const V = lay.V;
  const target = makeCurve({ dim: 3, basis: V, points: ref ?? new Float64Array(V.count * 3) });
  const rules: DofRule[] = [];
  const plane = { normal: { x: 0, y: 1, z: 0 }, d: 0 };
  // the plus side's control points are the masters: v above 0.5 in the deck, below 3.5 in the bottom
  for (const [a, b, plusHigh] of [
    [lay.deck[0], lay.deck[1], true],
    [lay.bottom[0], lay.bottom[1], false],
  ] as const) {
    const n = b - a + 1;
    for (let j = 0; j < Math.floor(n / 2); j++) {
      const lo = a + j;
      const hi = b - j;
      rules.push(
        plusHigh
          ? { kind: 'mirror', cp: lo, master: hi, plane }
          : { kind: 'mirror', cp: hi, master: lo, plane },
      );
    }
    if (n % 2 === 1) rules.push({ kind: 'fixAxes', cp: a + (n - 1) / 2, axes: 2 });
  }
  const constraints: LinearConstraint[] = [
    ...lay.lineV.map((t) => ({ kind: 'point' as const, t, value: { x: 0, y: 0, z: 0 } })),
    { kind: 'tangentDirection', t: 2, direction: { x: 0, y: 0, z: 1 } },
    ...SEAMS.flatMap((v, k) => tieRows(V, v, lams[k]!)),
  ];
  const r = prepareFairSolver({
    target,
    dof: makeDofMap(target, rules),
    fairness: { bend: 1, on: 'shape', metric: ref === undefined ? 'parametric' : 'scaled' },
    stiffness: 0,
    constraints,
  });
  if (!r.ok) throw new Error(`chain solver: ${r.issues.map((i) => i.message).join('; ')}`);
  return r.value;
}

/** The constraint count of a chain solve (its values array holds three per constraint). */
export const chainConstraints = (lay: ChainLayout): number =>
  lay.lineV.length + 1 + 6 * SEAMS.length;

/**
 * The natural ratio at each seam of column `i`, from its line points `pts` (paper order,
 * `[x, y, z]` each): the right piece's chord to its first line over its v step, over the left
 * piece's chord from its last line, over its v step.
 */
export function naturalLams(lay: ChainLayout, pts: Float64Array): number[] {
  const d = (a: number, b: number): number =>
    Math.hypot(
      pts[3 * a]! - pts[3 * b]!,
      pts[3 * a + 1]! - pts[3 * b + 1]!,
      pts[3 * a + 2]! - pts[3 * b + 2]!,
    );
  return lay.around.map(([l, s, r]) => {
    const left = d(l, s) / (lay.lineV[s]! - lay.lineV[l]!);
    const right = d(r, s) / (lay.lineV[r]! - lay.lineV[s]!);
    return right / left;
  });
}

/** The body net: every column of `K` as a chain. */
export interface Chain {
  readonly lay: ChainLayout;
  readonly kind: TieKind;
  readonly metric: ChainMetric;
  /** Seam ratios per column, `[i * 3 + seam]`. */
  readonly lams: Float64Array;
  /** The net (u on `K`, v on the chain's knots), homogeneous control points u-major. */
  readonly cw: Float64Array;
  readonly net: NurbsSurface;
  /** Largest constraint residual of any column (cm). */
  readonly residual: number;
  /** The solvers in use: one (exact) or one per column. */
  readonly solvers: readonly FairSolver[];
  readonly ms: { readonly factor: number; readonly columns: number };
}

/**
 * The body as chains, on the paper's builder `b` (its normals already set by `buildColumns`).
 * `body` is the s-range whose columns set the exact kind's constant ratios (their median).
 */
export function buildChain(
  b: Builder,
  lay: ChainLayout,
  kind: TieKind,
  body: [number, number],
  metric: ChainMetric = 'parametric',
): Chain {
  const K = b.design.K;
  const nu = K.count;
  const nl = lay.lineV.length;
  const pts = new Float64Array(3 * (b.across.ncons + 4));
  const lams = new Float64Array(nu * 3);
  const linePts: Float64Array[] = [];
  for (let i = 0; i < nu; i++) {
    linePointsOf(b, i, pts);
    linePts.push(pts.slice(0, 3 * nl));
    naturalLams(lay, pts).forEach((l, k) => (lams[3 * i + k] = l));
  }
  // a tip column's panel can be a point, so its ratio is 0 or infinite: such a column (inside a
  // cap, where the body's columns are not used) takes the nearest column's finite ratio
  for (let k = 0; k < 3; k++) {
    const ok = (i: number): boolean => Number.isFinite(lams[3 * i + k]!) && lams[3 * i + k]! > 0;
    for (let i = 0; i < nu; i++) {
      if (ok(i)) continue;
      let d = 1;
      while (!ok(i + d) && !ok(i - d)) d++;
      lams[3 * i + k] = ok(i + d) ? lams[3 * (i + d) + k]! : lams[3 * (i - d) + k]!;
    }
  }
  const greville = (i: number): number => (K.knots[i + 1]! + K.knots[i + 2]! + K.knots[i + 3]!) / 3;
  const t0 = performance.now();
  const solvers: FairSolver[] = [];
  if (kind === 'exact') {
    const med = [0, 1, 2].map((k) => {
      const v: number[] = [];
      for (let i = 0; i < nu; i++) {
        const g = greville(i);
        if (g >= body[0] && g <= body[1]) v.push(lams[3 * i + k]!);
      }
      v.sort((x, y) => x - y);
      return v[Math.floor(v.length / 2)]!;
    });
    for (let i = 0; i < nu; i++) for (let k = 0; k < 3; k++) lams[3 * i + k] = med[k]!;
  }
  if (kind === 'exact' && metric === 'parametric')
    solvers.push(chainSolver(lay, [...lams.subarray(0, 3)]));
  else
    for (let i = 0; i < nu; i++)
      solvers.push(
        chainSolver(
          lay,
          [...lams.subarray(3 * i, 3 * i + 3)],
          metric === 'scaled' ? chainReference(lay, linePts[i]!) : undefined,
        ),
      );
  const one = solvers.length === 1;
  const t1 = performance.now();
  const nv = lay.V.count;
  const cw = new Float64Array(nu * nv * 4);
  const values = new Float64Array(3 * chainConstraints(lay));
  const col = new Float64Array(nv * 4);
  let residual = 0;
  for (let i = 0; i < nu; i++) {
    values.fill(0);
    values.set(linePts[i]!);
    const rep = solveFairInto(solvers[one ? 0 : i]!, values, col);
    residual = Math.max(residual, rep.constraintResidual);
    cw.set(col, i * nv * 4);
  }
  const t2 = performance.now();
  return {
    lay,
    kind,
    metric,
    lams,
    cw,
    net: surfaceFromHomogeneous({ u: K, v: lay.V, cw }),
    residual,
    solvers,
    ms: { factor: t1 - t0, columns: t2 - t1 },
  };
}

/** Re-solves columns `cols` of a chain into its control net (for edits), returning the new net. */
export function resolveColumns(
  ch: Chain,
  b: Builder,
  cols: readonly number[],
  values: Float64Array,
  col: Float64Array,
): NurbsSurface {
  const nl = ch.lay.lineV.length;
  const nv = ch.lay.V.count;
  const pts = new Float64Array(3 * (b.across.ncons + 4));
  for (const i of cols) {
    linePointsOf(b, i, pts);
    values.fill(0);
    values.set(pts.subarray(0, 3 * nl));
    solveFairInto(ch.solvers[ch.solvers.length === 1 ? 0 : i]!, values, col);
    ch.cw.set(col, i * nv * 4);
  }
  return surfaceFromHomogeneous({ u: b.design.K, v: ch.lay.V, cw: ch.cw });
}
