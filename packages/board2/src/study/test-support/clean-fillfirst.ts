// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the fill-first experiment (docs/design/clean-ends-formulation.md, section 9) reads off a
 * `ties: 'g0'` fill besides the gate rows of clean-rows.ts: the fill's slope across its foot beside
 * the panel's and the ring's law, the foot's height and the first strip, the ring's rail numbers that
 * would move if the ring took the fill's slope, a law fitted on K, and the fill's own u-curvature at its
 * end edges. Reading only: nothing here feeds a ring or a fill.
 *
 * The foot loop is one curve in the ring's s (0 the nose tip, 1 the tail tip): the fill's side foot
 * (u = s, w = 0) between its corners, its tail edge (u = sT, w = (s - sT) / (2 (1 - sT))) and its nose
 * edge (u = sN, w = (sN - s) / (2 sN)). A slope is the fill's plan gradient there (S_u and S_w against
 * the plan Jacobian), along -n, n the outline's inward unit normal (the ring's `sigD` and `sigB`: clean-native.ts).
 */
import { curveDerivatives, curvePoint, surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import type { ClampedBasis } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import { cubicKnots, fitEntries, fitLaw, lawError, unionKnots } from './clean-curves';
import { e2, f, nearCorner } from './clean-gates';
import { heightOver } from './clean-gates-authored';
import { greville } from './clean-heights';
import type { Heights } from './clean-heights';
import { widthAt } from './clean-run';
import type { BoardRun } from './clean-run';

/** One reading of a fill's foot at the ring's s. */
export interface FootRead {
  readonly s: number;
  /** The foot's plan point. */
  readonly x: number;
  readonly y: number;
  /** The fill's slope across the foot, the panel's at the foot, and the ring's fitted law (sigD or sigB) at s. */
  readonly fill: number;
  readonly panel: number;
  readonly law: number;
  /** The foot's height less the panel's (G0 holds it to the ring's foot). */
  readonly e: number;
  /** The plan distance from the foot to the fill's first interior control line, and the fill's height less the panel's there. */
  readonly d: number;
  readonly r: number;
  /** The plan distance to the nearest of the fill's four corners. */
  readonly corner: number;
  /** Whether the foot is on the fill's side edge (else an end edge). */
  readonly side: boolean;
}

/** A fill's point and its plan gradient (dz/dx, dz/dy) at (u, w); the stringer's left side at w = 1/2. */
export function gradientAt(
  S: Heights['surface'],
  u: number,
  w: number,
): { x: number; y: number; z: number; gx: number; gy: number } {
  const dv = surfaceDerivatives(S, u, w, 1, w >= 0.5 - 1e-12 ? { v: 'left' } : undefined);
  const det = dv.Su.x * dv.Sv.y - dv.Su.y * dv.Sv.x;
  return {
    x: dv.S.x,
    y: dv.S.y,
    z: dv.S.z,
    gx: (dv.Su.z * dv.Sv.y - dv.Su.y * dv.Sv.z) / det,
    gy: (dv.Su.x * dv.Sv.z - dv.Su.z * dv.Sv.x) / det,
  };
}

/** The foot reader of one fill on one board's run. */
export function footReader(run: BoardRun, F: Heights): (s: number) => FootRead {
  const { sN, sT } = F;
  const aT = 1 - sT;
  const { O, laws } = run.rr.pb;
  const law = laws[F.which === 'deck' ? 'sigD' : 'sigB'];
  const H = run.heightOf(F.which);
  const G = new Float64Array(3);
  const S = F.surface;
  const [u1, uN] = [greville(S.u, 1), greville(S.u, S.u.count - 2)];
  const w1 = greville(S.v, 1);
  return (s) => {
    const side = s >= sN && s <= sT;
    const [u, w] = s < sN ? [sN, (sN - s) / (2 * sN)] : s > sT ? [sT, (s - sT) / (2 * aT)] : [s, 0];
    const q = gradientAt(S, u, w);
    const t = curveDerivatives(O, s, 1)[1]!;
    const l = Math.hypot(t.x, t.y);
    const [nx, ny] = [-t.y / l, t.x / l];
    run.sec.panel(F.which, q.x, q.y, G);
    const p1 = side ? surfacePoint(S, u, w1) : surfacePoint(S, s < sN ? u1 : uN, w);
    return {
      s,
      x: q.x,
      y: q.y,
      fill: -(q.gx * nx + q.gy * ny),
      panel: -(G[1]! * nx + G[2]! * ny),
      law: curvePoint(law, s) as number,
      e: q.z - H(q.x, q.y),
      d: Math.hypot(p1.x - q.x, p1.y - q.y),
      r: p1.z - H(p1.x, p1.y),
      corner: nearCorner(F, q.x, q.y),
      side,
    };
  };
}

/** The foot read every `step` cm of the half outline (`run.half` long), s = `s0` (0 by default) to 1. */
export function footSeries(
  read: (s: number) => FootRead,
  half: number,
  step = 0.01,
  s0 = 0,
): FootRead[] {
  const n = Math.round(half / step);
  const k0 = Math.floor(s0 * n);
  return Array.from({ length: n + 1 - k0 }, (_, k) => read((k + k0) / n));
}

/** The s at which the foot's x crosses `x0`, from the tail tip toward the nose; null if it never does. */
export function sAtX(rs: readonly FootRead[], x0: number): number | null {
  for (let k = rs.length - 1; k > 0; k--) {
    const [a, b] = [rs[k]!, rs[k - 1]!];
    if (a.x <= x0 && b.x >= x0 && a.x !== b.x)
      return a.s + ((x0 - a.x) / (b.x - a.x)) * (b.s - a.s);
  }
  return null;
}

/** The largest change of `pick` over `lag` samples (0.02 cm at the 0.01 cm grid) among reads with the foot's x within `r` of `x0` (all of them if `x0` is null; corner zones skipped). */
export function maxStep(
  rs: readonly FootRead[],
  pick: (r: FootRead) => number,
  x0: number | null,
  r = 0.5,
  lag = 2,
): { step: number; x: number } {
  let [step, x] = [0, NaN];
  for (let k = 0; k + lag < rs.length; k++) {
    const [a, b] = [rs[k]!, rs[k + lag]!];
    if (x0 !== null && (Math.abs(a.x - x0) > r || Math.abs(b.x - x0) > r)) continue;
    if (Math.min(a.corner, b.corner) < CLEAN_BUDGET.cornerZone) continue;
    const c = Math.abs(pick(b) - pick(a));
    if (c > step) [step, x] = [c, a.x];
  }
  return { step, x };
}

/** The fill's height less the panel's along the side edge's iso-w lines `ws`, the largest in magnitude over u in [u0, u1]. */
export function stripMisses(
  run: BoardRun,
  F: Heights,
  u0: number,
  u1: number,
  ws: readonly number[],
): number[] {
  const H = run.heightOf(F.which);
  const out = ws.map(() => 0);
  for (let q = 0; q <= 100; q++) {
    const u = u0 + ((u1 - u0) * q) / 100;
    ws.forEach((w, k) => {
      const p = surfacePoint(F.surface, u, w);
      const m = p.z - H(p.x, p.y);
      if (Math.abs(m) > Math.abs(out[k]!)) out[k] = m;
    });
  }
  return out;
}

/** A law fitted on a K to the fill's slope at today's entries: its error against `lawFit` at every entry, and where it misses. */
export interface LawFit {
  readonly max: number;
  readonly over: number;
  readonly entries: number;
  readonly places: string[];
  /** The error at every entry (empty if the fit was refused). */
  readonly err: readonly number[];
  readonly error?: string;
}

export function fitSlope(
  run: BoardRun,
  reads: readonly FootRead[],
  K: ClampedBasis,
  crossings: readonly number[],
): LawFit {
  const T = run.rr.pb.today;
  const vals = Float64Array.from(reads, (r) => r.fill);
  const m = T.s.length;
  try {
    const law = fitLaw(vals, T, fitEntries(T).fit, K, CLEAN_BUDGET.lawFit);
    const worst = lawError(
      law,
      vals,
      T,
      Array.from({ length: m }, (_, e) => e),
    );
    const err = Array.from({ length: m }, (_, e) =>
      Math.abs((curvePoint(law, T.s[e]!) as number) - vals[e]!),
    );
    const places: { peak: number; text: string }[] = [];
    for (let e = 0; e < m; ) {
      if (!(err[e]! > CLEAN_BUDGET.lawFit)) {
        e++;
        continue;
      }
      let [peak, at, last] = [0, e, e];
      for (; e < m && err[e]! > CLEAN_BUDGET.lawFit; e++) {
        last = e;
        if (err[e]! > peak) [peak, at] = [err[e]!, e];
      }
      const a = reads[at]!;
      const near = crossings.some((c) => Math.abs(a.x - c) <= 0.5) ? ', at a crossing' : '';
      const cm = Math.min(T.s[at]!, 1 - T.s[at]!) * run.half;
      places.push({
        peak,
        text: `foot x ${f(a.x, 2)} (outline x ${f(T.ox[at]!, 2)}, ${f(cm, 2)} cm from the nearest tip) error ${e2(peak)}, ${last - at + 1}+ entries over${near}`,
      });
    }
    places.sort((p, q) => q.peak - p.peak);
    return {
      max: worst.max,
      over: err.filter((v) => v > CLEAN_BUDGET.lawFit).length,
      entries: m,
      places: places.slice(0, 8).map((p) => p.text),
      err,
    };
  } catch (e) {
    return {
      max: NaN,
      over: NaN,
      entries: m,
      places: [],
      err: [],
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/** The fill's own resolution on [0, 1]: K's interior knots, the fill's u knots and its two corners. */
export function ownKnots(K: ClampedBasis, F: Heights, s: ArrayLike<number>): ClampedBasis {
  const inner = (b: { readonly knots: ArrayLike<number> }): number[] =>
    [...new Set(Array.from(b.knots))].filter((k) => k > 0 && k < 1);
  return cubicKnots(unionKnots([inner(K), inner(F.surface.u), [F.sN, F.sT]], s, 0));
}

/** What the rail's numbers would do if the ring took the fill's slope (the foot heights stay): at one s. */
export interface TauRead {
  readonly x: number;
  readonly dD: number;
  readonly dB: number;
  /** d(tauD - tauB) = band dD - tuck dB, and d(za) = (1 - apex) tuck dB + apex band dD (cm). */
  readonly dtau: number;
  readonly dza: number;
  readonly corner: number;
}

export function tauReads(
  run: BoardRun,
  deck: readonly FootRead[],
  bottom: readonly FootRead[],
): TauRead[] {
  const { O, laws } = run.rr.pb;
  return deck.map((d, k) => {
    const b = bottom[k]!;
    const [band, tuck, apex] = [laws.band, laws.tuck, laws.apex].map(
      (c) => curvePoint(c, d.s) as number,
    ) as [number, number, number];
    const [dD, dB] = [d.fill - d.law, b.fill - b.law];
    return {
      x: curvePoint(O, d.s).x,
      dD,
      dB,
      dtau: band * dD - tuck * dB,
      dza: (1 - apex) * tuck * dB + apex * band * dD,
      corner: Math.min(d.corner, b.corner),
    };
  });
}

/** A fill's normal curvature along u at its end edges, outside cornerZone: the largest over w (cm^-1), nose and tail. */
export function endCurvature(F: Heights): [number, number] {
  const peak = (u: number): number => {
    let m = 0;
    for (let q = 1; q <= 400; q++) {
      const w = (0.5 * q) / 400;
      const d = surfaceDerivatives(
        F.surface,
        u,
        w,
        2,
        w >= 0.5 - 1e-12 ? { v: 'left' } : undefined,
      );
      if (nearCorner(F, d.S.x, d.S.y) < CLEAN_BUDGET.cornerZone) continue;
      const n = [
        d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
        d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
        d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
      ];
      const l = Math.hypot(n[0]!, n[1]!, n[2]!);
      const k =
        Math.abs(d.Suu.x * n[0]! + d.Suu.y * n[1]! + d.Suu.z * n[2]!) /
        l /
        (d.Su.x ** 2 + d.Su.y ** 2 + d.Su.z ** 2);
      m = Math.max(m, k);
    }
    return m;
  };
  return [peak(F.sN), peak(F.sT)];
}

/** The reading along a plan line x = const across the deck and bottom fills (clean-rows.ts's thickness rows' line): the largest signed misses inside both fills. */
export function xLine(
  run: BoardRun,
  at: {
    readonly deck: ReturnType<typeof heightOver>;
    readonly bottom: ReturnType<typeof heightOver>;
  },
  x: number,
): { n: number; deck: number; bottom: number; thickness: number } {
  const wd = widthAt(run.rr.half.dense, x);
  const out = { n: 0, deck: 0, bottom: 0, thickness: 0 };
  const big = (a: number, b: number): number => (Math.abs(b) > Math.abs(a) ? b : a);
  for (let k = 0; k <= 60; k++) {
    const y = ((wd - 0.1) * k) / 60;
    const [td, tb] = [at.deck(x, y), at.bottom(x, y)];
    if (td === null || tb === null) continue;
    const [dd, db] = [td - run.sec.height('deck', x, y), tb - run.sec.height('bottom', x, y)];
    out.n++;
    out.deck = big(out.deck, dd);
    out.bottom = big(out.bottom, db);
    out.thickness = big(out.thickness, dd - db);
  }
  return out;
}
