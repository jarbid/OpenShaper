// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where a polynomial surface is proved regular: its parametrisation does not turn over.
 *
 * **Formulation.** On one Bézier piece of degrees (p, q), `Su` has Bernstein coefficients
 * `p (b[i+1][j] - b[i][j])` of degrees (p - 1, q) and `Sv` has `q (b[i][j+1] - b[i][j])` of degrees
 * (p, q - 1). For a fixed direction d, `(Su x Sv) . d` is then a polynomial of degrees (2p - 1, 2q - 1),
 * and its Bernstein coefficients are the products' own (P&T eq. 1.8; the binomial weights below). A
 * polynomial is a convex combination of its Bernstein coefficients, so if they are all positive the
 * normal is nowhere zero on the closed piece and stays on d's side of its plane: no fold, no pole, at any
 * point, sampled or not.
 *
 * A piece whose coefficients are not all positive is split at its middle both ways (de Casteljau) and
 * tried again, `depth` times; one whose coefficients are all negative is turned over everywhere, and is not
 * split. What is left is returned: those boxes hold a fold or a pole, or are too close to one to tell. The
 * test is one-sided: a box returned is not proved to fold.
 *
 * **Directions.** With `direction` every piece is tried against it (a height field against the vertical:
 * the plan Jacobian keeps its sign over the whole surface). Without, each piece is tried against its own
 * normal at the middle; neighbouring pieces share an edge on which both proofs hold, so on a surface that
 * is C1 there the normal keeps its sense across it.
 *
 * Rounding: a coefficient counts as positive above the kernel's `degenerateRel` of the piece's largest `|Su| |Sv|`.
 */
import { fail } from './errors';
import { refineKnotsSurface } from './surface-ops';
import { DEFAULT_TOLERANCES } from './tolerance';
import type { NurbsSurface, Point3 } from './types';

/** A box of a surface's parameters. */
export interface ParamBox {
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
}

export interface RegularOptions {
  /** The direction `Su x Sv` must keep to (any length); by default each piece's own normal. */
  readonly direction?: Point3;
  /** How often a piece is halved, both ways, before it is given up (default 2). */
  readonly depth?: number;
  /** Only the pieces that meet this box. */
  readonly within?: ParamBox;
}

const choose = (n: number, k: number): number => {
  let c = 1;
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
  return c;
};

/** The knots that raise every interior knot inside the domain to multiplicity `p`. */
function toBezier(knots: ArrayLike<number>, p: number, a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < knots.length; ) {
    const t = knots[i]!;
    let m = 1;
    while (i + m < knots.length && knots[i + m] === t) m++;
    if (t > a && t < b) for (let k = m; k < p; k++) out.push(t);
    i += m;
  }
  return out;
}

/** The middle split of a (p + 1) x (q + 1) net of points along its rows (`along` 'u') or columns. */
function halve(
  b: Float64Array,
  p: number,
  q: number,
  along: 'u' | 'v',
): [Float64Array, Float64Array] {
  const n = along === 'u' ? p : q;
  const m = along === 'u' ? q : p;
  const at = (i: number, j: number): number =>
    3 * (along === 'u' ? i * (q + 1) + j : j * (q + 1) + i);
  const lo = new Float64Array(b.length);
  const hi = new Float64Array(b.length);
  const t = Float64Array.from(b);
  for (let j = 0; j <= m; j++)
    for (let c = 0; c < 3; c++) {
      lo[at(0, j) + c] = t[at(0, j) + c]!;
      hi[at(n, j) + c] = t[at(n, j) + c]!;
      for (let r = 1; r <= n; r++) {
        for (let i = 0; i <= n - r; i++)
          t[at(i, j) + c] = 0.5 * (t[at(i, j) + c]! + t[at(i + 1, j) + c]!);
        lo[at(r, j) + c] = t[at(0, j) + c]!;
        hi[at(n - r, j) + c] = t[at(n - r, j) + c]!;
      }
    }
  return [lo, hi];
}

/** What a piece's coefficients say: all positive, all negative, or neither. */
type Verdict = 'regular' | 'reversed' | 'open';

