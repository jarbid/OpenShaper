// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rung 2a of docs/design/clean-ends-spec.md (section 8): a deck (or bottom) fill as ONE values-only 2-D fit with FREE end
 * edges, then the refinement loop of spec section 4. geom's solvers only (`prepareFairSolver`, `solveFairInto`,
 * `makeDofMap`, `refineKnotsSurface`): no new least squares and no new basis. The ring (today's, grown by CLEAN_GROW=1)
 * supplies the plan map and the foot loop and is NOT rebuilt (that is 2b). Study code: no default path reads it.
 *
 * Formulation (spec sections 1 and 3; the "Changing kernel math" write-up is the spec's).
 * - Unknowns: the heights Z_ij of the net on U x W (U = K cut at the fill corners sN, sT, plus insertions; W = the plan's
 *   w knots with the stringer's triple knot at 1/2, plus mirrored insertions). x and y of every control are fixed
 *   (`fixAxes` 3) at the plan map; the minus half is the coordinate-plane `mirror` of the plus half (exact).
 * - Data (soft): q x q Gauss points in every span pair, weight = the pair's plan area / q^2, value h(P(u, w)); the Gauss
 *   points are interior, the edges are not sampled. Values only: no gradient is read anywhere.
 * - Energy: beta (Z_uu^2 + 2 Z_uw^2 + Z_ww^2) in the 'scaled' metric, `on: 'shape'`, speeds from the plan with the reference z.
 * - Hard rows (raw, linear in Z): the stringer identity Z_i,c-1 = Z_i,c (x_w = 0 there, so z_y = 0); and at each plus-side
 *   fill corner the boundary loop (side foot in u = s, end edge in w with |dw/ds| = 1 / (2 sN) or 1 / (2 (1 - sT))) is C1
 *   and C2 in the ring's s: Z_u -+ lam Z_w = 0 and Z_uu - lam^2 Z_ww = 0 (lam = |dw/ds|; nose +, tail -). Nothing ties the
 *   fill to the ring: the boundary is free.
 * Continuity class: C2 interior (bicubic, simple knots), G1 across the stringer exactly (control rows), C0 in parameter at the
 * triple knot; the boundary loop C2 in s through each corner (the fill's own normal is singular there: spec section 3).
 * Failure modes: spec section 6 (F1 W rows explode, F2 beta bias at a free edge, F3 facets in the strips, F5 corners).
 */
import { refineKnotsSurface, surfacePoint } from '@openshaper/geom';
import type { LinearConstraint, NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import { LAW_BEND } from './clean-curves';
import type { Height } from './clean-gates-authored';
import type { Heights } from './clean-heights';
import { dataOf, distinct, latticeOf, planInverse, solveNet } from './clean-fillfirst2-net';
import { endPassOf, judgeEnd, newEndState } from './clean-fillfirst2-e2';
import type { EndPass, EndRule } from './clean-fillfirst2-e2';

export interface FitOptions {
  /** The data height at a plan point: the extrapolated panel (run 1a) or the mesh rays in the strips (run 1b). */
  readonly data: Height;
  /** beta of the energy (default LAW_BEND). */
  readonly beta?: number;
  /** Gauss points per direction and span pair (default 4). */
  readonly q?: number;
  /** Refinement marks only samples whose plan x (cm from the tail) is within this (default 10): misses elsewhere are printed. */
  readonly window?: number;
  /** U and W control counts stay within this multiple of their starting counts (default 2). */
  readonly cap?: number;
  /** Plan points read from the authored side (spec 4 (b)): station lines and strip grids. */
  readonly points?: readonly (readonly [number, number])[];
  /** False: the starting net only, no refinement. */
  readonly refine?: boolean;
  /**
   * DIAGNOSTIC, never part of a row: after the loop has stopped, this many more bisections of the last u span at the tail
   * end (no marking), each refitted; `FitResult.forced` holds those nets.
   */
  readonly extra?: number;
  /** Called after every solve with the pass number and its net (row 1b reads the edge slope over the last passes). */
  readonly onPass?: (pass: number, net: NurbsSurface, forced: boolean) => void;
  /**
   * Rung 2b-1 (additive, off by default: absent = 2a's loop exactly). The end-span rule E2 of spec 10.2 (clean-fillfirst2-e2.ts):
   * the end u spans are also marked, in u, when E2 exceeds `end.limit`, only where the edge lies within `window`; the guard
   * (closed once E2 and curveFit are met in every pair of the column: never split in u again) and the F9 stop.
   */
  readonly end?: EndRule;
  /** Rung 2b-1 (additive): owner-reserved features (spec 4). A labelled sample does not mark a span; its residual is only reported. */
  readonly reserved?: (x: number, y: number, stringerSpan: boolean) => string | null;
  /**
   * Rung R1 (additive, off by default): more hard rows on every net of the loop (the homogeneous tie rows of a feature
   * term, docs/design/convert-features.md section 2), as a function of the plan being solved.
   */
  readonly rows?: (plan: NurbsSurface) => LinearConstraint[];
}

export interface Peak {
  readonly max: number;
  readonly x: number;
  readonly y: number;
}
export interface PassRead {
  readonly pass: number;
  readonly nu: number;
  readonly nw: number;
  readonly samples: number;
  readonly fit: Peak;
  readonly held: Peak;
  readonly auth: Peak;
  readonly window: Peak;
  readonly body: Peak;
  /** The largest error at x <= window outside the refused span pairs. */
  readonly outside: number;
  readonly marked: number;
  readonly refusedNew: number;
  readonly blocked: number;
  readonly insU: number;
  readonly insW: number;
  readonly ms: {
    readonly data: number;
    readonly prep: number;
    readonly solve: number;
    readonly read: number;
  };
  readonly rows: string;
  /** Rung 2b-1: the labelled owner-reserved samples' largest residuals, the end columns' E2 reading (null: rule off). */
  readonly reserved: Record<string, Peak>;
  readonly ends: Record<'nose' | 'tail', EndPass> | null;
  readonly e2Marked: number;
  readonly guardBlocked: number;
}
export interface Refused {
  readonly key: string;
  readonly err: number;
  readonly x: number;
  readonly y: number;
  readonly uSpan: number;
  readonly wSpan: number;
}
export interface FitResult {
  readonly net: NurbsSurface;
  readonly nu0: number;
  readonly nw0: number;
  readonly passes: PassRead[];
  readonly refused: Refused[];
  readonly forced: NurbsSurface[];
  /** Rung 2b-1: 'F9' when the loop stopped on the F9 signature; E2 refusals and guard-blocked u marks, as text. */
  readonly stop: 'done' | 'F9';
  readonly e2Refused: string[];
  readonly guarded: string[];
}

const spanOf = (k: readonly number[], v: number): number => {
  let [lo, hi] = [0, k.length - 2];
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (k[m]! <= v) lo = m;
    else hi = m - 1;
  }
  return lo;
};

const peakOf = (): { max: number; x: number; y: number } => ({ max: 0, x: NaN, y: NaN });
const take = (p: { max: number; x: number; y: number }, r: number, x: number, y: number): void => {
  if (Math.abs(r) > p.max) Object.assign(p, { max: Math.abs(r), x, y });
};

/** The fit and its refinement loop (spec section 4) on the plan map of `F0` (its x, y; its z is the reference for the speeds). */
export function fitFill(F0: Heights, o: FitOptions, say: (line: string) => void): FitResult {
  const [q, beta, win, cap] = [o.q ?? 4, o.beta ?? LAW_BEND, o.window ?? 10, o.cap ?? 2];
  const tol = CLEAN_BUDGET.curveFit;
  const H = o.data;
  let plan = F0.surface;
  const [nu0, nw0] = [plan.u.count, plan.v.count];
  const inv = planInverse(plan);
  const auth = (o.points ?? []).flatMap(([x, y]) => {
    const uw = inv(x, y);
    return uw === null ? [] : [{ u: uw[0], w: uw[1], x, y }];
  });
  say(`authored-side points: ${auth.length} of ${(o.points ?? []).length} inverted`);
  const keyOf = (ku: number[], kw: number[], a: number, b: number): string =>
    `${ku[a]}|${ku[a + 1]}|${kw[b]}|${kw[b + 1]}`;
  let hist = new Map<string, number[]>();
  let dead = new Set<string>();
  const refused = new Map<string, Refused>();
  const passes: PassRead[] = [];
  const endStates = { nose: newEndState(), tail: newEndState() };
  const e2Refused: string[] = [];
  const guarded: string[] = [];
  let stop: 'done' | 'F9' = 'done';
  let net = plan;
  for (let pass = 0; ; pass++) {
    const t0 = performance.now();
    const d = dataOf(plan, H, q);
    const t1 = performance.now();
    const sol = solveNet(plan, d, beta, o.rows);
    net = sol.net;
    o.onPass?.(pass, net, false);
    const t2 = performance.now();
    const [ku, kw] = [distinct(plan.u), distinct(plan.v)];
    const [mu, mw] = [ku.length - 1, kw.length - 1];
    const eAll = new Float64Array(mu * mw);
    const eWin = new Float64Array(mu * mw);
    const ru = new Float64Array(mu * mw);
    const rw = new Float64Array(mu * mw);
    const where = Array.from({ length: mu * mw }, () => peakOf());
    const pk = { fit: peakOf(), held: peakOf(), auth: peakOf(), window: peakOf(), body: peakOf() };
    const rsv: Record<string, { max: number; x: number; y: number }> = {};
    const see = (
      kind: 'fit' | 'held' | 'auth',
      p: number,
      r: number,
      x: number,
      y: number,
    ): void => {
      const lab = o.reserved?.(x, y, Math.abs(kw[(p % mw) + 1]! - 0.5) < 1e-12) ?? null;
      if (lab !== null) return take((rsv[lab] ??= peakOf()), r, x, y);
      take(pk[kind], r, x, y);
      take(x <= win ? pk.window : pk.body, r, x, y);
      take(where[p]!, r, x, y);
      eAll[p] = Math.max(eAll[p]!, Math.abs(r));
      if (x <= win) eWin[p] = Math.max(eWin[p]!, Math.abs(r));
    };
    for (let k = 0; k < d.lat.us.length; k++) {
      const p = Math.floor(k / d.lat.per);
      see(
        'fit',
        p,
        surfacePoint(net, d.lat.us[k]!, d.lat.ws[k]!).z - d.points[3 * k + 2]!,
        d.points[3 * k]!,
        d.points[3 * k + 1]!,
      );
    }
    const hl = latticeOf(plan.u, plan.v, [0, 0.25, 0.5, 0.75, 1]);
    for (let p = 0; p < mu * mw; p++) {
      const res: number[] = [];
      for (let m = 0; m < hl.per; m++) {
        const k = p * hl.per + m;
        const s = surfacePoint(net, hl.us[k]!, hl.ws[k]!);
        res.push(s.z - H(s.x, s.y));
        see('held', p, res[m]!, s.x, s.y);
      }
      const rng = (idx: (i: number, j: number) => number, along: boolean): number => {
        let m = 0;
        for (let a = 0; a < 5; a++) {
          const v = Array.from({ length: 5 }, (_, b) => res[along ? idx(b, a) : idx(a, b)]!);
          m = Math.max(m, Math.max(...v) - Math.min(...v));
        }
        return m;
      };
      ru[p] = rng((i, j) => i * 5 + j, true);
      rw[p] = rng((i, j) => i * 5 + j, false);
    }
    for (const a of auth) {
      const s = surfacePoint(net, a.u, a.w);
      see('auth', spanOf(ku, a.u) * mw + spanOf(kw, a.w), s.z - H(a.x, a.y), a.x, a.y);
    }
    const t3 = performance.now();

    // marking, refusal, cap
    const hasW = (b: number): boolean => kw[b + 1]! <= 0.5 + 1e-12;
    let refusedNew = 0;
    const want: { err: number; dir: 'u' | 'w'; t: number }[] = [];
    // rule E2 (spec 10.2) on the end u spans: read, judge (closure, F9, refusal), mark; all off unless o.end is given
    const limit = o.end?.limit ?? Infinity;
    const ends = o.end?.read(net) ?? null;
    const endPass: Record<'nose' | 'tail', EndPass> | null =
      ends === null
        ? null
        : {
            nose: endPassOf(ends.nose, eAll, 0, mw, ku[1]! - ku[0]!, limit, tol),
            tail: endPassOf(ends.tail, eAll, mu - 1, mw, ku[mu]! - ku[mu - 1]!, limit, tol),
          };
    let [f9, e2Marked, guardBlocked] = [false, 0, 0];
    if (endPass !== null)
      for (const side of ['nose', 'tail'] as const) {
        const j = judgeEnd(endStates[side], endPass[side], limit);
        f9 ||= j.f9;
        if (j.refusedNow)
          e2Refused.push(
            `${side} end, pass ${pass}: E2 ${endPass[side].e2.toExponential(2)} at x ${endPass[side].x.toFixed(2)}, y ${endPass[side].y.toFixed(2)} not halved over two bisections of the end span`,
          );
      }
    for (let p = 0; p < mu * mw; p++) {
      const [a, b] = [Math.floor(p / mw), p % mw];
      const key = keyOf(ku, kw, a, b);
      const list = hist.get(key) ?? [];
      list[Math.max(0, list.length - 1)] = eAll[p]!;
      hist.set(key, list);
      const side = endPass === null ? null : a === 0 ? 'nose' : a === mu - 1 ? 'tail' : null;
      const st = side === null ? null : endStates[side];
      const [eE, xE] =
        side === null || ends === null ? [NaN, NaN] : [ends[side].e2[b]!, ends[side].x[b]!];
      const markE = st !== null && !st.dead && eE > limit && xE <= win;
      const markH = hasW(b) && eWin[p]! > tol && !dead.has(key);
      if (!markE && !markH) continue;
      const reqs: { err: number; dir: 'u' | 'w' }[] = [];
      if (markH && list.length >= 3 && eAll[p]! > list[list.length - 3]! / 2) {
        dead.add(key);
        refusedNew++;
        refused.set(key, {
          key,
          err: eAll[p]!,
          x: where[p]!.x,
          y: where[p]!.y,
          uSpan: ku[a + 1]! - ku[a]!,
          wSpan: kw[b + 1]! - kw[b]!,
        });
      } else if (markH) reqs.push({ err: eAll[p]!, dir: ru[p]! >= rw[p]! ? 'u' : 'w' });
      if (markE) {
        reqs.push({ err: eE, dir: 'u' });
        e2Marked++;
      }
      for (const r of reqs) {
        if (st !== null && st.closed && r.dir === 'u') {
          guardBlocked++;
          guarded.push(
            `${side} end, pass ${pass}: u mark of the closed end span blocked (error ${r.err.toExponential(2)}, pair ${b}, x ${where[p]!.x.toFixed(2)}, y ${where[p]!.y.toFixed(2)})`,
          );
          continue;
        }
        want.push({
          err: r.err,
          dir: r.dir,
          t: r.dir === 'u' ? (ku[a]! + ku[a + 1]!) / 2 : (kw[b]! + kw[b + 1]!) / 2,
        });
      }
    }
    want.sort((x, y) => y.err - x.err);
    const insU: number[] = [];
    const insW: number[] = [];
    let blocked = 0;
    for (const w of want) {
      const set = w.dir === 'u' ? insU : insW;
      if (set.includes(w.t)) continue;
      const [nU, nW] = [plan.u.count + insU.length, plan.v.count + 2 * insW.length];
      if (w.dir === 'u' ? nU + 1 > cap * nu0 : nW + 2 > cap * nw0) blocked++;
      else set.push(w.t);
    }
    let outside = 0;
    for (let p = 0; p < mu * mw; p++)
      if (!dead.has(keyOf(ku, kw, Math.floor(p / mw), p % mw)))
        outside = Math.max(outside, eWin[p]!);
    const insWAll = [...insW, ...insW.map((t) => 1 - t)].sort((x, y) => x - y);
    insU.sort((x, y) => x - y);
    const L = (r: Peak): string =>
      `${r.max.toExponential(2)} (x ${r.x.toFixed(2)}, y ${r.y.toFixed(2)})`;
    passes.push({
      pass,
      nu: plan.u.count,
      nw: plan.v.count,
      samples: d.lat.us.length,
      fit: pk.fit,
      held: pk.held,
      auth: pk.auth,
      window: pk.window,
      body: pk.body,
      outside,
      marked: want.length,
      refusedNew,
      blocked,
      insU: insU.length,
      insW: insW.length,
      ms: { data: t1 - t0, prep: sol.prep, solve: sol.solve, read: t3 - t2 },
      rows: sol.rows,
      reserved: rsv,
      ends: endPass,
      e2Marked,
      guardBlocked,
    });
    say(
      `pass ${pass}: ${plan.u.count} x ${plan.v.count} controls, ${d.lat.us.length} data; fit max ${L(pk.fit)}; held-out ${L(pk.held)}; authored ${L(pk.auth)}; x <= ${win}: ${L(pk.window)}; x > ${win}: ${L(pk.body)}; marked ${want.length}, refused now ${refusedNew}, cap-blocked ${blocked}; insert ${insU.length} U + ${insW.length} W pairs; ms data ${(t1 - t0).toFixed(0)} prep ${sol.prep.toFixed(0)} solve ${sol.solve.toFixed(0)} read ${(t3 - t2).toFixed(0)}; ${sol.rows}`,
    );
    if (endPass !== null) {
      const E = (r: EndPass): string =>
        `${r.e2.toExponential(2)} (x ${r.x.toFixed(2)}, y ${r.y.toFixed(2)}; inside the corner zone ${r.e2In.toExponential(2)}), edge dz ${r.dz.toExponential(1)}, column ${r.col.toExponential(1)}, end span ${r.hU.toExponential(3)}`;
      say(
        `  E2 (limit ${limit}): nose ${E(endPass.nose)}; tail ${E(endPass.tail)}; closed ${endStates.nose.closed}/${endStates.tail.closed}; e2 marks ${e2Marked}, guard-blocked ${guardBlocked}${f9 ? '; F9 SIGNATURE, stop' : ''}`,
      );
    }
    if (ends !== null)
      say(
        `  E2 along the tail edge, per W span from the tip (x of the largest point: E2): ${Array.from(
          ends.tail.e2,
          (e, b) => (Number.isNaN(e) ? '' : `${ends.tail.x[b]!.toFixed(2)}:${e.toExponential(1)}`),
        )
          .filter((s) => s !== '')
          .slice(0, 16)
          .join(' ')}`,
      );
    for (const [k, v] of Object.entries(rsv))
      say(
        `  reserved ${k}: largest residual ${v.max.toExponential(2)} at x ${v.x.toFixed(2)}, y ${v.y.toFixed(2)} (does not mark)`,
      );
    if (f9) {
      stop = 'F9';
      break;
    }
    if (o.refine === false || (insU.length === 0 && insW.length === 0)) break;
    if (o.end !== undefined) {
      endStates.nose.split = insU.includes((ku[0]! + ku[1]!) / 2);
      endStates.tail.split = insU.includes((ku[mu - 1]! + ku[mu]!) / 2);
    }

    // insert (exact), carry the lineage: a child of a split pair opens a new generation
    const hist2 = new Map<string, number[]>();
    const dead2 = new Set<string>();
    const cut = (lo: number, hi: number, ins: number[]): number[] => [
      lo,
      ...ins.filter((t) => t > lo && t < hi),
      hi,
    ];
    for (let p = 0; p < mu * mw; p++) {
      const [a, b] = [Math.floor(p / mw), p % mw];
      const key = keyOf(ku, kw, a, b);
      const [us, ws] = [cut(ku[a]!, ku[a + 1]!, insU), cut(kw[b]!, kw[b + 1]!, insWAll)];
      for (let i = 0; i + 1 < us.length; i++)
        for (let j = 0; j + 1 < ws.length; j++) {
          const ck = `${us[i]}|${us[i + 1]}|${ws[j]}|${ws[j + 1]}`;
          const list = hist.get(key)!;
          hist2.set(ck, us.length + ws.length > 4 ? [...list, NaN] : list);
          if (dead.has(key)) dead2.add(ck);
        }
    }
    hist = hist2;
    dead = dead2;
    let next = net;
    if (insU.length > 0) next = refineKnotsSurface(next, 'u', insU);
    if (insWAll.length > 0) next = refineKnotsSurface(next, 'v', insWAll);
    plan = next;
  }
  const formal = net;
  const forced: NurbsSurface[] = [];
  for (let e = 0; e < (o.extra ?? 0); e++) {
    const ku = distinct(net.u);
    plan = refineKnotsSurface(net, 'u', [(ku[ku.length - 1]! + ku[ku.length - 2]!) / 2]);
    net = solveNet(plan, dataOf(plan, H, q), beta, o.rows).net;
    forced.push(net);
    o.onPass?.(passes.length + e, net, true);
  }
  return {
    net: formal,
    nu0,
    nw0,
    passes,
    refused: [...refused.values()],
    forced,
    stop,
    e2Refused,
    guarded,
  };
}
