// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What a fill is read against, shared by clean-heights.measure.test.ts and clean-family.measure.test.ts
 * (the other half of the gates is clean-gates.ts): the authored panel's height and its gradient across
 * the stringer, the height of a surface over a plan point, today's view mesh by rays, and the fill
 * against the authored height by station (E6), in the body and by depth in from the edge.
 */
import { surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import { FILL_BLEND } from './clean-fills';
import type { Heights } from './clean-heights';
import { e2, f, DEG, uGrid, nearCorner } from './clean-gates';

export type Height = (x: number, y: number) => number;

/** The authored panel's gradient at the stringer (x, 0+): h_x central, h_y one-sided with a Richardson step. */
export const lawGradient =
  (H: Height) =>
  (x: number): readonly [number, number] => {
    const e = LAW_DY;
    const d = (h: number): number => (H(x, h) - H(x, 0)) / h;
    return [(H(x + e, 0) - H(x - e, 0)) / (2 * e), 2 * d(e / 2) - d(e)];
  };

/** Vertical rays on a triangle mesh: the top and bottom z over a plan point (as clean-ends.measure.test.ts's). */
export function rayCaster(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
): (x: number, y: number) => { top: number; bottom: number } | null {
  const cell = 0.5;
  const grid = new Map<string, number[]>();
  const nt = indices.length / 3;
  for (let k = 0; k < nt; k++) {
    const vs = [0, 1, 2].map((m) => 3 * indices[3 * k + m]!);
    const xs = vs.map((a) => positions[a]!);
    const ys = vs.map((a) => positions[a + 1]!);
    for (let a = Math.floor(Math.min(...xs) / cell); a <= Math.floor(Math.max(...xs) / cell); a++)
      for (
        let b = Math.floor(Math.min(...ys) / cell);
        b <= Math.floor(Math.max(...ys) / cell);
        b++
      ) {
        const key = `${a},${b}`;
        let l = grid.get(key);
        if (l === undefined) grid.set(key, (l = []));
        l.push(k);
      }
  }
  return (px, py) => {
    const l = grid.get(`${Math.floor(px / cell)},${Math.floor(py / cell)}`);
    if (l === undefined) return null;
    let top = -Infinity;
    let bottom = Infinity;
    for (const k of l) {
      const [a, b, c] = [0, 1, 2].map((m) => 3 * indices[3 * k + m]!) as [number, number, number];
      const x0 = positions[a]!;
      const y0 = positions[a + 1]!;
      const x1 = positions[b]! - x0;
      const y1 = positions[b + 1]! - y0;
      const x2 = positions[c]! - x0;
      const y2 = positions[c + 1]! - y0;
      const det = x1 * y2 - x2 * y1;
      if (Math.abs(det) < 1e-18) continue;
      const qx = px - x0;
      const qy = py - y0;
      const s = (qx * y2 - x2 * qy) / det;
      const t = (x1 * qy - qx * y1) / det;
      if (s < -1e-12 || t < -1e-12 || s + t > 1 + 1e-12) continue;
      const z =
        positions[a + 2]! +
        s * (positions[b + 2]! - positions[a + 2]!) +
        t * (positions[c + 2]! - positions[a + 2]!);
      top = Math.max(top, z);
      bottom = Math.min(bottom, z);
    }
    return top > bottom ? { top, bottom } : null;
  };
}

/** The plan inversion's acceptance: the plan residual (cm) of a found point. */
export const PLAN_HIT = 1e-10;

/**
 * The height of a surface over a plan point, on the parameter box [u0, u1] x [v0, v1]: Newton on
 * the plan map from the nearest of a grid of seeds; null when the point is not over the box.
 */
export function heightOver(
  S: NurbsSurface,
  box: [number, number, number, number],
  nu = 600,
  nv = 60,
): (x: number, y: number) => number | null {
  const [u0, u1, v0, v1] = box;
  const seeds: number[] = [];
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const u = u0 + ((u1 - u0) * i) / nu;
      const v = v0 + ((v1 - v0) * j) / nv;
      const p = surfacePoint(S, u, v);
      seeds.push(u, v, p.x, p.y);
    }
  return (x, y) => {
    let best = Infinity;
    let u = u0;
    let v = v0;
    for (let k = 0; k < seeds.length; k += 4) {
      const d = (seeds[k + 2]! - x) ** 2 + (seeds[k + 3]! - y) ** 2;
      if (d < best) [best, u, v] = [d, seeds[k]!, seeds[k + 1]!];
    }
    for (let it = 0; it < 60; it++) {
      const d = surfaceDerivatives(S, u, v, 1);
      const rx = d.S.x - x;
      const ry = d.S.y - y;
      if (Math.hypot(rx, ry) < PLAN_HIT) return d.S.z;
      const det = d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
      if (det === 0) return null;
      const du = (rx * d.Sv.y - ry * d.Sv.x) / det;
      const dv = (d.Su.x * ry - d.Su.y * rx) / det;
      u = Math.min(u1, Math.max(u0, u - du));
      v = Math.min(v1, Math.max(v0, v - dv));
    }
    return null;
  };
}

