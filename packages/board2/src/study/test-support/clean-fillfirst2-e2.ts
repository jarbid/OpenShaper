// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rung 2b-1: the end-span rule E2 of docs/design/clean-ends-spec.md 10.2 ("Changing kernel math" write-up = that section).
 *
 * Formulation. At a point P of an end edge (u = sN nose, u = sT tail) of a fill with plan map (x, y) and height z, with n the
 * foot's inward plan normal (perpendicular to the edge's plan tangent, towards the fill) and b = band_end the plan distance
 * from P to the outline (the band for the deck, the tuck for the bottom: the foot is the outline offset by it), the ring would
 * read the fill's own slope along -n as its shoulder slope sigma_fill. The shoulder it builds is
 *   E2 = b |sigma_fill - s_target| = | b dz/dn (fill, at P) - (H(P + b n) - H(P)) |,
 * the fill's tangent prediction over the band less the target's rise over it (two heights, no gradient of the target). dz/dn is
 * the plan gradient of z (from the fill's own Jacobian, J^-T (z_u, z_w)) dotted with n. The edge points are the Gauss points of
 * every W span of the plus half; those within `cornerZone` of the fill's corner are reported, never marked.
 * Continuity class: none claimed, it is a reading. Behaviour at the nose and tail ends: both ends are read the same way; the
 * stringer end of the edge (w = 1/2) is a plain edge point. Assumptions: H is C0 inside the foot loop; the foot is an offset
 * of the outline (b = the plan distance); n is regular off the corner. Failure modes: F9 (E2 rises while the edge height
 * residual falls after a split of the end span), E2 that does not halve over two bisections (a crease inside the end span).
 */
import { gaussLegendre, surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { distinct } from './clean-fillfirst2-net';
import type { Height } from './clean-gates-authored';

/** One end's edge reading, per W span b (NaN beyond the plus half). */
export interface EdgeRead {
  /** The largest E2 (cm) over the span's edge points outside the corner zone (NaN: none there), and where. */
  readonly e2: Float64Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** The largest E2 inside the corner zone (reported only). */
  readonly e2In: Float64Array;
  /** The largest |edge height - target| over the span's edge points. */
  readonly dz: Float64Array;
}
export interface EndsRead {
  readonly nose: EdgeRead;
  readonly tail: EdgeRead;
}
export interface EndRule {
  /** The marking allocation endThickness / 2 (cm): never a gate. */
  readonly limit: number;
  readonly read: (net: NurbsSurface) => EndsRead;
}

/** The rule: `H` the target (the panel), `dist` the plan distance to the outline, `cornerZone` (cm), q Gauss points per W span. */
export function endRuleOf(
  H: Height,
  dist: (x: number, y: number) => number,
  limit: number,
  cornerZone: number,
  q = 4,
): EndRule {
  const g = gaussLegendre(q);
  const read = (net: NurbsSurface): EndsRead => {
    const [ku, kw] = [distinct(net.u), distinct(net.v)];
    const mw = kw.length - 1;
    const side = (nose: boolean): EdgeRead => {
      const u = nose ? ku[0]! : ku[ku.length - 1]!;
      const c = surfacePoint(net, u, 0);
      const r = {
        e2: new Float64Array(mw).fill(NaN),
        x: new Float64Array(mw).fill(NaN),
        y: new Float64Array(mw).fill(NaN),
        e2In: new Float64Array(mw).fill(NaN),
        dz: new Float64Array(mw).fill(NaN),
      };
      for (let b = 0; b < mw && kw[b + 1]! <= 0.5 + 1e-12; b++) {
        r.dz[b] = 0;
        for (let k = 0; k < q; k++) {
          const w = kw[b]! + ((kw[b + 1]! - kw[b]!) * (g.nodes[k]! + 1)) / 2;
          const d = surfaceDerivatives(net, u, w, 1);
          const tl = Math.hypot(d.Sv.x, d.Sv.y);
          let [nx, ny] = [-d.Sv.y / tl, d.Sv.x / tl];
          const [ix, iy] = nose ? [d.Su.x, d.Su.y] : [-d.Su.x, -d.Su.y];
          if (nx * ix + ny * iy < 0) [nx, ny] = [-nx, -ny];
          const det = d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
          const gx = (d.Su.z * d.Sv.y - d.Su.y * d.Sv.z) / det;
          const gy = (d.Su.x * d.Sv.z - d.Sv.x * d.Su.z) / det;
          const band = dist(d.S.x, d.S.y);
          const h0 = H(d.S.x, d.S.y);
          const e = Math.abs(
            band * (gx * nx + gy * ny) - (H(d.S.x + band * nx, d.S.y + band * ny) - h0),
          );
          r.dz[b] = Math.max(r.dz[b]!, Math.abs(d.S.z - h0));
          const inZone = Math.hypot(d.S.x - c.x, d.S.y - c.y) < cornerZone;
          if (inZone) r.e2In[b] = Math.max(r.e2In[b]!, e);
          else if (!(e <= r.e2[b]!)) {
            r.e2[b] = e;
            r.x[b] = d.S.x;
            r.y[b] = d.S.y;
          }
        }
      }
      return r;
    };
    return { nose: side(true), tail: side(false) };
  };
  return { limit, read };
}

/** One end column at one pass. */
export interface EndPass {
  /** The largest E2 outside the corner zone, where, and the largest inside it (reported). */
  readonly e2: number;
  readonly x: number;
  readonly y: number;
  readonly e2In: number;
  /** The largest edge height residual, the largest pair residual of the column, and the end u span (parameter units). */
  readonly dz: number;
  readonly col: number;
  readonly hU: number;
  /** E2 and curveFit both met in every pair of the column, now. */
  readonly met: boolean;
}

/** The end column's reading from an edge reading and the pairs' residuals (`eAll[a * mw + b]`). */
export function endPassOf(
  r: EdgeRead,
  eAll: Float64Array,
  a: number,
  mw: number,
  hU: number,
  limit: number,
  tol: number,
): EndPass {
  let [e2, x, y, e2In, dz, col] = [0, NaN, NaN, 0, 0, 0];
  for (let b = 0; b < mw; b++) {
    if (Number.isNaN(r.dz[b]!)) continue;
    if (r.e2[b]! > e2) [e2, x, y] = [r.e2[b]!, r.x[b]!, r.y[b]!];
    e2In = Math.max(e2In, r.e2In[b] ?? 0);
    dz = Math.max(dz, r.dz[b]!);
    col = Math.max(col, eAll[a * mw + b]!);
  }
  return { e2, x, y, e2In, dz, col, hU, met: e2 <= limit && col <= tol };
}

/** What carries from pass to pass for one end: closure (sticky), the E2 refusal, the lineage's history. */
export interface EndState {
  closed: boolean;
  dead: boolean;
  /** The end span was bisected between the previous pass and this one. */
  split: boolean;
  prev: EndPass | null;
  hist: number[];
}
export const newEndState = (): EndState => ({
  closed: false,
  dead: false,
  split: false,
  prev: null,
  hist: [],
});

/**
 * Judge one end after its reading. Closure: E2 and curveFit met in every pair, once, for good (the guard: the end u span is
 * never split again). F9: after a split of the end span E2 rose by more than 10 % while the edge height residual fell. Refusal:
 * E2 over the limit and not halved over two bisections of the end span (a crease inside it): it stops asking, reported.
 */
export function judgeEnd(
  st: EndState,
  p: EndPass,
  limit: number,
): { f9: boolean; refusedNow: boolean } {
  let f9 = false;
  if (st.split && st.prev !== null) {
    f9 = p.e2 > 1.1 * st.prev.e2 && p.dz < st.prev.dz;
    st.hist.push(p.e2);
  } else if (st.hist.length === 0) st.hist.push(p.e2);
  let refusedNow = false;
  if (!st.dead && p.e2 > limit && st.hist.length >= 3 && p.e2 > st.hist[st.hist.length - 3]! / 2) {
    st.dead = true;
    refusedNow = true;
  }
  st.closed ||= p.met;
  st.prev = p;
  return { f9, refusedNow };
}
