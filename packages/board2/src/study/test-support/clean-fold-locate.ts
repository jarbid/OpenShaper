// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only, additive, off by default (clean-fillfirst2.measure.test.ts reads it only with FF2_FOLDS=1): where the fold scan
 * of `foldsOf` finds its flips, and whether the plan map P(u, w) = (x, y) of the fill is a fold or the scan is reading a
 * singular point. The scan is the same as `foldScan`'s (same u grid, 121 w per iso, normals Su x Sv, a flip is two
 * neighbouring samples whose unit normals have a negative dot) restricted to the corner zone; the findings are printed
 * per sample instead of counted. Sine of the plan map = det J / (|Su_xy| |Sv_xy|), signed by the fill's plan sign.
 */
import { createScratch, gaussLegendre, surfaceEvalGridInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import { distinct, latticeOf } from './clean-fillfirst2-net';
import { e2, f, uGrid } from './clean-gates';
import { widthAt } from './clean-run';

export interface LocateInput {
  readonly net: NurbsSurface;
  readonly sN: number;
  readonly sT: number;
  /** Outline length of the half (cm per unit u). */
  readonly half: number;
  readonly planSign: -1 | 1;
  /** The dense half outline: containment of the plan points inside the board. */
  readonly outline: { readonly x: ArrayLike<number>; readonly y: ArrayLike<number> };
  /** Gauss points per direction and span pair of the fit (its default 4). */
  readonly q?: number;
}

const NV = 121;

interface Cell {
  readonly x: number;
  readonly y: number;
  readonly nz: number;
  readonly sine: number;
}

function evalZone(S: NurbsSurface, us: Float64Array, vs: Float64Array, sign: number): Cell[][] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const out = new Float64Array(us.length * vs.length * 9);
  surfaceEvalGridInto(S, us, vs, 1, out, sc);
  const rows: Cell[][] = [];
  for (let i = 0; i < us.length; i++) {
    const r: Cell[] = [];
    for (let j = 0; j < vs.length; j++) {
      const o = (i * vs.length + j) * 9;
      const [ux, uy, vx, vy] = [out[o + 3]!, out[o + 4]!, out[o + 6]!, out[o + 7]!];
      const det = ux * vy - uy * vx;
      r.push({
        x: out[o]!,
        y: out[o + 1]!,
        nz: det,
        sine: (sign * det) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1),
      });
    }
    rows.push(r);
  }
  return rows;
}

const range = (v: number[]): string =>
  v.length === 0 ? 'none' : `${e2(Math.min(...v))} .. ${e2(Math.max(...v))}`;