/** The x stations of E6 (cm from the tail, and from the nose tip). */
export const STATIONS = [0.5, 1, 2, 5, 20, 60, 100];

/** A station's half width in x (cm) and its reach in from the fill's edge (cm), as round 3's. */
export const STATION_BAND = 0.05;

export const STATION_DEPTH = 3;

/** The depth bins of the signed difference profile (cm in from the fill's edge). */
export const DEPTHS = [0, 0.05, 0.1, 0.25, 0.5, 1, 2, 3];

/**
 * Where the fill's plan x crosses each of `xs`, along every w of `vs`: the sign changes of x(u, w) - x
 * between neighbouring samples of `us`, each refined by bisection to the surface's own evaluation. One
 * list of (u, w) per x. It reads a station at its own x where no sample of the u grid falls in its band.
 */
function planCrossings(
  S: NurbsSurface,
  us: ArrayLike<number>,
  vs: readonly number[],
  xs: readonly number[],
): [number, number][][] {
  const out = xs.map((): [number, number][] => []);
  for (const w of vs) {
    let a = us[0]!;
    let xa = surfacePoint(S, a, w).x;
    for (let i = 1; i < us.length; i++) {
      const b = us[i]!;
      const xb = surfacePoint(S, b, w).x;
      xs.forEach((x0, k) => {
        if (!((xa < x0 && xb >= x0) || (xa > x0 && xb <= x0))) return;
        const side = Math.sign(xa - x0);
        let [lo, hi] = [a, b];
        for (let iter = 0; iter < 80; iter++) {
          const mid = (lo + hi) / 2;
          if (mid === lo || mid === hi) break;
          if (Math.sign(surfacePoint(S, mid, w).x - x0) === side) lo = mid;
          else hi = mid;
        }
        out[k]!.push([(lo + hi) / 2, w]);
      });
      a = b;
      xa = xb;
    }
  }
  return out;
}

/**
 * The fill against the authored height: E6 by station `xs` (default `STATIONS`; corner zones included), the body, the profile by
 * depth. A station that no sample of the u grid falls in is read at its own x (its line says `points
 * read at the station's own x`), never left at 0 samples; a station that has grid samples is read as before.
 */
