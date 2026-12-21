// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail ring's chain across: the seams of a control column, the ties that make two pieces meet
 * smoothly there, and each column's own speed ratio (docs/design/clean-patches.md, section 2). Also the
 * mirror of a surface in the stringer's plane.
 */
import { basisDersInto, createScratch, findSpan, transformSurface } from '@openshaper/geom';
import type { Affine3, ClampedBasis, LinearConstraint, NurbsSurface } from '@openshaper/geom';

/** The seams of the chain, in v. */
export const SEAMS = [1, 2, 3] as const;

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

/** One-sided basis derivatives (orders 1 and 2) at `v`: `[cp, d1, d2][]`. */
export function oneSided(
  V: ClampedBasis,
  v: number,
  side: 'left' | 'right',
): [number, number, number][] {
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

/** The plane y = 0 as an affine map: the mirror of the plus side. */
export const MIRROR: Affine3 = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0];

/** The mirror (y to -y) of a surface: the minus side's rail and tuck faces. */
export const mirrored = (s: NurbsSurface): NurbsSurface => transformSurface(s, MIRROR);
