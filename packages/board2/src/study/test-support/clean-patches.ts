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
  boundaryCurve,
  clampedBasis,
  createScratch,
  curveFromHomogeneous,
  curvePoint,
  findSpan,
  isoCurve,
  surfacePoint,
  makeCurve,
  makeBrep,
  makeDofMap,
  makeSurface,
  orientBrep,
  prepareFairSolver,
  refineKnots,
  reparameterizeSurface,
  removeKnot,
  reparameterize,
  reverseCurve,
  solveFairInto,
  splitSurface,
  subCurve,
  surfaceFromHomogeneous,
  transformCurve,
  transformSurface,
} from '@openshaper/geom';
import type {
  Affine3,
  Brep,
  BrepCoedge,
  BrepFace,
  ClampedBasis,
  ClampedCurve,
  DofRule,
  FairSolver,
  LinearConstraint,
  NurbsCurve,
  NurbsSurface,
  Point3,
  Tolerances,
} from '@openshaper/geom';
import type { RailsBoard } from '../../trim/board';
import { CLEAN_BUDGET } from './clean-budget';
import { linePointsOf } from './clean-net';
import type { Builder } from './clean-net';

/** The seams of the chain, in v. */
export const SEAMS = [1, 2, 3] as const;

export type TieKind = 'exact' | 'column';

/**
 * How the apex seam (v = 2, where the rail's tangent is vertical) is tied. `'tied'` is the
 * column's own speed ratio: G2 across a triple knot, two pieces that meet smoothly. `'c2'` is
 * ratio 1 in every column, which is exactly the C2 subspace of the triple-knot space: the net
 * then is one cubic across the apex and {@link removeKnotV} takes the double knot out, so the
 * rail is one polynomial piece from the band edge to the tuck edge.
 */
export type ApexKind = 'tied' | 'c2';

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

/** The tie orders a seam holds: 1 the tangent rows, 2 the curvature rows. */
export type TieOrders = readonly (1 | 2)[];

/** Every tie: what every seam holds unless a study says otherwise. */
const ALL_ORDERS: TieOrders = [1, 2];

/**
 * The raw rows of the tie at seam `v` with ratio `lam`: three per order held (`orders`, both by
 * default), zero right-hand side. A seam that holds fewer orders is the study's proxy for a
 * crease with angle 0 (docs/design/crease-probe.md).
 */
