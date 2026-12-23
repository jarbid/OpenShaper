// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck and bottom fills of docs/design/clean-ends.md (sections 3.2 and 3.3,
 * stage 1b): one tensor sheet D(u, w) inside the ring's foot loop, joined to the ring.
 *
 * **Parameters.** u is the ring's s on `K`, from the nose fill corner `sN` to the tail fill
 * corner `sT` (the 45-degree points of the outline): the fill's u basis is the ring's own, cut
 * there (exact). w runs from the plus foot (0) through the stringer (1/2) to the minus foot
 * (1). Its knots are the ring's tail and nose stretches' knots mapped affinely to w (so the end
 * columns are B-splines on it, exactly), with the contour rows and a spare knot between each
 * foot and its first row.
 *
 * **Rows and columns (control level).**
 * - w = 0 and w = 1: the ring's foot rows (the band's v = 1 row on the deck, v = 3 on the
 *   bottom, and its mirror): shared control points, G0 exact.
 * - rows 1 and 2 (and their mirrors) from the ties `D_w = sigma lam R_v`, `D_ww = lam^2 R_vv`
 *   (sigma -1 on the deck, where v grows outward, +1 on the bottom), with one constant lam per
 *   side (the design: exact G2) or each column's own (`'column'`, the named fallback).
 * - u = sN and u = sT: the ring's nose and tail stretches' feet (each joined with its mirror),
 *   refined to w's knots; columns 1 and 2 from the same ties in u, one constant lam per end.
 * - each fill corner's 2 x 2 inner block (rows and columns 1, 2), where the two ties conflict
 *   (the corner is 180 degrees): their least squares with bending energy, by geom's fair
 *   solver, the point P11 held to the ring's tangent plane there (G1 exact at the point).
 * - every other column: geom's fair solve through its row points (the contour rows and the
 *   stringer) with the ties as end-derivative constraints at both feet (acrossOf's
 *   `edgeSolver` pattern).
 *
 * **Plan map.** A row's plan points are the Coons map of the foot loop at control level,
 * `(1 - w) B+ + w B- + alpha [C_tail(w) - lin] + beta [C_nose(w) - lin]`, alpha and beta C2
 * steps on the u basis that vanish `FILL_BLEND` cm of outline from each corner, so a row is a
 * B-spline on the u basis. Its height is a 1-D law on that basis fitted to the authored
 * panel's height at the row's plan points (`height`).
 */
import {
  approximateCurve,
  clampedBasis,
  curveDerivatives,
  curvePoint,
  DEFAULT_TOLERANCES,
  makeCurve,
  makeDofMap,
  makeSurface,
  prepareFairSolver,
  refineKnots,
  solveFairInto,
  splitSurface,
  surfaceDerivatives,
} from '@openshaper/geom';
import type {
  ClampedBasis,
  CurveConstraint,
  DofRule,
  LinearConstraint,
  NurbsCurve,
  NurbsSurface,
} from '@openshaper/geom';
import { GUARD } from './budget';
import { joinMirror } from './faces';
import { LAW_BEND } from './curves';

/** The reach of the plan map's end blends, cm of outline from each fill corner (note, 3.2: about 6 cm). */
export const FILL_BLEND = 6;

/**
 * The heights-only fill's U refinement near each corner (clean-heights.ts, `HeightsOptions.refine`):
 * every U span starting within `FILL_REFINE_REACH` cm of outline of a fill corner is split into
 * that end's factor of equal spans. The rule (docs/design/clean-ends.md section 11.4, the round-6
 * ladder): per end, the smallest factor in 1, 2, 4, 8 at which G1 is met outside `cornerZone` on
 * every seam of both fills and no seam's curvature-jump peak grows by more than 10% from that
 * factor to the next. The tail stops at x2: from x4 its end seam's jump grows about 4x per
 * doubling, the 1/h^2 amplification of the interior columns' independent solves in w (section
 * 11.4; stage 2 owns that formulation). The nose needs x4 for G1. One rule per end, never adapted
 * to a measured miss.
 */
export const FILL_REFINE = { nose: 4, tail: 2 } as const;
export const FILL_REFINE_REACH = 3;

/**
 * The distance (cm of outline) over which a panel eases from the ring's slope at its ends to the authored
 * panel's own (`HeightsOptions.ease`; docs/design/clean-speed.md, section 3).
 */
export const FILL_EASE = 2;

/** Samples per span of the u basis at which a row's height law is read (even: fitted, odd: held out). */
export const FILL_LAW_SAMPLES = 8;

/** `GUARD.cornerBend` and `GUARD.cornerScan` (budget.ts, which says what each is). */
export const FILL_CORNER_BEND = GUARD.cornerBend;
const CORNER_SCAN = GUARD.cornerScan;

export type FillWhich = 'deck' | 'bottom';