/** Angle (deg) between the unit normals of S at two parameter points. */
function normalAngle(S: NurbsSurface, u: number, w0: number, w1: number): number {
  const sc2 = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const o = new Float64Array(18);
  surfaceEvalGridInto(S, Float64Array.of(u), Float64Array.of(w0, w1), 1, o, sc2);
  const n = (k: number): number[] => {
    const [ux, uy, uz, vx, vy, vz] = [
      o[k + 3]!,
      o[k + 4]!,
      o[k + 5]!,
      o[k + 6]!,
      o[k + 7]!,
      o[k + 8]!,
    ];
    const v = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(v[0]!, v[1]!, v[2]!);
    return v.map((c) => c / l);
  };
  const [a, b] = [n(0), n(9)];
  const d = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  return (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
}

/**
 * Continuity check of the corner turn: at each d (cm of outline from the nose corner), the largest angle between normals
 * at neighbouring w, over the w stretch [0, 3/120] and [1 - 3/120, 1], at step h and h/10 (a continuous turn shrinks with h;
 * a jump does not), and the total turn over the stretch.
 */
export function turnProfile(
  net: NurbsSurface,
  sN: number,
  half: number,
  say: (line: string) => void,
  ds: readonly number[] = [1e-5, 1e-4, 1e-3],
): void {
  for (const d of ds) {
    const u = sN + d / half;
    for (const [name, w0] of [
      ['w 0 side', 0],
      ['w 1 side', 1 - 3 / 120],
    ] as const) {
      const read = (h: number): { max: number; total: number } => {
        const n = Math.round(3 / 120 / h);
        let max = 0;
        for (let k = 0; k < n; k++)
          max = Math.max(max, normalAngle(net, u, w0 + k * h, w0 + (k + 1) * h));
        return { max, total: normalAngle(net, u, w0, w0 + n * h) };
      };
      const [a, b] = [read(1e-3), read(1e-4)];
      say(
        `turn d ${e2(d)} cm ${name}: step 1e-3 max ${f(a.max, 3)} deg, step 1e-4 max ${f(b.max, 3)} deg; total over 3/120 ${f(b.total, 2)} deg`,
      );
    }
  }
}

export function locateFolds(I: LocateInput, say: (line: string) => void): void {
  turnProfile(I.net, I.sN, I.half, say);
  const { net, sN, sT, half } = I;
  const sign = I.planSign;
  const cz = CLEAN_BUDGET.cornerZone;
  const us = uGrid(sN, sT).filter((u) => Math.min(u - sN, sT - u) * half < cz);
  const vs = Float64Array.from({ length: NV }, (_, j) => j / (NV - 1));
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const out = new Float64Array(us.length * NV * 9);
  surfaceEvalGridInto(net, us, vs, 1, out, sc);
  const nrm = (i: number, j: number): [number, number, number] | null => {
    const o = (i * NV + j) * 9;
    const [ux, uy, uz, vx, vy, vz] = [
      out[o + 3]!,
      out[o + 4]!,
      out[o + 5]!,
      out[o + 6]!,
      out[o + 7]!,
      out[o + 8]!,
    ];
    const n: [number, number, number] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(...n);
    return l > 1e-14 ? [n[0] / l, n[1] / l, n[2] / l] : null;
  };
  const cells = evalZone(net, us, vs, sign);
  const dot = (a: [number, number, number], b: [number, number, number]): number =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // Gauss hull of the fit's data: the smallest and largest node of the first/last span pair in u and w
  const q = I.q ?? 4;
  const g = gaussLegendre(q);
  const fr = Array.from(g.nodes, (t) => (t + 1) / 2);
  const [ku, kw] = [distinct(net.u), distinct(net.v)];
  const uLo = ku[0]! + (ku[1]! - ku[0]!) * fr[0]!;
  const uHi = ku[ku.length - 1]! - (ku[ku.length - 1]! - ku[ku.length - 2]!) * fr[0]!;
  const wLo = kw[0]! + (kw[1]! - kw[0]!) * fr[0]!;
  const wHi = kw[kw.length - 1]! - (kw[kw.length - 1]! - kw[kw.length - 2]!) * fr[0]!;
  say(
    `fold locate: ${us.length} corner-zone isos x ${NV} w; first u span ${f((ku[1]! - ku[0]!) * half, 4)} cm, last ${f((ku[ku.length - 1]! - ku[ku.length - 2]!) * half, 4)} cm; Gauss hull u [${f((uLo - sN) * half, 4)} cm from the nose corner, ${f((sT - uHi) * half, 4)} cm from the tail corner], w [${f(wLo, 4)}, ${f(wHi, 4)}]`,
  );
  interface Hit {
    readonly u: number;
    readonly w: number;
    readonly d: number;
    readonly corner: 'nose' | 'tail';
    readonly side: 'w<1/2' | 'w>1/2';
    readonly x: number;
    readonly y: number;
    readonly sine: number;
    readonly nz: number;
    readonly inHull: boolean;
    readonly kind: string;
    readonly dotv: number;
  }
  const hits: Hit[] = [];
  const add = (i: number, j: number, k: number, kind: string, dotv: number): void => {
    const c = cells[i]!;
    const [u, w] = [us[i]!, vs[j]!];
    const nose = u < 0.5 * (sN + sT);
    const d = (nose ? u - sN : sT - u) * half;
    const cell = c[j]!;
    void k;
    hits.push({
      u,
      w,
      d,
      corner: nose ? 'nose' : 'tail',
      side: w < 0.5 ? 'w<1/2' : 'w>1/2',
      x: cell.x,
      y: cell.y,
      sine: cell.sine,
      nz: cell.nz,
      inHull: u >= uLo && u <= uHi && w >= wLo && w <= wHi,
      kind,
      dotv,
    });
  };
  for (let i = 0; i < us.length; i++)
    for (let j = 0; j < NV; j++) {
      const a = nrm(i, j);
      if (a === null) continue;
      if (j > 0) {
        const b = nrm(i, j - 1);
        if (b !== null && dot(a, b) < 0) add(i, j, 0, 'across w', dot(a, b));
      }
      if (i > 0) {
        const b = nrm(i - 1, j);
        if (b !== null && dot(a, b) < 0) add(i, j, 0, 'along u', dot(a, b));
      }
    }
  say(`fold locate: ${hits.length} flips found by the same rule as foldScan`);
  for (const corner of ['nose', 'tail'] as const)
    for (const side of ['w<1/2', 'w>1/2'] as const) {
      const h = hits.filter((x) => x.corner === corner && x.side === side);
      if (h.length === 0) {
        say(`  ${corner} ${side}: 0`);
        continue;
      }
      say(
        `  ${corner} ${side}: ${h.length} flips (${h.filter((x) => x.kind === 'across w').length} across w, ${h.filter((x) => x.kind === 'along u').length} along u); d from the corner ${range(h.map((x) => x.d))} cm; w ${range(h.map((x) => x.w))}; plan x ${f(Math.min(...h.map((x) => x.x)), 4)} .. ${f(Math.max(...h.map((x) => x.x)), 4)}, y ${f(Math.min(...h.map((x) => x.y)), 4)} .. ${f(Math.max(...h.map((x) => x.y)), 4)}; plan sine (signed, +: right sense) ${range(h.map((x) => x.sine))}; det J ${range(h.map((x) => x.nz * sign))}; inside the Gauss hull ${h.filter((x) => x.inHull).length} of ${h.length}`,
      );
    }
  say(
    `fold locate: flips with the plan sine < 0 (a true plan fold): ${hits.filter((x) => x.sine < 0).length}; with sine < 1e-6: ${hits.filter((x) => x.sine < 1e-6).length}; inside the Gauss hull: ${hits.filter((x) => x.inHull).length}`,
  );
  say('fold locate: first 12 by d (u, w, d cm, x, y, sine, det J, dot, kind)');
  [...hits]
    .sort((a, b) => a.d - b.d)
    .slice(0, 12)
    .forEach((h) =>
      say(
        `  ${h.corner} ${h.side} u ${h.u.toPrecision(8)} w ${f(h.w, 4)} d ${e2(h.d)} x ${f(h.x, 5)} y ${f(h.y, 5)} sine ${e2(h.sine)} detJ ${e2(h.nz * sign)} dot ${f(h.dotv, 3)} ${h.kind}${h.inHull ? ' IN HULL' : ''}`,
      ),
    );
  say('fold locate: last 6 by d');
  [...hits]
    .sort((a, b) => b.d - a.d)
    .slice(0, 6)
    .forEach((h) =>
      say(
        `  ${h.corner} ${h.side} u ${h.u.toPrecision(8)} w ${f(h.w, 4)} d ${e2(h.d)} x ${f(h.x, 5)} y ${f(h.y, 5)} sine ${e2(h.sine)} detJ ${e2(h.nz * sign)} dot ${f(h.dotv, 3)} ${h.kind}${h.inHull ? ' IN HULL' : ''}`,
      ),
    );
  // the plan map on a dense grid over the whole corner zone: sign of det J, and the plan points against the outline
  const dense = uGrid(sN, sT, 6000).filter((u) => Math.min(u - sN, sT - u) * half < cz);
  const dv = Float64Array.from({ length: 401 }, (_, j) => j / 400);
  const D = evalZone(net, dense, dv, sign);
  let neg = 0;
  let minSine = Infinity;
  let minAt = '';
  let out2 = 0;
  let worstOut = 0;
  let total = 0;
  for (let i = 0; i < dense.length; i++)
    for (let j = 0; j < dv.length; j++) {
      const c = D[i]![j]!;
      total++;
      if (c.sine < 0) neg++;
      if (c.sine < minSine) {
        minSine = c.sine;
        minAt = `u ${dense[i]!.toPrecision(8)}, w ${f(dv[j]!, 3)}, d ${e2(Math.min(dense[i]! - sN, sT - dense[i]!) * half)} cm`;
      }
      const wy = widthAt(I.outline, c.x);
      const over = Math.abs(c.y) - wy;
      if (over > 1e-6 || c.x < -1e-6) {
        out2++;
        worstOut = Math.max(worstOut, over);
      }
    }
  say(
    `fold locate: dense plan scan (${dense.length} isos x ${dv.length} w = ${total} samples in the corner zone): det J of the wrong sign ${neg}; smallest sine ${e2(minSine)} at ${minAt}; plan points outside the outline (tolerance 1e-6) ${out2}, worst ${e2(worstOut)} cm`,
  );
  // the Gauss points of the fit near the corners
  const lat = latticeOf(net.u, net.v, fr);
  let gp = 0;
  let gneg = 0;
  let gmin = Infinity;
  const gs = new Float64Array(lat.us.length);
  for (let k = 0; k < lat.us.length; k++) gs[k] = lat.us[k]!;
  const gu = Array.from(new Set(gs)).filter(
    (u) => Math.min(u - sN, sT - u) * half < cz,
  ) as number[];
  const gw = Array.from(new Set(lat.ws));
  if (gu.length > 0) {
    const G = evalZone(net, Float64Array.from(gu), Float64Array.from(gw), sign);
    for (const row of G)
      for (const c of row) {
        gp++;
        if (c.sine < 0) gneg++;
        gmin = Math.min(gmin, c.sine);
      }
  }
  say(
    `fold locate: the fit's Gauss points in the corner zone (${gu.length} distinct u x ${gw.length} w = ${gp}): det J of the wrong sign ${gneg}; smallest sine ${e2(gmin)}`,
  );
}