export function againstAuthored(
  F: Heights,
  H: Height,
  xTip: number,
  half: number,
  xs: readonly number[] = STATIONS,
): { lines: string[]; body: number; stations: { name: string; max: number }[] } {
  const us = uGrid(F.sN, F.sT, 1200);
  const ws: number[] = Array.from({ length: 201 }, (_, j) => (0.5 * j) / 200);
  for (let q = 0; q <= 40; q++) ws.push(10 ** (-6 + (5 * q) / 40) * 0.5);
  const vs = [...new Set(ws)].sort((a, b) => a - b);
  const edge: [number, number][] = [];
  for (const u of uGrid(F.sN, F.sT, 2000)) {
    const p = surfacePoint(F.surface, u, 0);
    edge.push([p.x, p.y]);
  }
  for (const w of vs)
    for (const u of [F.sN, F.sT]) {
      const p = surfacePoint(F.surface, u, w);
      edge.push([p.x, p.y]);
    }
  const cell = 1;
  const grid = new Map<string, [number, number][]>();
  for (const pnt of edge) {
    const k = `${Math.floor(pnt[0] / cell)},${Math.floor(pnt[1] / cell)}`;
    const l = grid.get(k) ?? [];
    l.push(pnt);
    grid.set(k, l);
  }
  const depthOf = (x: number, y: number): number => {
    let d = Infinity;
    const r = Math.ceil(STATION_DEPTH / cell) + 1;
    const ix = Math.floor(x / cell);
    const iy = Math.floor(y / cell);
    for (let a = ix - r; a <= ix + r; a++)
      for (let b = iy - r; b <= iy + r; b++)
        for (const [ex, ey] of grid.get(`${a},${b}`) ?? [])
          d = Math.min(d, Math.hypot(x - ex, y - ey));
    return d;
  };
  const stations: [string, number][] = [
    ...xs.map((d): [string, number] => [`tail x ${d}`, d]),
    ...xs.map((d): [string, number] => [`nose tip - ${d}`, xTip - d]),
  ];
  const st = stations.map(() => ({ max: 0, n: 0, corner: 0 }));
  let body = 0;
  let bodyAt = '';
  const bins = DEPTHS.slice(1).map(() => ({
    lo: Infinity,
    hi: -Infinity,
    loEnd: Infinity,
    hiEnd: -Infinity,
  }));
  for (const u of us) {
    const dc = Math.min(u - F.sN, F.sT - u) * half;
    const inBody = dc >= FILL_BLEND;
    for (const w of vs) {
      const p = surfacePoint(F.surface, u, w);
      const delta = p.z - H(p.x, p.y);
      const near = nearCorner(F, p.x, p.y) < CLEAN_BUDGET.cornerZone;
      const inStation = stations.map(([, x0]) => Math.abs(p.x - x0) <= STATION_BAND);
      const depth = depthOf(p.x, p.y);
      inStation.forEach((b, k) => {
        if (!b || depth > STATION_DEPTH) return;
        const s = st[k]!;
        s.n++;
        if (near) s.corner++;
        if (Math.abs(delta) > Math.abs(s.max)) s.max = delta;
      });
      if (inBody && Math.abs(delta) > Math.abs(body)) {
        body = delta;
        bodyAt = `x ${f(p.x, 2)} y ${f(p.y, 2)}, ${f(depth, 3)} cm in`;
      }
      const k = DEPTHS.findIndex((d, q) => q > 0 && depth < d) - 1;
      if (k >= 0) {
        const bin = bins[k]!;
        if (inBody) {
          bin.lo = Math.min(bin.lo, delta);
          bin.hi = Math.max(bin.hi, delta);
        } else {
          bin.loEnd = Math.min(bin.loEnd, delta);
          bin.hiEnd = Math.max(bin.hiEnd, delta);
        }
      }
    }
  }
  // A station that no sample of the u grid falls in is unread, not met: its band is 0.1 cm wide in x and
  // the grid steps further than that along the outline, so which stations are missed is luck of the
  // board. Such a station is read at its own x instead: on every w, where the fill's plan x crosses it,
  // within the same depth in from the edge. A station that has grid samples keeps exactly its own.
  const unread = st.flatMap((s, k) => (s.n === 0 ? [k] : []));
  const direct = new Set<number>();
  if (unread.length > 0) {
    const hits = planCrossings(
      F.surface,
      us,
      vs,
      unread.map((k) => stations[k]![1]),
    );
    unread.forEach((k, j) => {
      const s = st[k]!;
      for (const [u, w] of hits[j]!) {
        const p = surfacePoint(F.surface, u, w);
        if (depthOf(p.x, p.y) > STATION_DEPTH) continue;
        const delta = p.z - H(p.x, p.y);
        s.n++;
        if (nearCorner(F, p.x, p.y) < CLEAN_BUDGET.cornerZone) s.corner++;
        if (Math.abs(delta) > Math.abs(s.max)) s.max = delta;
        direct.add(k);
      }
    });
  }
  const lines = [
    `  against the authored height (cm), by station within ${STATION_DEPTH} cm of the fill's edge, corner zones included: ${stations
      .map(
        ([name], k) =>
          `${name} ${e2(st[k]!.max)} (${st[k]!.n} ${direct.has(k) ? "points read at the station's own x" : 'samples'}, ${st[k]!.corner} in a corner zone)`,
      )
      .join('; ')}`,
    `  body (end blends 0): largest |fill - authored| ${e2(body)} cm at ${bodyAt}`,
    `  signed profile by depth in from the edge (cm: body min/max | end zones min/max): ${bins
      .map(
        (b, k) =>
          `[${DEPTHS[k]}, ${DEPTHS[k + 1]}) ${e2(b.lo)}/${e2(b.hi)} | ${e2(b.loEnd)}/${e2(b.hiEnd)}`,
      )
      .join('; ')}`,
  ];
  return { lines, body, stations: stations.map(([name], k) => ({ name, max: st[k]!.max })) };
}

/** The authored heights' finite-difference step at the stringer (cm). */
export const LAW_DY = 1e-4;

/** The angle (degrees) between two lines. */
export const lineAngle = (a: number[], b: number[]): number => {
  const d = Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!);
  const c = Math.hypot(
    a[1]! * b[2]! - a[2]! * b[1]!,
    a[2]! * b[0]! - a[0]! * b[2]!,
    a[0]! * b[1]! - a[1]! * b[0]!,
  );
  return Math.atan2(c, d) * DEG;
};

/** The authored crease across the stringer at x: the angle between the panel's normals at (x, 0+) and (x, 0-). */
export const creaseAt = (g: readonly [number, number]): number =>
  lineAngle([-g[0], -g[1], 1], [-g[0], g[1], 1]);