export interface FillOptions {
  readonly which: FillWhich;
  /** The contour rows' fractions (0 the stringer, 1 the foot), as the body's `gs`. */
  readonly gs: readonly number[];
  /** The authored panel's height at a plan point. */
  readonly height: (x: number, y: number) => number;
  /** The w-tie's ratio: `'median'` (the design: one constant, the median of the columns' natural ratios), a number, or `'column'` (the fallback). */
  readonly lam?: 'median' | 'column' | number;
  /** The half outline's length (cm): s to cm for the blends. */
  readonly halfLength: number;
  /** Whether the row laws' errors are read, on samples held out of their fits as well (default true); the fill is the same. */
  readonly audit?: boolean;
  /**
   * Whether what runs along the rows (the plan's end blends and the height laws) has no knot that leaves it a
   * sliver of a span at an end ({@link withoutSlivers}), and the laws are held to the authored panel's height
   * and slope there (default: neither). The panel's corner cuts the ring's knots wherever it falls, and a
   * curve free to bend inside a sliver kinks there.
   */
  readonly clearEnds?: boolean;
  /** Measurement switches (stage 1b premises); omitted, the design. */
  readonly study?: FillStudy;
}

/** Switches for the premises' measurements; none is adopted. */
export interface FillStudy {
  /** The end blends' reach (cm), `FILL_BLEND` if omitted; 0 turns them off. */
  readonly blend?: number;
  /**
   * The tail fill corner's s on K, in place of the outline's last 45-degree point (`fillCorners`): the notch plan
   * map's hook (clean-notch.ts; docs/design/clean-ends.md, section 12.2), where the corner is the wing-tip fillet's
   * point at which the fill's own foot heads -135 degrees and the tail edge is the notch chain. Omitted: today's.
   */
  readonly tailCorner?: number;
  /** Both fill corners' s on K (corners.ts), in place of the outline's 45-degree points. Omitted: those. */
  readonly corners?: readonly [number, number];
  /** The tail end blend's reach (cm), `blend`'s (or `FILL_BLEND`) if omitted: 3 notch depths on a notched tail. */
  readonly tailBlend?: number;
  /** `'plan'`: the net is the plan map's exact controls with the authored height, no ties; `'w'`: every column from the column solve with the w-ties (no u-ties, no corner blocks); `'wu'`: the design without the corner blocks; `'all'`: the design. */
  readonly ties?: 'plan' | 'w' | 'wu' | 'all';
  /** 1: the ties fix the first derivative only (row 2 and columns 2 and nu - 3 from the column solves, each corner block P11 alone); 2: the design. */
  readonly order?: 1 | 2;
  /** Row 1's plan from the plan map and its height on the ring's tangent plane at the foot (at each column's Greville point); implies order 1. */
  readonly tangentRow1?: boolean;
}

export interface Fill {
  readonly which: FillWhich;
  /** u in [sN, sT], w in [0, 1]. */
  readonly surface: NurbsSurface;
  readonly sN: number;
  readonly sT: number;
  /** The ring's pieces this fill meets: the middle (plus side; its v = 1 or 3 edge), the nose and tail stretches joined with their mirrors. */
  readonly mid: NurbsSurface;
  readonly nose: NurbsSurface;
  readonly tail: NurbsSurface;
  /** Each u column's natural ratio, and the ratio each column used. */
  readonly natural: Float64Array;
  readonly used: Float64Array;
  /** The u-ties' ratios (nose end, tail end). */
  readonly lamU: readonly [number, number];
  /** w of the rows the columns pass through (plus side, stringer, minus side). */
  readonly rowW: readonly number[];
  /** Largest held-out error of the row height laws (cm), and largest fitted-sample error. */
  readonly lawHeld: number;
  readonly lawFit: number;
  /** Largest constraint residual of the column solves (cm). */
  readonly residual: number;
  /**
   * Per u column: the plan angle (degrees) between the plan map's way in from the foot (its point
   * on the first row less the foot point) and the w-tie's (`sigma R_v`), and whether the end
   * blends are zero there. Where they are not, the rows and the ties disagree.
   */
  readonly tieAngle: Float64Array;
  readonly body: Uint8Array;
  /** Per corner (nose +, tail +, nose -, tail -): the move of the 2 x 2 block from its ties' mean (cm). */
  readonly cornerMove: readonly number[];
  /**
   * What the heights-only fill (heights.ts) builds on: the foot row on the u basis and the
   * end columns on w (3 per control, x y z), and each plus row's height law (controls on the u basis).
   */
  readonly frame: {
    readonly B: Float64Array;
    readonly Cn: Float64Array;
    readonly Ct: Float64Array;
    readonly zRows: readonly Float64Array[];
  };
}