/** The proof for one piece of degrees (p, q), with its work arrays. */
function prover(p: number, q: number): (b: Float64Array, d: Point3 | undefined) => Verdict {
  const nu = p * (q + 1);
  const nv = (p + 1) * q;
  const Su = new Float64Array(3 * nu);
  const Sv = new Float64Array(3 * nv);
  const width = 2 * q;
  const N = new Float64Array(2 * p * width);
  // the product's coefficient and weight for each pair
  const slotOf = new Int32Array(nu * nv);
  const weight = new Float64Array(nu * nv);
  for (let a = 0; a < nu; a++)
    for (let b = 0; b < nv; b++) {
      const [i, j] = [Math.floor(a / (q + 1)), a % (q + 1)];
      const [k, l] = [Math.floor(b / q), b % q];
      slotOf[a * nv + b] = (i + k) * width + j + l;
      weight[a * nv + b] =
        ((choose(p - 1, i) * choose(p, k)) / choose(2 * p - 1, i + k)) *
        ((choose(q, j) * choose(q - 1, l)) / choose(2 * q - 1, j + l));
    }
  const longest = (a: Float64Array): number => {
    let m = 0;
    for (let i = 0; i < a.length; i += 3) m = Math.max(m, Math.hypot(a[i]!, a[i + 1]!, a[i + 2]!));
    return m;
  };
  return (b, dir) => {
    for (let i = 0; i < p; i++)
      for (let j = 0; j <= q; j++)
        for (let c = 0; c < 3; c++)
          Su[3 * (i * (q + 1) + j) + c] =
            b[3 * ((i + 1) * (q + 1) + j) + c]! - b[3 * (i * (q + 1) + j) + c]!;
    for (let i = 0; i <= p; i++)
      for (let j = 0; j < q; j++)
        for (let c = 0; c < 3; c++)
          Sv[3 * (i * q + j) + c] =
            b[3 * (i * (q + 1) + j + 1) + c]! - b[3 * (i * (q + 1) + j) + c]!;
    let d = dir;
    if (d === undefined) {
      const mean = (a: Float64Array, c: number): number => {
        let s = 0;
        for (let i = c; i < a.length; i += 3) s += a[i]!;
        return s;
      };
      const [ax, ay, az] = [mean(Su, 0), mean(Su, 1), mean(Su, 2)];
      const [bx, by, bz] = [mean(Sv, 0), mean(Sv, 1), mean(Sv, 2)];
      d = { x: ay * bz - az * by, y: az * bx - ax * bz, z: ax * by - ay * bx };
    }
    const l = Math.hypot(d.x, d.y, d.z);
    const floor = DEFAULT_TOLERANCES.degenerateRel * longest(Su) * longest(Sv);
    if (!(l > 0) || !(floor > 0)) return 'open';
    const [dx, dy, dz] = [d.x / l, d.y / l, d.z / l];
    N.fill(0);
    for (let a = 0; a < nu; a++) {
      const [x, y, z] = [Su[3 * a]!, Su[3 * a + 1]!, Su[3 * a + 2]!];
      // (Su x Sv) . d = Sv . (d x Su)
      const cx = dy * z - dz * y;
      const cy = dz * x - dx * z;
      const cz = dx * y - dy * x;
      for (let k = 0; k < nv; k++) {
        const e = a * nv + k;
        const o = slotOf[e]!;
        N[o] = N[o]! + weight[e]! * (cx * Sv[3 * k]! + cy * Sv[3 * k + 1]! + cz * Sv[3 * k + 2]!);
      }
    }
    if (N.every((c) => c > floor)) return 'regular';
    return N.every((c) => c < -floor) ? 'reversed' : 'open';
  };
}

/**
 * The parts of `s` that are not proved regular (module comment), in order of u, then v; none means the
 * whole surface is. `s` must be polynomial (every weight equal) and clamped both ways.
 */
export function unprovenRegular(s: NurbsSurface, o: RegularOptions = {}): ParamBox[] {
  if (s.rational) fail('unsupported', 'unprovenRegular: the surface must be polynomial');
  if (s.u.kind !== 'clamped' || s.v.kind !== 'clamped')
    fail('unsupported', 'unprovenRegular: the surface must be clamped in u and v');
  const p = s.u.degree;
  const q = s.v.degree;
  const inU = toBezier(s.u.knots, p, s.u.domain[0], s.u.domain[1]);
  const inV = toBezier(s.v.knots, q, s.v.domain[0], s.v.domain[1]);
  let S = s;
  if (inU.length > 0) S = refineKnotsSurface(S, 'u', inU);
  if (inV.length > 0) S = refineKnotsSurface(S, 'v', inV);
  const us = [...new Set(S.u.knots)];
  const vs = [...new Set(S.v.knots)];
  const nv = S.v.count;
  const w = S.cw[3]!;
  const prove = prover(p, q);
  const depth = o.depth ?? 2;
  const out: ParamBox[] = [];
  const visit = (b: Float64Array, box: ParamBox, left: number): void => {
    const r = o.within;
    if (r && (box.u1 <= r.u0 || box.u0 >= r.u1 || box.v1 <= r.v0 || box.v0 >= r.v1)) return;
    const verdict = prove(b, o.direction);
    if (verdict === 'regular') return;
    if (left === 0 || verdict === 'reversed') {
      out.push(box);
      return;
    }
    const um = 0.5 * (box.u0 + box.u1);
    const vm = 0.5 * (box.v0 + box.v1);
    halve(b, p, q, 'u').forEach((h, i) => {
      const [u0, u1] = i === 0 ? [box.u0, um] : [um, box.u1];
      halve(h, p, q, 'v').forEach((k, j) => {
        const [v0, v1] = j === 0 ? [box.v0, vm] : [vm, box.v1];
        visit(k, { u0, u1, v0, v1 }, left - 1);
      });
    });
  };
  const b = new Float64Array(3 * (p + 1) * (q + 1));
  for (let i = 0; i + 1 < us.length; i++)
    for (let j = 0; j + 1 < vs.length; j++) {
      for (let r = 0; r <= p; r++)
        for (let c = 0; c <= q; c++)
          for (let k = 0; k < 3; k++)
            b[3 * (r * (q + 1) + c) + k] = S.cw[4 * ((i * p + r) * nv + j * q + c) + k]! / w;
      visit(b, { u0: us[i]!, u1: us[i + 1]!, v0: vs[j]!, v1: vs[j + 1]! }, depth);
    }
  return out;
}