export function tieRows(
  V: ClampedBasis,
  v: number,
  lam: number,
  orders: TieOrders = ALL_ORDERS,
): LinearConstraint[] {
  const L = oneSided(V, v, 'left');
  const R = oneSided(V, v, 'right');
  const rows: LinearConstraint[] = [];
  for (const order of orders) {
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
 * The two raw rows that make the left-hand derivative at seam `v` vertical (its x and y parts
 * zero): the apex's rule on the rail side, which the tangent tie otherwise carries over from the
 * tuck side's own constraint.
 */
function leftVerticalRows(V: ClampedBasis, v: number): LinearConstraint[] {
  const L = oneSided(V, v, 'left');
  return ([0, 1] as const).map((axis) => ({
    kind: 'raw' as const,
    terms: L.filter(([, d1]) => d1 !== 0).map(([cp, d1]) => ({ cp, axis, coeff: d1 })),
    rhs: 0,
  }));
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
 * {@link chainReference}) the energy is geom's scaled metric on that reference's speeds. `keep`
 * lists, per seam, the tie orders it holds (every order by default; see {@link CreaseSpec}).
 */
export function chainSolver(
  lay: ChainLayout,
  lams: readonly number[],
  ref?: Float64Array,
  keep?: readonly TieOrders[],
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
    ...SEAMS.flatMap((v, k) => tieRows(V, v, lams[k]!, keep?.[k])),
    // without the apex's tangent tie the rail side no longer inherits its vertical tangent
    ...(keep?.[1] !== undefined && !keep[1].includes(1) ? leftVerticalRows(V, SEAMS[1]) : []),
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

/**
 * A stretch of columns, from s `from` on (by each column's Greville abscissa), whose seams hold
 * only some of their ties: `keep` has one entry per seam (band edge, apex, tuck edge). A study
 * of what a crease seam would not need (docs/design/crease-probe.md); without it every column
 * holds every tie.
 */
export interface CreaseSpec {
  readonly from: number;
  readonly keep: readonly TieOrders[];
}

/** The body net: every column of `K` as a chain. */
export interface Chain {
  readonly lay: ChainLayout;
  readonly kind: TieKind;
  readonly metric: ChainMetric;
  readonly apex: ApexKind;
  /** The masked stretch, if any (see {@link CreaseSpec}). */
  readonly crease?: CreaseSpec;
  /** Seam ratios per column, `[i * 3 + seam]`. */
  readonly lams: Float64Array;
  /** The net (u on `K`, v on the chain's knots), homogeneous control points u-major. */
  readonly cw: Float64Array;
  /** The net as built; after {@link rebuildColumns}, the net it returns. */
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
  crease?: CreaseSpec,
  apex: ApexKind = 'tied',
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
  if (apex === 'c2') for (let i = 0; i < nu; i++) lams[3 * i + 1] = 1;
  // a masked stretch needs each column's own solver, whatever the kind
  const keepAt = (i: number): readonly TieOrders[] | undefined =>
    crease !== undefined && greville(i) >= crease.from ? crease.keep : undefined;
  if (kind === 'exact' && metric === 'parametric' && crease === undefined)
    solvers.push(chainSolver(lay, [...lams.subarray(0, 3)]));
  else
    for (let i = 0; i < nu; i++)
      solvers.push(
        chainSolver(
          lay,
          [...lams.subarray(3 * i, 3 * i + 3)],
          metric === 'scaled' ? chainReference(lay, linePts[i]!) : undefined,
          keepAt(i),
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
    apex,
    ...(crease !== undefined ? { crease } : {}),
    lams,
    cw,
    net: surfaceFromHomogeneous({ u: K, v: lay.V, cw }),
    residual,
    solvers,
    ms: { factor: t1 - t0, columns: t2 - t1 },
  };
}

/**
 * Re-builds columns `cols` of a chain after an edit (the builder's normals already updated): the
 * columns' line points, and, where the construction depends on them (a per-column ratio, or the
 * scaled energy's reference), their own solver again; then their solves. Returns the new net.
 */
export function rebuildColumns(ch: Chain, b: Builder, cols: readonly number[]): NurbsSurface {
  const lay = ch.lay;
  const nl = lay.lineV.length;
  const nv = lay.V.count;
  const pts = new Float64Array(3 * (b.across.ncons + 4));
  const values = new Float64Array(3 * chainConstraints(lay));
  const col = new Float64Array(nv * 4);
  const solvers = ch.solvers as FairSolver[];
  const K = b.design.K;
  const greville = (i: number): number => (K.knots[i + 1]! + K.knots[i + 2]! + K.knots[i + 3]!) / 3;
  for (const i of cols) {
    linePointsOf(b, i, pts);
    if (solvers.length > 1) {
      const lams =
        ch.kind === 'column' ? naturalLams(lay, pts) : [...ch.lams.subarray(3 * i, 3 * i + 3)];
      if (lams.every((l) => Number.isFinite(l) && l > 0))
        for (let k = 0; k < 3; k++) ch.lams[3 * i + k] = lams[k]!;
      if (ch.apex === 'c2') ch.lams[3 * i + 1] = 1;
      solvers[i] = chainSolver(
        lay,
        [...ch.lams.subarray(3 * i, 3 * i + 3)],
        ch.metric === 'scaled' ? chainReference(lay, pts) : undefined,
        ch.crease !== undefined && greville(i) >= ch.crease.from ? ch.crease.keep : undefined,
      );
    }
    values.fill(0);
    values.set(pts.subarray(0, 3 * nl));
    solveFairInto(solvers[solvers.length === 1 ? 0 : i]!, values, col);
    ch.cw.set(col, i * nv * 4);
  }
  return surfaceFromHomogeneous({ u: b.design.K, v: lay.V, cw: ch.cw });
}

/**
 * The surface with the interior v-knot `t` taken out `times` times, one u-column at a time: a
 * column (a fixed control index in u) is a curve in v, and geom's removal (P&T A5.8, certified by
 * `deviationBound`) takes the knot out of it. The surface moves by at most the largest column's
 * deviation, because u's basis functions are non-negative and sum to one (so the net must be
 * polynomial). Every column must give the knot up every time asked, so that all stay on one v
 * basis; if one does not, `removed` is the least any column did, `failed` lists the columns that
 * fell short and `net` is the surface as it was.
 */
export function removeKnotV(
  s: NurbsSurface,
  t: number,
  times: number,
  tol?: Partial<Tolerances>,
): {
  readonly net: NurbsSurface;
  readonly removed: number;
  readonly maxDeviation: number;
  readonly failed: readonly number[];
} {
  if (s.rational) throw new Error('removeKnotV: the deviation bound needs a polynomial net');
  const nu = s.u.count;
  const nv = s.v.count;
  const vb = s.v as ClampedBasis;
  const out: ClampedCurve<3>[] = [];
  const failed: number[] = [];
  let removed = times;
  let maxDeviation = 0;
  for (let i = 0; i < nu; i++) {
    const c = curveFromHomogeneous({
      dim: 3,
      basis: vb,
      cw: Array.prototype.slice.call(s.cw, i * nv * 4, (i + 1) * nv * 4) as number[],
    });
    const r = removeKnot(c, t, times, tol);
    if (r.removed < times) failed.push(i);
    removed = Math.min(removed, r.removed);
    maxDeviation = Math.max(maxDeviation, r.maxDeviation);
    out.push(r.curve);
  }
  if (failed.length > 0) return { net: s, removed, maxDeviation, failed };
  const knots = out[0]!.basis.knots;
  const nv2 = out[0]!.basis.count;
  const cw = new Float64Array(nu * nv2 * 4);
  out.forEach((c, i) => {
    if (c.basis.count !== nv2 || c.basis.knots.some((k, j) => k !== knots[j]))
      throw new Error(`removeKnotV: column ${i} left a different knot vector than column 0`);
    cw.set(c.cw, i * nv2 * 4);
  });
  return {
    net: surfaceFromHomogeneous({ u: s.u, v: out[0]!.basis, cw }),
    removed,
    maxDeviation,
    failed,
  };
}

// ---------------------------------------------------------------------------------------------
// The caps
// ---------------------------------------------------------------------------------------------

/** The plane y = 0 as an affine map: the mirror of the plus side. */
const MIRROR: Affine3 = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0];

/** The distinct interior knots of a clamped basis, each repeated by its multiplicity. */
const interiorKnots = (b: ClampedBasis): number[] =>
  Array.from(b.knots.slice(b.degree + 1, b.knots.length - b.degree - 1));

/** `c` (on [a, b] of its parameter) carried onto [c0, c1] affinely, reversed when `c0 > c1`. */
function carried<C extends NurbsCurve>(c: C, a: number, b: number, c0: number, c1: number): C {
  let piece = subCurve(c, a, b) as unknown as C;
  if (c0 > c1) piece = reverseCurve(piece);
  return reparameterize(piece, [Math.min(c0, c1), Math.max(c0, c1)]);
}

/**
 * The control points (x, y, z) of `c` refined onto the clamped knots `knots` (a superset of its
 * own). Knots that agree within 1e-9 of the domain are the same knot: carrying a curve onto a
 * new domain (reversal, affine map) moves its knots by rounding.
 */
function onKnots(c: NurbsCurve<3>, knots: Float64Array): Float64Array {
  const near = 1e-9;
  const own = Array.from(c.basis.knots);
  const add: number[] = [];
  const used = new Uint8Array(own.length);
  for (const k of knots) {
    const m = own.findIndex((x, i) => !used[i] && Math.abs(x - k) < near);
    if (m >= 0) used[m] = 1;
    else add.push(k);
  }
  if (used.some((u) => u === 0)) throw new Error('a knot of the curve is not in the target knots');
  const r =
    add.length > 0
      ? refineKnots(
          c,
          add.sort((x, y) => x - y),
        )
      : c;
  if (r.basis.count * 1 !== knots.length - 4) throw new Error('refined count differs');
  const out = new Float64Array(3 * r.basis.count);
  for (let i = 0; i < r.basis.count; i++) {
    const w = r.cw[4 * i + 3]!;
    out[3 * i] = r.cw[4 * i]! / w;
    out[3 * i + 1] = r.cw[4 * i + 1]! / w;
    out[3 * i + 2] = r.cw[4 * i + 2]! / w;
  }
  return out;
}

/**
 * The k-th derivative along u of `S` at `u0`, as a curve in v on `S.v` (polynomial surfaces):
 * its control points are the rows' combination by the u-basis derivatives there.
 */
function alongDerivative(S: NurbsSurface, u0: number, k: 0 | 1 | 2): NurbsCurve<3> {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  const span = findSpan(S.u, u0);
  const d = new Float64Array(3 * 4);
  basisDersInto(S.u, span, u0, 2, d, 0, sc);
  const nv = S.v.count;
  const pts = new Float64Array(3 * nv);
  for (let j = 0; j < nv; j++)
    for (let a = 0; a <= 3; a++) {
      const i = span - 3 + a;
      const c = d[4 * k + a]!;
      for (let x = 0; x < 3; x++)
        pts[3 * j + x] = pts[3 * j + x]! + c * S.cw[4 * (i * nv + j) + x]!;
    }
  return makeCurve({ dim: 3, basis: S.v, points: pts });
}

/** Options of {@link buildCap}. */
export interface CapSpec {
  /** Which tip: the nose (s from 0 to `sc`) or the tail (s from `sc` to 1). */
  readonly end: 'nose' | 'tail';
  /** The cap seam's s. */
  readonly sc: number;
  /** The paper's stringer lines (deck, bottom) as curves in s, for the stations. */
  readonly deckStringer: NurbsCurve<3>;
  readonly bottomStringer: NurbsCurve<3>;
  /**
   * Stations per side, at fractions k / (n + 1) of the way from the seam to the tip (on a
   * notched tail, to the crotch). Default 3, and `3 + spareW` on a notched tail. The middle
   * column has `7 + 2 spareW` degrees of freedom in x for the stations' `2 n` conditions (of
   * the default knots: the scan of section 5 conflicts exactly where `n > 3 + spareW`), so
   * four stations conflict with no spare knot, as on the Shortboard's nose.
   */
  readonly stations?: number;
  /** Spare knots in w added in each half. Default 0, and 2 on a notched tail. */
  readonly spareW?: number;
}

/** A cap: its sheet, its two faces (above and below the outline) and what its solve took. */
export interface Cap {
  readonly sheet: NurbsSurface;
  readonly upper: NurbsSurface;
  readonly lower: NurbsSurface;
  readonly solver: FairSolver;
  readonly values: Float64Array;
  readonly residual: number;
  readonly controls: number;
  readonly ms: { readonly factor: number; readonly solve: number };
  /** The apex ratio used across the cap's apex row. */
  readonly lamApex: number;
  /** The largest deviation of removing the apex line's tip knot once (cm): rounding. */
  readonly apexRemoval: number;
}

/**
 * A cap (docs/design/clean-patches.md, section 2): one sheet over the tip, `u` round the tip
 * from the plus side's rail end (0) to the minus side's (1), `w` from the deck end (0) over the
 * tip to the bottom end (1), faired by geom between: its four edges (the body's end column,
 * exact), the body's first and second derivatives along s at the seam (exact ties, except in a
 * 3 x 3 block of control points at each corner), the apex line as its row at `w = 1/2` (exact)
 * with the sheet vertical below it and the body's apex tie across it, the stringer stations, and
 * mirror symmetry across `u = 1/2`.
 *
 * `S` is the body's chain net (u on `K`, v on the chain's knots, `SEAMS` at 1, 2, 3).
 */
export function buildCap(S: NurbsSurface, o: CapSpec): Cap {
  const nose = o.end === 'nose';
  const sc = o.sc;
  const len = nose ? sc : 1 - sc;
  const lamC = 2 * len;
  // the direction along s that leads into the cap
  const into = nose ? -1 : 1;
  const tip = nose ? 0 : 1;
  // On a notched tail the stringer ends at the crotch, short of the apex line's end: the middle
  // of the cap runs the stringer from the seam to there. Along w the ties then use the s
  // length that run takes (`lamW`), so the stringer's speed at the seam is the one the run needs
  // (`lamC` would send it past the crotch and back, a fold). Elsewhere `lamW` is `lamC`.
  const apexLine = isoCurve(S, 'v', 2);
  const sEnd = stringerEnd(o.deckStringer, apexLine, sc, tip);
  const lamW = 2 * Math.abs(sEnd - sc);
  // A notched tip is pinned more tightly. With three stations per side the meridian between the
  // last station and the apex (the crotch's end face, a short wall between two edge rounds) is
  // left to fairness alone, and under the apex tie's second-derivative ratio fairness backtracks
  // into the V there, by up to 3 mm. Two spare knots in w in each half and as many stations as
  // the middle column has freedom for (`3 + spare`: one more and the solver drops a condition)
  // pin it: a stable region of the scan in section 5, not a single cell.
  const notched = sEnd !== tip;
  // --- knots ---------------------------------------------------------------------------------
  const Vc = S.v as ClampedBasis;
  const deckIn = interiorKnots(Vc).filter((k) => k > 0 && k < 1);
  const railIn = interiorKnots(Vc).filter((k) => k > 1 && k < 3);
  const Kc = S.u as ClampedBasis;
  // the outline's knots inside the cap, carried onto u in (0, 1/2) and mirrored
  const sIn = [...new Set(interiorKnots(Kc))].filter((k) => (nose ? k < sc : k > sc));
  const uOf = (s: number): number => (0.5 * Math.abs(s - sc)) / len;
  const uOut = sIn.map(uOf).filter((u) => u > 0 && u < 0.5);
  const uSet = new Map<number, number>();
  const bump = (k: number, m: number): void => {
    uSet.set(k, Math.max(uSet.get(k) ?? 0, m));
  };
  // the deck's knots across (u = 1 - v) and the bottom's (u = v - 3) are the same set by the
  // chain's symmetric layout; the deck's are used
  for (const k of deckIn) bump(1 - k, deckIn.filter((x) => x === k).length);
  for (const u of uOut) {
    bump(u, 1);
    bump(1 - u, 1);
  }
  bump(0.5, 2);
  const uInterior = [...uSet.entries()].flatMap(([k, m]) => Array<number>(m).fill(k));
  uInterior.sort((a, b) => a - b);
  const U = clampedBasis(3, [0, 0, 0, 0, ...uInterior, 1, 1, 1, 1]);
  const wInterior = railIn.map((v) => (v - 1) / 2);
  const spare = o.spareW ?? (notched ? 2 : 0);
  for (let q = 1; q <= spare; q++) {
    wInterior.push((0.5 * q) / (spare + 1));
    wInterior.push(0.5 + (0.5 * q) / (spare + 1));
  }
  wInterior.sort((a, b) => a - b);
  const W = clampedBasis(3, [0, 0, 0, 0, ...wInterior, 1, 1, 1, 1]);
  const nu = U.count;
  const nw = W.count;
  const cp = (i: number, j: number): number => i * nw + j;
  // --- the edges and the ties' rows ------------------------------------------------------------
  const rows = [0, 1, 2].map((k) => alongDerivative(S, sc, k as 0 | 1 | 2));
  // deck end: u = 1 - v on v in [0, 1]; bottom end: u = v - 3 on [3, 4]; rail end: w = (v - 1) / 2
  const Uk = Float64Array.from(U.knots);
  const Wk = Float64Array.from(W.knots);
  const deckRows = rows.map((c) => onKnots(carried(c, 0, 1, 1, 0), Uk));
  const bottomRows = rows.map((c) => onKnots(carried(c, 3, 4, 0, 1), Uk));
  const railRows = rows.map((c) => onKnots(carried(c, 1, 3, 0, 1), Wk));
  const target = new Float64Array(3 * nu * nw);
  const fixed = new Uint8Array(nu * nw);
  const put = (i: number, j: number, x: number, y: number, z: number): void => {
    target[3 * cp(i, j)] = x;
    target[3 * cp(i, j) + 1] = y;
    target[3 * cp(i, j) + 2] = z;
    fixed[cp(i, j)] = 1;
  };
  /**
   * The three control points next to an end, from the end's position `P` and the derivatives
   * along s `D1`, `D2` there (control values of the rows), with `h1`, `h2` the distances from the
   * end to its first two interior knots: `C' = into lamC D1`, `C'' = lamC^2 D2` along the
   * direction that enters the cap.
   */
  const ends = (
    P: Float64Array,
    D1: Float64Array,
    D2: Float64Array,
    k: number,
    h1: number,
    h2: number,
    lam: number = lamC,
  ): number[][] => {
    const c1 = [0, 1, 2].map((x) => into * lam * D1[3 * k + x]!);
    const c2 = [0, 1, 2].map((x) => lam * lam * D2[3 * k + x]!);
    const p0 = [0, 1, 2].map((x) => P[3 * k + x]!);
    const p1 = p0.map((v, x) => v + (h1 / 3) * c1[x]!);
    const q1 = c1.map((v, x) => v + (h1 / 2) * c2[x]!);
    const p2 = p1.map((v, x) => v + (h2 / 3) * q1[x]!);
    return [p0, p1, p2];
  };
  const w1 = W.knots[4]!;
  const w2 = W.knots[5]!;
  const wl1 = 1 - W.knots[nw - 1]!;
  const wl2 = 1 - W.knots[nw - 2]!;
  const u1 = U.knots[4]!;
  const u2 = U.knots[5]!;
  // U is symmetric with an even count (a double knot at the tip), so the columns pair exactly
  if (nu % 2 !== 0) throw new Error('the cap needs an even count of columns');
  const half = nu / 2;
  // A corner block: the 3 x 3 control points at a corner of the cap. There the ties from the
  // two sides at the corner disagree (a three-sheet corner), so no tie is applied inside it:
  // its edge points are the edges' positions, its four inner points are left to the energy.
  const inBlock = (i: number, j: number): boolean =>
    (i <= 2 || i >= nu - 3) && (j <= 2 || j >= nw - 3);
  // ties first: the deck end's and the bottom end's second and third rows, plus half of u
  for (let i = 0; i < half; i++) {
    const d = ends(deckRows[0]!, deckRows[1]!, deckRows[2]!, i, w1, w2, lamW);
    const b = ends(bottomRows[0]!, bottomRows[1]!, bottomRows[2]!, i, wl1, wl2, lamW);
    for (let r = 1; r < 3; r++) {
      if (!inBlock(i, r)) put(i, r, d[r]![0]!, d[r]![1]!, d[r]![2]!);
      if (!inBlock(i, nw - 1 - r)) put(i, nw - 1 - r, b[r]![0]!, b[r]![1]!, b[r]![2]!);
    }
  }
  // the plus side's rail end: its second and third columns
  for (let j = 0; j < nw; j++) {
    const e = ends(railRows[0]!, railRows[1]!, railRows[2]!, j, u1, u2);
    for (let c = 1; c < 3; c++) if (!inBlock(c, j)) put(c, j, e[c]![0]!, e[c]![1]!, e[c]![2]!);
  }
  // then the edges' positions, everywhere on the edges (corner blocks included)
  for (let i = 0; i < half; i++) {
    put(i, 0, deckRows[0]![3 * i]!, deckRows[0]![3 * i + 1]!, deckRows[0]![3 * i + 2]!);
    put(i, nw - 1, bottomRows[0]![3 * i]!, bottomRows[0]![3 * i + 1]!, bottomRows[0]![3 * i + 2]!);
  }
  for (let j = 0; j < nw; j++)
    put(0, j, railRows[0]![3 * j]!, railRows[0]![3 * j + 1]!, railRows[0]![3 * j + 2]!);
  // the apex row: the body's apex line from the seam to the tip, carried onto u in [0, 1/2]
  const ja = (() => {
    for (let j = 0; j < nw; j++)
      if ((W.knots[j + 1]! + W.knots[j + 2]! + W.knots[j + 3]!) / 3 === 0.5) return j;
    throw new Error('no apex row');
  })();
  let apexRemoval = NaN;
  {
    // nose: s from sc (u = 0) down to the tip (u = 1/2); tail: from sc up to the tip
    const plusPiece = nose ? carried(apexLine, 0, sc, 0.5, 0) : carried(apexLine, sc, 1, 0, 0.5);
    const minusPiece = transformCurve(
      nose ? carried(apexLine, 0, sc, 0.5, 1) : carried(apexLine, sc, 1, 1, 0.5),
      MIRROR,
    );
    // joined at the tip: a triple knot there, removed once (the apex line crosses the stringer
    // square, so the joined curve is C1 at the tip and the removal is exact to rounding)
    const kp = interiorKnots(plusPiece.basis as ClampedBasis);
    const km = interiorKnots(minusPiece.basis as ClampedBasis);
    const pts: number[] = [];
    const ctl = (c: NurbsCurve<3>, from: number): void => {
      for (let i = from; i < c.basis.count; i++)
        for (let x = 0; x < 3; x++) pts.push(c.cw[4 * i + x]! / c.cw[4 * i + 3]!);
    };
    ctl(plusPiece, 0);
    ctl(minusPiece, 1);
    const joined = makeCurve({
      dim: 3,
      basis: clampedBasis(3, [0, 0, 0, 0, ...kp, 0.5, 0.5, 0.5, ...km, 1, 1, 1, 1]),
      points: Float64Array.from(pts),
    });
    const removed = removeKnot(joined as never, 0.5, 1);
    apexRemoval = removed.maxDeviation;
    const ctrl = onKnots(removed.curve as unknown as NurbsCurve<3>, Uk);
    for (let i = 3; i < half; i++) put(i, ja, ctrl[3 * i]!, ctrl[3 * i + 1]!, ctrl[3 * i + 2]!);
  }
  // --- rules -----------------------------------------------------------------------------------
  const rules: DofRule[] = [];
  const plane = { normal: { x: 0, y: 1, z: 0 }, d: 0 };
  const Z = { x: 0, y: 0, z: 1 };
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nw; j++) {
      const c = cp(i, j);
      const mi = nu - 1 - i;
      if (i >= half) {
        rules.push({ kind: 'mirror', cp: c, master: cp(mi, j), plane });
        continue;
      }
      if (fixed[c]) rules.push({ kind: 'fix', cp: c });
      else if (j === ja - 1 && fixed[cp(i, ja)])
        rules.push({ kind: 'offsetFrom', cp: c, master: cp(i, ja), dirs: [Z] });
    }
  // --- constraints -----------------------------------------------------------------------------
  const constraints: LinearConstraint[] = [];
  const held: number[] = [];
  // the apex tie across w = 1/2 on the interior columns, with the body's apex ratio at the seam
  const end = rows[0]!;
  const dl = curveDerivativesAt(end, 2, 'left');
  const dr = curveDerivativesAt(end, 2, 'right');
  const lamApex = Math.hypot(dr[0]!, dr[1]!, dr[2]!) / Math.hypot(dl[0]!, dl[1]!, dl[2]!);
  {
    const Lw = oneSided(W, 0.5, 'left');
    const Rw = oneSided(W, 0.5, 'right');
    for (let i = 3; i < half; i++) {
      for (const order of [1, 2] as const) {
        const fct = order === 1 ? lamApex : lamApex * lamApex;
        const acc = new Map<number, number>();
        for (const [j, d1, d2] of Rw) acc.set(j, (acc.get(j) ?? 0) + (order === 1 ? d1 : d2));
        for (const [j, d1, d2] of Lw) acc.set(j, (acc.get(j) ?? 0) - fct * (order === 1 ? d1 : d2));
        for (const axis of [0, 1, 2] as const) {
          const terms = [...acc.entries()]
            .filter(([, cf]) => cf !== 0)
            .map(([j, coeff]) => ({ cp: cp(i, j), axis, coeff }));
          constraints.push({ kind: 'raw', terms, rhs: 0 });
          held.push(0, 0, 0);
        }
      }
    }
  }
  // stringer stations on the middle column. On a notched tail the stringer ends at the crotch,
  // short of the apex line's s range: the stations lie on the stringer between the seam and there.
  const n = o.stations ?? (notched ? 3 + spare : 3);
  for (let k = 1; k <= n; k++) {
    const f = k / (n + 1);
    const s = sc + (sEnd - sc) * f;
    for (const [line, w] of [
      [o.deckStringer, 0.5 * f],
      [o.bottomStringer, 1 - 0.5 * f],
    ] as const) {
      const P = curvePoint(line, s) as { x: number; y: number; z: number };
      constraints.push({ kind: 'point', uv: { u: 0.5, v: w }, value: P });
      held.push(P.x, 0, P.z);
    }
  }
  // free control points start on a blend of the edges (only the target; the energy is on the shape)
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nw; j++) {
      if (fixed[cp(i, j)]) continue;
      const a = Math.min(i, nu - 1 - i) / (nu - 1);
      const t = j / (nw - 1);
      const top = deckRows[0]!;
      const bot = bottomRows[0]!;
      for (let x = 0; x < 3; x++)
        target[3 * cp(i, j) + x] = (1 - t) * top[3 * i + x]! + t * bot[3 * i + x]!;
      void a;
    }
  // geom's offsetFrom keeps the target's offset from its master off the free directions, so the
  // row below the apex starts on the apex row itself (it may then move in z only: vertical)
  for (let i = 0; i < half; i++)
    if (!fixed[cp(i, ja - 1)] && fixed[cp(i, ja)])
      for (let x = 0; x < 3; x++) target[3 * cp(i, ja - 1) + x] = target[3 * cp(i, ja) + x]!;
  for (let i = half; i < nu; i++)
    for (let j = 0; j < nw; j++) {
      const m = cp(nu - 1 - i, j);
      target[3 * cp(i, j)] = target[3 * m]!;
      target[3 * cp(i, j) + 1] = -target[3 * m + 1]!;
      target[3 * cp(i, j) + 2] = target[3 * m + 2]!;
    }
  const surf = makeSurface({ u: U, v: W, points: target });
  const t0 = performance.now();
  const r = prepareFairSolver({
    target: surf,
    dof: makeDofMap(surf, rules),
    fairness: { bend: 1, on: 'shape', metric: 'parametric' },
    stiffness: 0,
    constraints,
  });
  if (!r.ok) throw new Error(`cap solver: ${r.issues.map((i) => i.message).join('; ')}`);
  const t1 = performance.now();
  const values = Float64Array.from(held);
  const cw = new Float64Array(nu * nw * 4);
  const rep = solveFairInto(r.value, values, cw);
  // a condition the solver had to drop would be a silent change of the construction
  if (rep.inconsistent.length > 0)
    throw new Error(
      `cap: ${rep.inconsistent.length} conditions conflict (rows ${Array.from(rep.inconsistent).join(', ')})`,
    );
  const t2 = performance.now();
  const sheet = surfaceFromHomogeneous({ u: U, v: W, cw });
  const [upper, lower] = splitSurface(sheet, 'v', 0.5);
  return {
    sheet,
    upper,
    lower,
    solver: r.value,
    values,
    residual: rep.constraintResidual,
    controls: nu * nw,
    ms: { factor: t1 - t0, solve: t2 - t1 },
    lamApex,
    apexRemoval,
  };
}

/**
 * Where the stringer ends along s, for a cap from the seam `sc` to the tip (0 or 1).
 *
 * `tip` itself on an ordinary tip. On a notched tail the apex line, which is the outline, runs
 * past the crotch to a wing tip and comes back: its x is nearer the tip's end than the crotch's
 * (its end's) at some s before `tip`. The board's stringer then ends at the crotch, so this is
 * the s, from the seam, at which the stringer's x first reaches the crotch's. The stringer
 * stations of the cap lie between the seam and there (they must not lie in the V).
 */
export function stringerEnd(
  stringer: NurbsCurve<3>,
  apex: NurbsCurve<3>,
  sc: number,
  tip: 0 | 1,
): number {
  const xOf = (c: NurbsCurve<3>, s: number): number => (curvePoint(c, s) as { x: number }).x;
  // larger is nearer the tip's end: the tail's x falls toward 0, the nose's rises
  const toward = (x: number): number => (tip === 1 ? -x : x);
  const goal = toward(xOf(apex, tip));
  const N = 2000;
  const at = (q: number): number => sc + ((tip - sc) * q) / N;
  let extreme = -Infinity;
  for (let q = 0; q <= N; q++) extreme = Math.max(extreme, toward(xOf(apex, at(q))));
  if (!(extreme > goal + CLEAN_BUDGET.curveFit)) return tip;
  let lo = sc;
  let hi = NaN;
  for (let q = 1; q <= N; q++) {
    if (toward(xOf(stringer, at(q))) >= goal) {
      hi = at(q);
      lo = at(q - 1);
      break;
    }
  }
  if (Number.isNaN(hi)) throw new Error("the stringer does not reach the notch's crotch");
  for (let it = 0; it < 60; it++) {
    const mid = 0.5 * (lo + hi);
    if (toward(xOf(stringer, mid)) >= goal) hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * The notch zone of a board whose tail is notched with the sections model's `auto` rule
 * (`tail.zone`): 1.5 times the crotch's x (the outline's first knot; the tail is at x = 0).
 * 0 for a board whose first outline knot is on the tail's end (an ordinary tail).
 */
export const autoNotchZone = (outline: RailsBoard['outline']): number =>
  1.5 * outline.plus.knots[0]!.p[0];

/**
 * The tail cap's seam, an s on the outline `O` (a 2D curve, nose crossing s = 0, tail crossing
 * s = 1). On an ordinary tail `fallback`. On a notched tail (the outline reaches a wing tip, a
 * least x, before its end at the crotch) the seam is where the outline, running toward the
 * tail on the outer rail, reaches x = `zone`, the notch zone: past the crotch, so that every
 * column of the body lies wholly in the board, and the cap takes the wing tips and the V
 * (docs/design/clean-patches.md, section 5).
 */
export function tailSeam(O: NurbsCurve<2>, zone: number, fallback: number): number {
  const xOf = (s: number): number => (curvePoint(O, s) as { x: number }).x;
  const N = 4000;
  const xEnd = xOf(1);
  let xMin = Infinity;
  for (let q = 0; q <= N; q++) xMin = Math.min(xMin, xOf(q / N));
  if (!(xMin < xEnd - CLEAN_BUDGET.curveFit)) return fallback;
  if (!(zone > xEnd)) throw new Error('the notch zone does not reach past the crotch');
  let hi = NaN;
  let lo = 0;
  for (let q = 1; q <= N; q++) {
    if (xOf(q / N) <= zone) {
      hi = q / N;
      lo = (q - 1) / N;
      break;
    }
  }
  if (Number.isNaN(hi)) throw new Error('the outline never reaches the notch zone');
  for (let it = 0; it < 60; it++) {
    const mid = 0.5 * (lo + hi);
    if (xOf(mid) <= zone) hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}

/** One-sided first derivative of a curve at a knot `t`. */
function curveDerivativesAt(c: NurbsCurve<3>, t: number, side: 'left' | 'right'): number[] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const span = findSpan(c.basis, t, side);
  const d = new Float64Array(2 * 4);
  basisDersInto(c.basis, span, t, 1, d, 0, sc);
  const out = [0, 0, 0];
  for (let a = 0; a <= 3; a++) {
    const i = span - 3 + a;
    for (let x = 0; x < 3; x++) out[x]! += d[4 + a]! * (c.cw[4 * i + x]! / c.cw[4 * i + 3]!);
  }
  return out;
}

/** The mirror (y to -y) of a surface: the minus side's rail and tuck faces. */
export const mirrored = (s: NurbsSurface): NurbsSurface => transformSurface(s, MIRROR);

/** The body's faces: the chain net cut at the cap seams and at its own seams (deck, rail +, tuck +, bottom). */
export function bodyFaces(net: NurbsSurface, sn: number, st: number): NurbsSurface[] {
  const mid = splitSurface(splitSurface(net, 'u', sn)[1], 'u', st)[0];
  const faces: NurbsSurface[] = [];
  let rest = mid;
  for (const v of SEAMS) {
    const [a, b] = splitSurface(rest, 'v', v);
    faces.push(a);
    rest = b;
  }
  faces.push(rest);
  return faces;
}

// ---------------------------------------------------------------------------------------------
// The whole board: its faces and a B-rep of them
// ---------------------------------------------------------------------------------------------

/** One face of the board and, for each of its four sides, the seam it lies on. */
export interface ElementFace {
  readonly name: string;
  readonly surface: NurbsSurface;
  /** The seam (a name shared with the neighbouring face) on each side. */
  readonly sides: Readonly<Record<'u0' | 'u1' | 'v0' | 'v1', string>>;
}

/** The board's elements: the body chain, the two caps and the ten faces. */
export interface Elements {
  readonly chain: Chain;
  readonly nose: Cap;
  readonly tail: Cap;
  readonly faces: readonly ElementFace[];
}

/** The board from the paper's builder: the body as chains, then the caps, then the faces. */
export function elementsOf(
  b: Builder,
  lay: ChainLayout,
  kind: TieKind,
  metric: ChainMetric,
  cuts: readonly [number, number],
  stations?: number,
): Elements {
  const [sn, st] = cuts;
  const chain = buildChain(b, lay, kind, [sn, st], metric);
  return elementsFrom(chain, cuts, stations);
}

/** The caps and the faces of a body chain already built (for edits: the chain is re-solved in place). */
export function elementsFrom(
  chain: Chain,
  cuts: readonly [number, number],
  stations?: number,
): Elements {
  const [sn, st] = cuts;
  const deckStringer = isoCurve(chain.net, 'v', 0.5);
  const bottomStringer = isoCurve(chain.net, 'v', 3.5);
  const nose = buildCap(chain.net, { end: 'nose', sc: sn, deckStringer, bottomStringer, stations });
  const tail = buildCap(chain.net, { end: 'tail', sc: st, deckStringer, bottomStringer, stations });
  const [deck, rail, tuck, bottom] = bodyFaces(chain.net, sn, st) as [
    NurbsSurface,
    NurbsSurface,
    NurbsSurface,
    NurbsSurface,
  ];
  const faces: ElementFace[] = [
    {
      name: 'deck',
      surface: deck,
      sides: { u0: 'n deck', u1: 't deck', v0: 'band -', v1: 'band +' },
    },
    {
      name: 'deck rail +',
      surface: rail,
      sides: { u0: 'n rail +', u1: 't rail +', v0: 'band +', v1: 'apex +' },
    },
    {
      name: 'tuck +',
      surface: tuck,
      sides: { u0: 'n tuck +', u1: 't tuck +', v0: 'apex +', v1: 'tuck +' },
    },
    {
      name: 'bottom',
      surface: bottom,
      sides: { u0: 'n bottom', u1: 't bottom', v0: 'tuck +', v1: 'tuck -' },
    },
    {
      name: 'deck rail -',
      surface: mirrored(rail),
      sides: { u0: 'n rail -', u1: 't rail -', v0: 'band -', v1: 'apex -' },
    },
    {
      name: 'tuck -',
      surface: mirrored(tuck),
      sides: { u0: 'n tuck -', u1: 't tuck -', v0: 'apex -', v1: 'tuck -' },
    },
  ];
  for (const [c, cap] of [
    ['n', nose],
    ['t', tail],
  ] as const) {
    faces.push(
      {
        name: `${c === 'n' ? 'nose' : 'tail'} cap, upper`,
        surface: cap.upper,
        sides: { v0: `${c} deck`, u0: `${c} rail +`, u1: `${c} rail -`, v1: `${c} apex` },
      },
      {
        name: `${c === 'n' ? 'nose' : 'tail'} cap, lower`,
        surface: cap.lower,
        sides: { v0: `${c} apex`, u0: `${c} tuck +`, u1: `${c} tuck -`, v1: `${c} bottom` },
      },
    );
  }
  return { chain, nose, tail, faces };
}

type Side = 'u0' | 'u1' | 'v0' | 'v1';

/** The parameter-space ends of a side, in increasing order of its running parameter. */
function sideEnds(S: NurbsSurface, side: Side): [[number, number], [number, number]] {
  const [ua, ub] = S.u.domain;
  const [va, vb] = S.v.domain;
  switch (side) {
    case 'v0':
      return [
        [ua, va],
        [ub, va],
      ];
    case 'v1':
      return [
        [ua, vb],
        [ub, vb],
      ];
    case 'u0':
      return [
        [ua, va],
        [ua, vb],
      ];
    case 'u1':
      return [
        [ub, va],
        [ub, vb],
      ];
  }
}

/**
 * The B-rep of the faces: each seam one edge (its curve the first face's boundary, its pcurves
 * straight lines, exact because every pair of faces is parametrised affinely alike along their
 * seam by construction), each face's loop its four sides, the faces turned so that every edge is
 * used once each way, then oriented outward by geom.
 */
export function brepOf(faces: readonly ElementFace[]): Brep {
  const vertices: Point3[] = [];
  const vertexOf = (P: Point3): number => {
    const k = vertices.findIndex((q) => Math.hypot(q.x - P.x, q.y - P.y, q.z - P.z) < 1e-9);
    if (k >= 0) return k;
    vertices.push(P);
    return vertices.length - 1;
  };
  interface EdgeRec {
    curve: ClampedCurve<3>;
    start: number;
    end: number;
    t0: number;
    t1: number;
    P0: Point3;
  }
  const edges = new Map<string, EdgeRec>();
  const order: string[] = [];
  // the seams' curves, from the first face on each
  for (const f of faces)
    for (const side of ['v0', 'u1', 'v1', 'u0'] as const) {
      const key = f.sides[side];
      if (edges.has(key)) continue;
      const curve = boundaryCurve(f.surface, side) as ClampedCurve<3>;
      const [t0, t1] = curve.basis.domain;
      const P0 = curvePoint(curve, t0) as Point3;
      const P1 = curvePoint(curve, t1) as Point3;
      edges.set(key, { curve, start: vertexOf(P0), end: vertexOf(P1), t0, t1, P0 });
      order.push(key);
    }
  // each face's loop, counter-clockwise in (u, v): v0 forward, u1 forward, v1 back, u0 back
  const loops = faces.map((f) => {
    const S = f.surface;
    return (['v0', 'u1', 'v1', 'u0'] as const).map((side, k) => {
      const key = f.sides[side];
      const e = edges.get(key)!;
      const [a, b] = sideEnds(S, side);
      // does the side run (in its own increasing parameter) the way the edge curve runs?
      const A = surfacePoint(S, a[0], a[1]);
      const along = Math.hypot(A.x - e.P0.x, A.y - e.P0.y, A.z - e.P0.z) < 1e-7;
      const [p0, p1] = along ? [a, b] : [b, a];
      const pcurve = makeCurve({
        basis: clampedBasis(1, [e.t0, e.t0, e.t1, e.t1]),
        points: [p0[0], p0[1], p1[0], p1[1]],
        dim: 2,
      }) as ClampedCurve<2>;
      // the loop runs the side forward for v0 and u1, backward for v1 and u0
      const forward = k < 2;
      return { edge: order.indexOf(key), sense: forward === along, pcurve };
    });
  });
  // turn faces so that every edge is used once each way (a breadth-first walk from face 0)
  const flipped = new Array<boolean>(faces.length).fill(false);
  const seen = new Array<boolean>(faces.length).fill(false);
  const queue = [0];
  seen[0] = true;
  const senseOf = (fi: number, e: number): boolean | undefined => {
    const c = loops[fi]!.find((x) => x.edge === e);
    return c === undefined ? undefined : c.sense !== flipped[fi];
  };
  while (queue.length > 0) {
    const fi = queue.shift()!;
    for (const c of loops[fi]!) {
      for (let g = 0; g < faces.length; g++) {
        if (g === fi || seen[g]) continue;
        const sg = senseOf(g, c.edge);
        if (sg === undefined) continue;
        if (sg === senseOf(fi, c.edge)) flipped[g] = true;
        seen[g] = true;
        queue.push(g);
      }
    }
  }
  const brepFaces: BrepFace[] = faces.map((f, fi) => {
    const co: BrepCoedge[] = loops[fi]!.map((c) => ({
      edge: c.edge,
      sense: c.sense,
      pcurve: c.pcurve,
      master: 'curve3d' as const,
    }));
    const coedges = flipped[fi] ? [...co].reverse().map((c) => ({ ...c, sense: !c.sense })) : co;
    return { surface: f.surface, sameSense: !flipped[fi], outer: { coedges }, holes: [] };
  });
  const made = makeBrep({
    vertices: vertices.map((point) => ({ point })),
    edges: order.map((k) => {
      const e = edges.get(k)!;
      return { curve: e.curve, start: e.start, end: e.end };
    }),
    faces: brepFaces,
    shells: [{ faces: brepFaces.map((_, i) => i), closed: true }],
    solids: [{ outer: 0 }],
  });
  if (!made.ok) throw new Error(made.issues.map((i) => i.message).join('; '));
  return orientBrep(made.value);
}

// ---------------------------------------------------------------------------------------------
// The reduced layout: six faces
// ---------------------------------------------------------------------------------------------

/**
 * The speed ratio each column's own lines ask of the apex (right piece over left, as
 * {@link naturalLams} reads it), at each column's Greville abscissa. A tip column whose panel is
 * a point has no ratio and is left out. Nothing is solved: this is the lines' chords and steps.
 */
export function naturalApexRatios(
  b: Builder,
  lay: ChainLayout,
): { readonly s: Float64Array; readonly ratio: Float64Array } {
  const K = b.design.K;
  const pts = new Float64Array(3 * (b.across.ncons + 4));
  const s: number[] = [];
  const ratio: number[] = [];
  for (let i = 0; i < K.count; i++) {
    linePointsOf(b, i, pts);
    const r = naturalLams(lay, pts)[1]!;
    if (!(Number.isFinite(r) && r > 0)) continue;
    s.push((K.knots[i + 1]! + K.knots[i + 2]! + K.knots[i + 3]!) / 3);
    ratio.push(r);
  }
  return { s: Float64Array.from(s), ratio: Float64Array.from(ratio) };
}

/**
 * The stretch `[lo, hi]` of s, round the middle of the board, over which the apex's speed ratio
 * stays within `limit` either way up (`max(r, 1/r) <= limit`). Past a column that leaves it the
 * ratio's logarithm is taken to run straight to that column from the last that held, and the
 * stretch ends where it crosses `ln(limit)`; a board whose ratio never leaves it on a side has 0
 * (nose side) or 1 (tail side) there. `s` ascends.
 */
export function apexRange(
  s: ArrayLike<number>,
  ratio: ArrayLike<number>,
  limit: number,
): [number, number] {
  const n = s.length;
  const f = (i: number): number => Math.abs(Math.log(ratio[i]!));
  const L = Math.log(limit);
  let mid = 0;
  for (let i = 1; i < n; i++) if (Math.abs(s[i]! - 0.5) < Math.abs(s[mid]! - 0.5)) mid = i;
  if (!(f(mid) <= L))
    throw new Error('the apex ratio at the middle of the board is beyond the limit');
  const crossing = (inside: number, beyond: number): number =>
    s[inside]! + ((L - f(inside)) / (f(beyond) - f(inside))) * (s[beyond]! - s[inside]!);
  let hi = 1;
  for (let i = mid + 1; i < n; i++)
    if (f(i) > L) {
      hi = crossing(i - 1, i);
      break;
    }
  let lo = 0;
  for (let i = mid - 1; i >= 0; i--)
    if (f(i) > L) {
      lo = crossing(i + 1, i);
      break;
    }
  return [lo, hi];
}

/**
 * The nose cap's cut, s: the nose cap covers the tip's first 2 percent of the outline's parameter.
 * Smaller works until the body's band edge, which tightens toward the tip, leaves the G1 budget
 * (0.0515 degrees at s = 0.01 on the Shortboard, 0.0302 at 0.012); 0.02 keeps a margin of 1.7 on that.
 */
export const NOSE_CUT = 0.02;

/**
 * The two cuts of a board on the reduced layout: the nose's {@link NOSE_CUT}; the tail's the
 * earlier of the notch rule ({@link tailSeam}: a V's cap starts before the V; `fallback` on an
 * ordinary tail) and the apex rule ({@link apexRange} with the budget's `apexRatio`: the body ends
 * where the rail can no longer be one C2 piece).
 */
export function reducedCuts(
  pb: {
    readonly builder: Builder;
    readonly O: NurbsCurve<2>;
    readonly k: { readonly board: RailsBoard };
  },
  lay: ChainLayout,
  fallback = 0.95,
): [number, number] {
  const r = naturalApexRatios(pb.builder, lay);
  const [, hi] = apexRange(r.s, r.ratio, CLEAN_BUDGET.apexRatio);
  return [NOSE_CUT, Math.min(hi, tailSeam(pb.O, autoNotchZone(pb.k.board.outline), fallback))];
}

/** The body's three faces on the reduced layout: deck (v 0 to 1), rail + (v 1 to 3, the apex inside it), bottom (v 3 to 4). */
export function bodyFacesReduced(
  net: NurbsSurface,
  sn: number,
  st: number,
): [NurbsSurface, NurbsSurface, NurbsSurface] {
  const mid = splitSurface(splitSurface(net, 'u', sn)[1], 'u', st)[0];
  const [deck, rest] = splitSurface(mid, 'v', 1);
  const [rail, bottom] = splitSurface(rest, 'v', 3);
  return [deck, rail, bottom];
}

/**
 * The board as six faces, a topological cube: the deck, the bottom, the two rails and the two
 * caps. A rail is one cubic from its band edge over its apex to its tuck edge, and a cap is one
 * sheet from the deck's end over the tip's outline to the bottom's end: both are the C2 subspace
 * of the triple-knot space (the chain held to apex ratio 1), which is why the apex's double knot
 * can be taken out of them without moving the surface. The outline is then an iso-curve inside a
 * face, not an edge of the solid.
 */
export interface Reduced {
  /** The body chain, built with the apex at ratio 1 (its net still has the apex's triple knot). */
  readonly chain: Chain;
  /** The chain's net with the apex's double knot out. */
  readonly net: NurbsSurface;
  readonly nose: Cap;
  readonly tail: Cap;
  /** The certified deviation of each double-knot removal (cm). */
  readonly removal: { readonly body: number; readonly nose: number; readonly tail: number };
  /** deck, rail +, bottom, rail -, nose cap, tail cap. */
  readonly faces: readonly ElementFace[];
}

/** The six faces of a body chain built with `apex: 'c2'` (see {@link Reduced}). */
export function reducedFrom(
  chain: Chain,
  cuts: readonly [number, number],
  stations?: number,
): Reduced {
  if (chain.apex !== 'c2') throw new Error("the reduced layout needs a chain with apex 'c2'");
  const [sn, st] = cuts;
  const body = removeKnotV(chain.net, 2, 2);
  if (body.removed < 2) throw new Error(`the rail's apex is not C2: ${body.failed.length} columns`);
  const deckStringer = isoCurve(chain.net, 'v', 0.5);
  const bottomStringer = isoCurve(chain.net, 'v', 3.5);
  const nose = buildCap(chain.net, { end: 'nose', sc: sn, deckStringer, bottomStringer, stations });
  const tail = buildCap(chain.net, { end: 'tail', sc: st, deckStringer, bottomStringer, stations });
  const sheets = [nose, tail].map((c) => removeKnotV(c.sheet, 0.5, 2));
  for (const [k, r] of sheets.entries())
    if (r.removed < 2) throw new Error(`the ${k === 0 ? 'nose' : 'tail'} cap's apex is not C2`);
  const [deck, rail, bottom] = bodyFacesReduced(body.net, sn, st);
  const faces: ElementFace[] = [
    {
      name: 'deck',
      surface: deck,
      sides: { u0: 'n deck', u1: 't deck', v0: 'band -', v1: 'band +' },
    },
    {
      name: 'rail +',
      surface: rail,
      sides: { u0: 'n side +', u1: 't side +', v0: 'band +', v1: 'tuck +' },
    },
    {
      name: 'bottom',
      surface: bottom,
      sides: { u0: 'n bottom', u1: 't bottom', v0: 'tuck +', v1: 'tuck -' },
    },
    {
      name: 'rail -',
      surface: mirrored(rail),
      sides: { u0: 'n side -', u1: 't side -', v0: 'band -', v1: 'tuck -' },
    },
  ];
  for (const [c, r] of [
    ['n', sheets[0]!],
    ['t', sheets[1]!],
  ] as const)
    faces.push({
      name: `${c === 'n' ? 'nose' : 'tail'} cap`,
      surface: r.net,
      sides: { v0: `${c} deck`, u0: `${c} side +`, u1: `${c} side -`, v1: `${c} bottom` },
    });
  return {
    chain,
    net: body.net,
    nose,
    tail,
    removal: {
      body: body.maxDeviation,
      nose: sheets[0]!.maxDeviation,
      tail: sheets[1]!.maxDeviation,
    },
    faces,
  };
}

/** The board from the paper's builder as six faces: the body chain with the apex at ratio 1, then {@link reducedFrom}. */
export function reducedOf(
  b: Builder,
  lay: ChainLayout,
  kind: TieKind,
  metric: ChainMetric,
  cuts: readonly [number, number],
  stations?: number,
): Reduced {
  const chain = buildChain(b, lay, kind, [cuts[0], cuts[1]], metric, undefined, 'c2');
  return reducedFrom(chain, cuts, stations);
}

/**
 * The body's plus half as one surface on the paper's half layout, for the paper's import
 * measure (`measureNet`, which reads a net whose across ranges are the layout's `breaks`): the
 * chain net from the deck's stringer (v = 0.5) to the bottom's (v = 3.5), each piece carried
 * affinely onto its range of `breaks` and joined at the triple knots. The same surface, only
 * read through other parameters.
 */
export function halfOnLayout(net: NurbsSurface, breaks: readonly number[]): NurbsSurface {
  const pieces: NurbsSurface[] = [];
  let rest = splitSurface(splitSurface(net, 'v', 0.5)[1], 'v', 3.5)[0];
  for (const v of SEAMS) {
    const [a, b] = splitSurface(rest, 'v', v);
    pieces.push(a);
    rest = b;
  }
  pieces.push(rest);
  const mapped = pieces.map((P, r) => reparameterizeSurface(P, 'v', [breaks[r]!, breaks[r + 1]!]));
  const nu = net.u.count;
  const knots: number[] = [breaks[0]!, breaks[0]!, breaks[0]!, breaks[0]!];
  const cols: number[][] = Array.from({ length: nu }, () => []);
  mapped.forEach((P, r) => {
    const kv = Array.from(P.v.knots);
    knots.push(...kv.slice(4, kv.length - 4));
    knots.push(breaks[r + 1]!, breaks[r + 1]!, breaks[r + 1]!);
    const nv = P.v.count;
    for (let i = 0; i < nu; i++)
      for (let j = r === 0 ? 0 : 1; j < nv; j++)
        for (let x = 0; x < 3; x++)
          cols[i]!.push(P.cw[4 * (i * nv + j) + x]! / P.cw[4 * (i * nv + j) + 3]!);
  });
  knots.push(breaks[4]!);
  const V = clampedBasis(3, knots);
  return makeSurface({ u: net.u, v: V, points: Float64Array.from(cols.flat()) });
}