const median = (xs: ArrayLike<number>): number => {
  const s = Array.from(xs).sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** The C2 step: 1 at t <= 0, 0 at t >= 1 (the quintic smoothstep, reversed). */
const step = (t: number): number =>
  t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * t * (10 - 15 * t + 6 * t * t);

/** A first or last span shorter than this share of its neighbour is a sliver. */
const SLIVER = 1 / 3;

/** A clamped cubic knot vector less the interior knots that leave a sliver at either end. */
export function withoutSlivers(knots: ArrayLike<number>): number[] {
  const all = Array.from(knots);
  const [a, b] = [all[0]!, all[all.length - 1]!];
  const inner = all.slice(4, -4);
  while (inner.length > 1 && inner[0]! - a < SLIVER * (inner[1]! - inner[0]!)) inner.shift();
  while (inner.length > 1 && b - inner.at(-1)! < SLIVER * (inner.at(-1)! - inner.at(-2)!))
    inner.pop();
  return [a, a, a, a, ...inner, b, b, b, b];
}

/** The knots of `all` that `some`, taken from it, lacks. */
function knotsMissing(all: ArrayLike<number>, some: readonly number[]): number[] {
  const kept = new Set(some);
  return Array.from(all).filter((k) => !kept.has(k));
}

/** The fill corners: s of the first and the last 45-degree point of the outline's inward normal. */
export function fillCorners(O: NurbsCurve<2>): [number, number] {
  const f = (s: number): number => {
    const d = curveDerivatives(O, s, 1)[1]!;
    return Math.abs(d.y) - Math.abs(d.x);
  };
  const root = (a: number, b: number): number => {
    let fa = f(a);
    for (let k = 0; k < 60; k++) {
      const m = 0.5 * (a + b);
      const fm = f(m);
      if (fm > 0 === fa > 0) [a, fa] = [m, fm];
      else b = m;
    }
    return 0.5 * (a + b);
  };
  let sN = NaN;
  for (let s = CORNER_SCAN; s < 1; s += CORNER_SCAN)
    if (f(s) < 0) {
      sN = root(s - CORNER_SCAN, s);
      break;
    }
  let sT = NaN;
  for (let s = 1 - CORNER_SCAN; s > 0; s -= CORNER_SCAN)
    if (f(s) < 0) {
      sT = root(s + CORNER_SCAN, s);
      break;
    }
  if (!(sN < sT)) throw new Error('fillCorners: no 45-degree points');
  return [sN, sT];
}

// ---------------------------------------------------------------------------------------------
// End jets of a clamped cubic
// ---------------------------------------------------------------------------------------------

/** The spans next to an end of clamped cubic knots: [h1, h2]. */
function endSpans(k: ArrayLike<number>, end: 'start' | 'end'): [number, number] {
  const L = k.length;
  return end === 'start'
    ? [k[4]! - k[3]!, k[5]! - k[3]!]
    : [k[L - 4]! - k[L - 5]!, k[L - 4]! - k[L - 6]!];
}

/** First and second derivatives (in the increasing parameter) at an end, from the end's three controls (P0 the end's). */
function jetOf(
  P0: ArrayLike<number>,
  P1: ArrayLike<number>,
  P2: ArrayLike<number>,
  h: [number, number],
  end: 'start' | 'end',
): [number[], number[]] {
  const s = end === 'start' ? 1 : -1;
  const d1: number[] = [];
  const d2: number[] = [];
  for (let a = 0; a < 3; a++) {
    const a1 = (P1[a]! - P0[a]!) / h[0];
    d1.push((3 * s * (P1[a]! - P0[a]!)) / h[0]);
    d2.push((6 / h[0]) * ((P2[a]! - P1[a]!) / h[1] - a1));
  }
  return [d1, d2];
}

/** The end's next two controls from its point and derivatives (the inverse of {@link jetOf}). */
function controlsOfJet(
  P0: ArrayLike<number>,
  d1: ArrayLike<number>,
  d2: ArrayLike<number>,
  h: [number, number],
  end: 'start' | 'end',
): [number[], number[]] {
  const s = end === 'start' ? 1 : -1;
  const P1: number[] = [];
  const P2: number[] = [];
  for (let a = 0; a < 3; a++) {
    const e1 = s * d1[a]!;
    P1.push(P0[a]! + (h[0] * e1) / 3);
    P2.push(P1[a]! + h[1] * ((h[0] * d2[a]!) / 6 + e1 / 3));
  }
  return [P1, P2];
}

const pt = (S: NurbsSurface, i: number, j: number): number[] => {
  const o = (i * S.v.count + j) * 4;
  return [S.cw[o]!, S.cw[o + 1]!, S.cw[o + 2]!];
};

/** A surface's foot row (v start or end) and its v-jet there, per u control: [point, d1, d2] arrays (3 per control). */
function footJet(
  S: NurbsSurface,
  end: 'start' | 'end',
): [Float64Array, Float64Array, Float64Array] {
  if (S.rational) throw new Error('footJet: polynomial surfaces only');
  const nu = S.u.count;
  const nv = S.v.count;
  const h = endSpans(S.v.knots, end);
  const j = end === 'start' ? [0, 1, 2] : [nv - 1, nv - 2, nv - 3];
  const P = new Float64Array(3 * nu);
  const D1 = new Float64Array(3 * nu);
  const D2 = new Float64Array(3 * nu);
  for (let i = 0; i < nu; i++) {
    const [d1, d2] = jetOf(pt(S, i, j[0]!), pt(S, i, j[1]!), pt(S, i, j[2]!), h, end);
    P.set(pt(S, i, j[0]!), 3 * i);
    D1.set(d1, 3 * i);
    D2.set(d2, 3 * i);
  }
  return [P, D1, D2];
}

const mirror3 = (p: ArrayLike<number>): number[] => [p[0]!, -p[1]!, p[2]!];

// ---------------------------------------------------------------------------------------------
// The fill
// ---------------------------------------------------------------------------------------------

/** Clamped cubic knots on [0, 1] whose plus half is `half` (interior values below 1/2), mirrored, with a triple knot at 1/2. */
const mirroredKnots = (half: readonly number[]): number[] => [
  0,
  0,
  0,
  0,
  ...half,
  0.5,
  0.5,
  0.5,
  ...[...half].reverse().map((w) => 1 - w),
  1,
  1,
  1,
  1,
];

/** A curve (3 per control) on knots `from`, refined to knots `to` (which must hold every knot of `from`). */
function refinedTo(points: Float64Array, from: number[], to: ClampedBasis): Float64Array {
  const c = makeCurve({ dim: 3, basis: clampedBasis(3, from), points });
  const have = new Map<number, number>();
  for (const k of from) have.set(k, (have.get(k) ?? 0) + 1);
  const add: number[] = [];
  for (const k of to.knots) {
    const n = have.get(k) ?? 0;
    if (n > 0) have.set(k, n - 1);
    else add.push(k);
  }
  if ([...have.values()].some((n) => n > 0)) throw new Error('refinedTo: a knot is missing from w');
  const r = add.length > 0 ? refineKnots(c, add) : c;
  const out = new Float64Array(3 * to.count);
  for (let i = 0; i < to.count; i++)
    for (let a = 0; a < 3; a++) out[3 * i + a] = r.cw[4 * i + a]! / r.cw[4 * i + 3]!;
  return out;
}

/**
 * The fill of `band` (the ring's plus half: u on `K`, nose 0 to tail 1; v in [1, 3]) inside its
 * deck or tuck foot, with the outline `O` for the corners (module comment).
 */
export function fillOf(band: NurbsSurface, O: NurbsCurve<2>, o: FillOptions): Fill {
  const own = o.study?.corners;
  const [sN, sTOutline] = own ?? fillCorners(O);
  const sT = o.study?.tailCorner ?? sTOutline;
  const end = o.which === 'deck' ? 'start' : 'end';
  const sigma = o.which === 'deck' ? -1 : 1;
  const [noseP, rest] = splitSurface(band, 'u', sN);
  const [mid, tailP] = splitSurface(rest, 'u', sT);
  const nose = joinMirror(noseP, 'start');
  const tail = joinMirror(tailP, 'end');

  // w's knots: the tail and nose stretches mapped, the rows, a spare beside each foot
  const inner = (S: NurbsSurface): number[] => {
    const k = Array.from(S.u.knots);
    return k.slice(4, k.length - 4);
  };
  const aT = 1 - sT;
  const tailRaw = inner(tailP).map((k) => (k - sT) / (2 * aT));
  const noseRaw = inner(noseP)
    .map((k) => (sN - k) / (2 * sN))
    .reverse();
  const gs = [...o.gs].sort((a, b) => b - a);
  const rowHalf = gs.map((g) => 0.5 * (1 - g));
  const spare = 0.5 * rowHalf[0]!;
  const tol = DEFAULT_TOLERANCES.knotRel;
  // a tail knot and a nose knot closer than geom's knot tolerance are one knot (a symmetric
  // outline maps both ends' knots to the same w up to rounding): both curves take one value, a
  // move of the order of rounding in their parameter
  const ring: number[] = [];
  for (const w of [...tailRaw, ...noseRaw].sort((x, y) => x - y))
    if (ring.length === 0 || w - ring[ring.length - 1]! >= tol) ring.push(w);
  const snap = (w: number): number =>
    ring.reduce((m, k) => (Math.abs(k - w) < Math.abs(m - w) ? k : m));
  const tailHalf = tailRaw.map(snap);
  const noseHalf = noseRaw.map(snap);
  const half = [...ring];
  for (const w of [...rowHalf, spare]) if (half.every((k) => Math.abs(k - w) > tol)) half.push(w);
  half.sort((a, b) => a - b);
  const W = clampedBasis(3, mirroredKnots(half));
  const nw = W.count;

  // the end columns and their u-jets, on w
  const noseJet = footJet(nose, end);
  const tailJet = footJet(tail, end);
  const reverse3 = (a: Float64Array): Float64Array => {
    const n = a.length / 3;
    const out = new Float64Array(a.length);
    for (let i = 0; i < n; i++) out.set(a.subarray(3 * (n - 1 - i), 3 * (n - i)), 3 * i);
    return out;
  };
  const kTail = mirroredKnots(tailHalf);
  const kNose = mirroredKnots(noseHalf);
  const [Ct, Ct1, Ct2] = tailJet.map((a) => refinedTo(a, kTail, W)) as [
    Float64Array,
    Float64Array,
    Float64Array,
  ];
  const [Cn, Cn1, Cn2] = noseJet.map((a) => refinedTo(reverse3(a), kNose, W)) as [
    Float64Array,
    Float64Array,
    Float64Array,
  ];

  // the sides' foot rows and w-jets, on the u basis
  const U = mid.u as ClampedBasis;
  const nu = U.count;
  if (nu < 8) throw new Error('fillOf: too few columns between the corners');
  const [B, R1, R2] = footJet(mid, end);
  const hw = endSpans(W.knots, 'start');
  const hu = (e: 'start' | 'end'): [number, number] => endSpans(U.knots, e);

  // the plan map at control level
  const greville = (i: number): number => (U.knots[i + 1]! + U.knots[i + 2]! + U.knots[i + 3]!) / 3;
  const st = o.study ?? {};
  const reach = st.blend ?? FILL_BLEND;
  const tailReach = st.tailBlend ?? reach;
  const ties = st.ties ?? 'all';
  const order = st.tangentRow1 === true ? 1 : (st.order ?? 2);
  const blendAt = (ds: number, r: number): number => (r > 0 ? step((ds * o.halfLength) / r) : 0);
  // what runs along the rows (the blends here, the height laws below) lives on these knots, then takes U's
  const smooth = clampedBasis(3, o.clearEnds === true ? withoutSlivers(U.knots) : U.knots);
  const dropped = knotsMissing(U.knots, Array.from(smooth.knots));
  const alongRows = (f: (s: number) => number): Float64Array => {
    const c = Float64Array.from({ length: smooth.count }, (_, i) => {
      const k = smooth.knots;
      return f((k[i + 1]! + k[i + 2]! + k[i + 3]!) / 3);
    });
    if (dropped.length === 0) return c;
    const r = refineKnots(makeCurve({ dim: 1, basis: smooth, points: c }), dropped);
    return Float64Array.from({ length: nu }, (_, i) => r.cw[2 * i]! / r.cw[2 * i + 1]!);
  };
  const alpha = alongRows((s) => blendAt(sT - s, tailReach));
  const beta = alongRows((s) => blendAt(s - sN, reach));
  const cT = makeCurve({ dim: 3, basis: W, points: Ct });
  const cN = makeCurve({ dim: 3, basis: W, points: Cn });
  const coons = (i: number, w: number): [number, number] => {
    const bx = B[3 * i]!;
    const by = B[3 * i + 1]!;
    const t = curvePoint(cT, w);
    const n = curvePoint(cN, w);
    const linT = [
      (1 - w) * Ct[0]! + w * Ct[3 * (nw - 1)]!,
      (1 - w) * Ct[1]! + w * Ct[3 * (nw - 1) + 1]!,
    ];
    const linN = [
      (1 - w) * Cn[0]! + w * Cn[3 * (nw - 1)]!,
      (1 - w) * Cn[1]! + w * Cn[3 * (nw - 1) + 1]!,
    ];
    return [
      bx + alpha[i]! * (t.x - linT[0]!) + beta[i]! * (n.x - linN[0]!),
      (1 - 2 * w) * by + alpha[i]! * (t.y - linT[1]!) + beta[i]! * (n.y - linN[1]!),
    ];
  };

  // the rows the columns pass through, and their height laws
  const rowW = [...rowHalf, 0.5, ...[...rowHalf].reverse().map((w) => 1 - w)];
  const plusRows = [...rowHalf, 0.5];
  const params: number[] = [];
  for (let k = 3; k < U.knots.length - 4; k++) {
    const a = U.knots[k]!;
    const b = U.knots[k + 1]!;
    if (b > a)
      for (let q = 0; q < FILL_LAW_SAMPLES; q++) params.push(a + ((b - a) * q) / FILL_LAW_SAMPLES);
  }
  params.push(sT);
  const audit = o.audit ?? true;
  /** The fit's own samples: every other one, and the last. */
  const fitted = (k: number): boolean => k % 2 === 0 || k === params.length - 1;
  const fit = params.filter((_, k) => fitted(k));
  let lawHeld = audit ? 0 : NaN;
  let lawFit = audit ? 0 : NaN;
  const zRows = plusRows.map((w) => {
    const plan = makeCurve({
      dim: 2,
      basis: U,
      points: Float64Array.from(Array.from({ length: nu }, (_, i) => coons(i, w)).flat()),
    });
    const heightAt = (s: number): number => {
      const p = curvePoint(plan, s);
      return o.height(p.x, p.y);
    };
    // the slope along the row at an end: a one-sided difference inward with a Richardson step
    const slopeAt = (s: number, inward: 1 | -1): number => {
      const e = (inward * GUARD.gradientStep) / o.halfLength;
      const d = (h: number): number => (heightAt(s + h) - heightAt(s)) / h;
      return 2 * d(e / 2) - d(e);
    };
    const constraints: CurveConstraint<1>[] =
      o.clearEnds === true
        ? (
            [
              [sN, 1],
              [sT, -1],
            ] as const
          ).flatMap(([t, inward]) => [
            { kind: 'point' as const, t, value: heightAt(t) },
            { kind: 'derivative' as const, t, order: 1 as const, value: slopeAt(t, inward) },
          ])
        : [];
    const r = approximateCurve(fit.map(heightAt), 1, {
      constraints,
      params: fit,
      knots: smooth.knots,
      fairness: { bend: LAW_BEND },
    });
    if (!r.ok) throw new Error(`fillOf: row law: ${r.issues.map((i) => i.message).join('; ')}`);
    const curve = dropped.length > 0 ? refineKnots(r.value.curve, dropped) : r.value.curve;
    if (audit)
      params.forEach((s, k) => {
        const e = Math.abs((curvePoint(curve, s) as number) - heightAt(s));
        if (fitted(k)) lawFit = Math.max(lawFit, e);
        else lawHeld = Math.max(lawHeld, e);
      });
    return Float64Array.from({ length: nu }, (_, i) => curve.cw[2 * i]! / curve.cw[2 * i + 1]!);
  });

  // the ratios: each column's natural one (the fill's chord to its first row over its w, over the ring's plan speed)
  const natural = new Float64Array(nu);
  for (let i = 0; i < nu; i++) {
    const [x, y] = coons(i, rowHalf[0]!);
    const chord = Math.hypot(x - B[3 * i]!, y - B[3 * i + 1]!) / rowHalf[0]!;
    natural[i] = chord / Math.hypot(R1[3 * i]!, R1[3 * i + 1]!);
  }
  const tieAngle = new Float64Array(nu);
  for (let i = 0; i < nu; i++) {
    const [x, y] = coons(i, rowHalf[0]!);
    const ax = x - B[3 * i]!;
    const ay = y - B[3 * i + 1]!;
    const bx = sigma * R1[3 * i]!;
    const by = sigma * R1[3 * i + 1]!;
    tieAngle[i] = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * (180 / Math.PI);
  }
  const inBody = Uint8Array.from(alpha, (a, i) => (a === 0 && beta[i] === 0 ? 1 : 0));
  const body = Array.from(natural.subarray(3, nu - 3));
  const lam0 = o.lam ?? 'median';
  const used = Float64Array.from(natural, (v) =>
    lam0 === 'column' ? v : lam0 === 'median' ? median(body) : lam0,
  );
  const lamEnd = (C: Float64Array, C1: Float64Array, col: number, u0: number): number => {
    const r: number[] = [];
    for (let j = 3; j < nw - 3; j++) {
      const wg = (W.knots[j + 1]! + W.knots[j + 2]! + W.knots[j + 3]!) / 3;
      const [x, y] = coons(col, wg);
      const p = curvePoint(makeCurve({ dim: 3, basis: W, points: C }), wg);
      const chord = Math.hypot(x - p.x, y - p.y) / Math.abs(greville(col) - u0);
      r.push(chord / Math.hypot(C1[3 * j]!, C1[3 * j + 1]!));
    }
    return median(r);
  };
  const lamU: [number, number] = [lamEnd(Cn, Cn1, 3, sN), lamEnd(Ct, Ct1, nu - 4, sT)];

  const result = (pts: Float64Array, residual: number, cornerMove: number[]): Fill => ({
    which: o.which,
    surface: makeSurface({ u: U, v: W, points: pts }),
    sN,
    sT,
    mid,
    nose,
    tail,
    natural,
    used,
    lamU,
    rowW,
    lawHeld,
    lawFit,
    residual,
    tieAngle,
    body: inBody,
    cornerMove,
    frame: { B, Cn, Ct, zRows },
  });
  // the plan map's exact controls (w's linear part is reproduced at its Greville abscissae)
  const planCtl = (i: number, j: number): [number, number] => {
    const w = (W.knots[j + 1]! + W.knots[j + 2]! + W.knots[j + 3]!) / 3;
    const d = (C: Float64Array, a: number): number =>
      C[3 * j + a]! - (1 - w) * C[a]! - w * C[3 * (nw - 1) + a]!;
    return [
      B[3 * i]! + alpha[i]! * d(Ct, 0) + beta[i]! * d(Cn, 0),
      (1 - 2 * w) * B[3 * i + 1]! + alpha[i]! * d(Ct, 1) + beta[i]! * d(Cn, 1),
    ];
  };

  // the net, u-major: P[(i * nw + j) * 3]
  const P = new Float64Array(nu * nw * 3);
  if (ties === 'plan') {
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nw; j++) {
        const [x, y] = planCtl(i, j);
        P.set([x, y, o.height(x, y)], (i * nw + j) * 3);
      }
    return result(P, 0, [0, 0, 0, 0]);
  }
  const put = (i: number, j: number, p: ArrayLike<number>): void => {
    for (let a = 0; a < 3; a++) P[(i * nw + j) * 3 + a] = p[a]!;
  };
  const get = (i: number, j: number): number[] => [0, 1, 2].map((a) => P[(i * nw + j) * 3 + a]!);
  // w-ties: rows 0, 1, 2 and their mirrors, every column
  const wTie = (i: number): [number[], number[], number[]] => {
    const l = used[i]!;
    const p0 = Array.from(B.subarray(3 * i, 3 * i + 3));
    const d1 = [0, 1, 2].map((a) => sigma * l * R1[3 * i + a]!);
    const d2 = [0, 1, 2].map((a) => l * l * R2[3 * i + a]!);
    const [p1, p2] = controlsOfJet(p0, d1, d2, hw, 'start');
    return [p0, p1, p2];
  };
  // u-ties: columns 0, 1, 2 at the nose (u start) and at the tail (u end), every row
  const uTie = (
    C: Float64Array,
    C1: Float64Array,
    C2: Float64Array,
    j: number,
    lam: number,
    sgn: number,
    e: 'start' | 'end',
  ): [number[], number[], number[]] => {
    const p0 = Array.from(C.subarray(3 * j, 3 * j + 3));
    const d1 = [0, 1, 2].map((a) => sgn * lam * C1[3 * j + a]!);
    const d2 = [0, 1, 2].map((a) => lam * lam * C2[3 * j + a]!);
    const [p1, p2] = controlsOfJet(p0, d1, d2, hu(e), e);
    return [p0, p1, p2];
  };
  const noseCol = (j: number): [number[], number[], number[]] =>
    uTie(Cn, Cn1, Cn2, j, lamU[0], sigma, 'start');
  const tailCol = (j: number): [number[], number[], number[]] =>
    uTie(Ct, Ct1, Ct2, j, lamU[1], -sigma, 'end');
  for (let j = 0; j < nw; j++) {
    const n = noseCol(j);
    const t = tailCol(j);
    for (let k = 0; k < 3; k++) {
      put(k, j, n[k]!);
      put(nu - 1 - k, j, t[k]!);
    }
  }
  for (let i = 0; i < nu; i++) {
    const r = wTie(i);
    for (let k = 0; k < 3; k++) {
      if (k === 0 || (i > 2 && i < nu - 3)) {
        put(i, k, r[k]!);
        put(i, nw - 1 - k, mirror3(r[k]!));
      }
    }
  }
  // the end columns' foot points are the side rows' (the same ring point, cut twice)
  for (const i of [0, nu - 1]) {
    put(i, 0, B.subarray(3 * i, 3 * i + 3));
    put(i, nw - 1, mirror3(B.subarray(3 * i, 3 * i + 3)));
  }

  // the body's columns: a fair solve through the rows with the ties at both feet
  const target = makeCurve({ dim: 3, basis: W, points: new Float64Array(nw * 3) });
  const zero = { x: 0, y: 0, z: 0 };
  const cons: LinearConstraint[] = [
    { kind: 'point', t: 0, value: zero },
    { kind: 'derivative', t: 0, order: 1, value: zero },
    ...(order === 2 ? [{ kind: 'derivative' as const, t: 0, order: 2 as const, value: zero }] : []),
    ...rowW.map((t) => ({ kind: 'point' as const, t, value: zero })),
    { kind: 'point', t: 1, value: zero },
    { kind: 'derivative', t: 1, order: 1, value: zero },
    ...(order === 2 ? [{ kind: 'derivative' as const, t: 1, order: 2 as const, value: zero }] : []),
  ];
  const prep = prepareFairSolver({
    target,
    dof: makeDofMap(target, []),
    fairness: { bend: 1, on: 'shape', metric: 'parametric' },
    stiffness: 0,
    constraints: cons,
  });
  if (!prep.ok)
    throw new Error(`fillOf: column solver: ${prep.issues.map((i) => i.message).join('; ')}`);
  const vals = new Float64Array(3 * cons.length);
  const col = new Float64Array(nw * 4);
  let residual = 0;
  // row k's law: the plus rows' own, the minus rows' their mirror's
  const m = rowHalf.length;
  const zOf = (i: number, k: number): number => zRows[k <= m ? k : 2 * m - k]![i]!;
  const lo = ties === 'w' ? 0 : order === 2 ? 3 : 2;
  for (let i = lo; i < nu - lo; i++) {
    const p0 = B.subarray(3 * i, 3 * i + 3);
    const l = used[i]!;
    let d1 = [0, 1, 2].map((a) => sigma * l * R1[3 * i + a]!);
    if (st.tangentRow1 === true) {
      const n = surfaceDerivatives(band, greville(i), end === 'start' ? 1 : 3, 1);
      const nx = n.Su.y * n.Sv.z - n.Su.z * n.Sv.y;
      const ny = n.Su.z * n.Sv.x - n.Su.x * n.Sv.z;
      const nz = n.Su.x * n.Sv.y - n.Su.y * n.Sv.x;
      const [x, y] = planCtl(i, 1);
      const p1 = [x, y, p0[2]! - (nx * (x - p0[0]!) + ny * (y - p0[1]!)) / nz];
      d1 = jetOf(p0, p1, p1, hw, 'start')[0];
    }
    const d2 = [0, 1, 2].map((a) => l * l * R2[3 * i + a]!);
    let c = 0;
    const set = (v: ArrayLike<number>): void => {
      vals[3 * c] = v[0]!;
      vals[3 * c + 1] = v[1]!;
      vals[3 * c + 2] = v[2]!;
      c++;
    };
    set(p0);
    set(d1);
    if (order === 2) set(d2);
    rowW.forEach((w, k) => {
      const [x, y] = coons(i, w);
      set([x, y, zOf(i, k)]);
    });
    set(mirror3(p0));
    set(mirror3(d1).map((v) => -v));
    if (order === 2) set(mirror3(d2));
    const rep = solveFairInto(prep.value, vals, col);
    residual = Math.max(residual, rep.constraintResidual);
    for (let j = 0; j < nw; j++) put(i, j, [col[4 * j]!, col[4 * j + 1]!, col[4 * j + 2]!]);
  }

  if (ties !== 'all') return result(P, residual, [0, 0, 0, 0]);
  // the corners: the 2 x 2 inner block, the two ties' least squares with bending energy
  const k2 = order === 2 ? 2 : 1;
  const two = (a: number, b: number): number[] => (k2 === 2 ? [a, b] : [a]);
  const corners: { cols: number[]; rows: number[]; foot: [number, number] }[] = [
    { cols: two(1, 2), rows: two(1, 2), foot: [0, 0] },
    { cols: two(nu - 2, nu - 3), rows: two(1, 2), foot: [nu - 1, 0] },
    { cols: two(1, 2), rows: two(nw - 2, nw - 3), foot: [0, nw - 1] },
    { cols: two(nu - 2, nu - 3), rows: two(nw - 2, nw - 3), foot: [nu - 1, nw - 1] },
  ];
  const mean = new Map<number, number[]>();
  const free: number[] = [];
  for (const cn of corners) {
    const minus = cn.rows[0]! > 2;
    for (const [a, i] of cn.cols.entries())
      for (const [b, j] of cn.rows.entries()) {
        const w = wTie(i)[b + 1]!;
        const jj = b + 1;
        const nose = i < 3;
        const u = (nose ? noseCol(minus ? nw - 1 - jj : jj) : tailCol(minus ? nw - 1 - jj : jj))[
          a + 1
        ]!;
        // the w-tie is built on the plus side and mirrored; the column is already the minus side's
        const wt = minus ? mirror3(w) : w;
        const ut = u;
        const cp = i * nw + j;
        mean.set(
          cp,
          [0, 1, 2].map((k) => 0.5 * (wt[k]! + ut[k]!)),
        );
        free.push(cp);
      }
  }
  for (const [cp, m] of mean) put(Math.floor(cp / nw), cp % nw, m);
  const pre = makeSurface({ u: U, v: W, points: P });
  const isFree = new Set(free);
  const rules: DofRule[] = [];
  for (let cp = 0; cp < nu * nw; cp++) if (!isFree.has(cp)) rules.push({ kind: 'fix', cp });
  const stiff = new Float64Array(nu * nw);
  for (const cp of free) stiff[cp] = 1;
  const plane: LinearConstraint[] = [];
  const planeVals: number[] = [];
  for (const cn of corners) {
    const [fi, fj] = cn.foot;
    const s = fi === 0 ? sN : sT;
    const d = surfaceDerivatives(band, s, end === 'start' ? 1 : 3, 1);
    let n = [
      d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
      d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
      d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
    ];
    if (fj > 0) n = mirror3(n);
    const foot = get(fi, fj);
    const cp = cn.cols[0]! * nw + cn.rows[0]!;
    plane.push({
      kind: 'raw',
      terms: [0, 1, 2].map((axis) => ({ cp, axis: axis as 0 | 1 | 2, coeff: n[axis]! })),
      rhs: 0,
    });
    planeVals.push(n[0]! * foot[0]! + n[1]! * foot[1]! + n[2]! * foot[2]!);
  }
  const cr = prepareFairSolver({
    target: pre,
    dof: makeDofMap(pre, rules),
    fairness: { bend: FILL_CORNER_BEND, on: 'shape', metric: 'parametric' },
    stiffness: stiff,
    constraints: plane,
  });
  if (!cr.ok)
    throw new Error(`fillOf: corner solver: ${cr.issues.map((i) => i.message).join('; ')}`);
  const cv = new Float64Array(3 * plane.length);
  planeVals.forEach((v, k) => (cv[3 * k] = v));
  const out = new Float64Array(nu * nw * 4);
  const rep = solveFairInto(cr.value, cv, out);
  residual = Math.max(residual, rep.constraintResidual);
  const cornerMove = corners.map((cn) => {
    let m = 0;
    for (const i of cn.cols)
      for (const j of cn.rows) {
        const cp = i * nw + j;
        const q = mean.get(cp)!;
        m = Math.max(
          m,
          Math.hypot(out[4 * cp]! - q[0]!, out[4 * cp + 1]! - q[1]!, out[4 * cp + 2]! - q[2]!),
        );
      }
    return m;
  });
  return result(
    Float64Array.from({ length: nu * nw * 3 }, (_, k) => out[4 * Math.floor(k / 3) + (k % 3)]!),
    residual,
    cornerMove,
  );
}
