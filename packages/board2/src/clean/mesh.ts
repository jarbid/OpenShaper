// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The clean surface as triangles, for the 3D view: points, exact normals and curvature read off the
 * surfaces themselves, never averaged from the triangles.
 *
 * **No cracks.** The rail ring is sampled once along each half of the outline, and a panel's edge is the
 * ring's own row of points: a panel's edge parameter is the ring's s ({@link footOf}), so the two agree to
 * rounding, and the ring's point is the one both use. Along the sides a panel's columns are the ring's
 * samples there. Along its nose and tail edges it has the ring's points as chains of their own
 * ({@link Panel.nose}, {@link Panel.tail}), each joined to the column next to it by one strip of triangles:
 * the deck and the bottom end at corners of their own, so no one set of rows would suit both.
 *
 * **Parts.** Each vertex says which part of the board it is on, in the ids the Patches view uses. Where two
 * parts meet each has its own vertices (their positions are the same numbers); `same` names the one vertex
 * that stands for them.
 */
import { createScratch, surfaceEvalGridInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { DISPLAY, GUARD } from './budget';
import type { BoardSurface, CleanFaceKind, PanelOnRing } from './finish';

/** The parts' ids: the 3D view's Patches table reads them. A tuck's is its rail blend's plus `tuck`. */
export const CLEAN_FACE = { deck: 0, bottom: 1, rail: 2, tail: 3, corner: 4, tuck: 3 } as const;

/** The ring's parts along the outline. The nose fillet is a corner to the Patches view. */
const RING_PART: Record<Exclude<CleanFaceKind, 'deck' | 'bottom'>, number> = {
  rail: CLEAN_FACE.rail,
  tailEdge: CLEAN_FACE.tail,
  corner: CLEAN_FACE.corner,
  nose: CLEAN_FACE.corner,
};

export interface CleanMesh {
  readonly positions: Float32Array;
  /** Unit outward normals. */
  readonly normals: Float32Array;
  /** Outward counter-clockwise triangles. */
  readonly indices: Uint32Array;
  readonly face: Uint8Array;
  /** Segments along the parts' edges, the deck's and the tuck's band edges first (`bandEdges` of them). */
  readonly seams: { readonly positions: Float32Array; readonly bandEdges: number };
  readonly vertexCount: number;
  /** Principal curvatures (1/cm, convex positive, k1 >= k2), when asked for. */
  readonly k1?: Float32Array;
  readonly k2?: Float32Array;
}

/** A sampled surface: a grid of `us` by `vs`, and per vertex its parameters, position, normal and curvatures. */
export interface Net {
  readonly surface: NurbsSurface;
  readonly us: Float64Array;
  readonly vs: Float64Array;
  /** (u, v) per vertex. */
  readonly par: Float64Array;
  readonly pos: Float64Array;
  readonly nrm: Float64Array;
  readonly k1: Float64Array;
  readonly k2: Float64Array;
}

/**
 * A panel: its grid stops one column short of the nose and tail edges, whose points follow the grid's in the
 * arrays.
 */
export interface Panel extends Net {
  /** The nose edge's vertices, w from 0 to 1. */
  readonly nose: readonly number[];
  /** The tail edge's, the same way. */
  readonly tail: readonly number[];
}

/** The plus half: the ring over s in [0, 1] and v in [1, 3], and each panel over its whole width. */
export interface HalfNet {
  readonly ring: Net;
  readonly deck: Panel;
  readonly bottom: Panel;
  /** Index in the ring's `vs` of the apex. */
  readonly apexRow: number;
  /** Per panel, the vertex at the ring's column `i`, on the plus side. */
  readonly edge: Readonly<Record<'deck' | 'bottom', readonly number[]>>;
}

/** Samples `surface` on the grid; `outward` says which way `Su x Sv` points. */
function netOf(surface: NurbsSurface, us: Float64Array, vs: Float64Array, outward: boolean): Net {
  const n = us.length * vs.length;
  const d = new Float64Array(18 * n);
  surfaceEvalGridInto(surface, us, vs, 2, d, createScratch({ maxDegree: 3, maxDerivs: 2 }));
  const par = new Float64Array(2 * n);
  const pos = new Float64Array(3 * n);
  const nrm = new Float64Array(3 * n);
  const k1 = new Float64Array(n);
  const k2 = new Float64Array(n);
  const sign = outward ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const o = 18 * k;
    par[2 * k] = us[Math.floor(k / vs.length)]!;
    par[2 * k + 1] = vs[k % vs.length]!;
    pos.set(d.subarray(o, o + 3), 3 * k);
    const [ux, uy, uz, vx, vy, vz] = d.subarray(o + 3, o + 9) as unknown as number[];
    let nx = uy! * vz! - uz! * vy!;
    let ny = uz! * vx! - ux! * vz!;
    let nz = ux! * vy! - uy! * vx!;
    const l = sign * Math.hypot(nx, ny, nz);
    nx /= l;
    ny /= l;
    nz /= l;
    nrm[3 * k] = nx;
    nrm[3 * k + 1] = ny;
    nrm[3 * k + 2] = nz;
    const E = ux! * ux! + uy! * uy! + uz! * uz!;
    const F = ux! * vx! + uy! * vy! + uz! * vz!;
    const G = vx! * vx! + vy! * vy! + vz! * vz!;
    // the second form against the inward normal, so that a convex board reads positive
    const L = -(d[o + 9]! * nx + d[o + 10]! * ny + d[o + 11]! * nz);
    const M = -(d[o + 12]! * nx + d[o + 13]! * ny + d[o + 14]! * nz);
    const N = -(d[o + 15]! * nx + d[o + 16]! * ny + d[o + 17]! * nz);
    const W = E * G - F * F;
    const H = (E * N - 2 * F * M + G * L) / (2 * W);
    const K = (L * N - M * M) / W;
    const r = Math.sqrt(Math.max(0, H * H - K));
    k1[k] = H + r;
    k2[k] = H - r;
  }
  return { surface, us, vs, par, pos, nrm, k1, k2 };
}

/** `a` with `b`'s vertices after its own; the grid stays `a`'s. */
function append(a: Net, b: Net): Net {
  const join = (p: Float64Array, q: Float64Array): Float64Array => {
    const out = new Float64Array(p.length + q.length);
    out.set(p);
    out.set(q, p.length);
    return out;
  };
  return {
    ...a,
    par: join(a.par, b.par),
    pos: join(a.pos, b.pos),
    nrm: join(a.nrm, b.nrm),
    k1: join(a.k1, b.k1),
    k2: join(a.k2, b.k2),
  };
}

/** The ring's lines along the board that its columns are spaced for: the outline and the two panels' edges. */
const LONG_LINES = [1, 2, 3] as const;

/** How many columns the ring has asked for from the nose to a place on it, read both ways. */
interface Spacing {
  readonly needAt: (s: number) => number;
  readonly sAt: (need: number) => number;
}

/** The angle between two directions, radians. */
const between = (a: readonly number[], b: readonly number[]): number =>
  Math.atan2(
    Math.hypot(
      a[1]! * b[2]! - a[2]! * b[1]!,
      a[2]! * b[0]! - a[0]! * b[2]!,
      a[0]! * b[1]! - a[1]! * b[0]!,
    ),
    a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!,
  );

/**
 * The ring's column spacing: between two columns no line of {@link LONG_LINES} is longer than `DISPLAY.step`
 * or turns more in plan than `DISPLAY.turn`. The outline alone would not do: beside a pointed nose it runs
 * straight while the panels' own edges are still turning. Nor does the rail itself turn more along a hard edge,
 * which may come in or fade within a cm.
 */
function spacingOf(c: BoardSurface): Spacing {
  const s = c.outline;
  const n = s.length;
  const d = new Float64Array(9 * n * LONG_LINES.length);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  surfaceEvalGridInto(
    c.parts.ring.band,
    Float64Array.from(s),
    Float64Array.from(LONG_LINES),
    1,
    d,
    sc,
  );
  const square = (o: number): number[] => {
    const [ux, uy, uz, vx, vy, vz] = d.subarray(o + 3, o + 9) as unknown as number[];
    return [uy! * vz! - uz! * vy!, uz! * vx! - ux! * vz!, ux! * vy! - uy! * vx!];
  };
  const edges = c.parts.ring.smooth !== undefined;
  const need = new Float64Array(n);
  for (let j = 1; j < n; j++) {
    let most = 0;
    for (let k = 0; k < LONG_LINES.length; k++) {
      const b = 9 * (j * LONG_LINES.length + k);
      const a = b - 9 * LONG_LINES.length;
      const len = Math.hypot(d[b]! - d[a]!, d[b + 1]! - d[a + 1]!);
      const [ax, ay, bx, by] = [d[a + 3]!, d[a + 4]!, d[b + 3]!, d[b + 4]!];
      const turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
      most = Math.max(most, len / DISPLAY.step, turn / DISPLAY.turn);
      if (edges) most = Math.max(most, between(square(a), square(b)) / DISPLAY.turn);
    }
    need[j] = need[j - 1]! + most;
  }
  const read = (from: ArrayLike<number>, to: ArrayLike<number>, q: number): number => {
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (from[m]! < q) lo = m;
      else hi = m;
    }
    return to[lo]! + ((q - from[lo]!) / (from[hi]! - from[lo]!)) * (to[hi]! - to[lo]!);
  };
  return { needAt: (q) => read(s, need, q), sAt: (q) => read(need, s, q) };
}

/** The ring's columns from nose to tail (s), every joint of the parts and every one of `more` among them. */
function columnsOf(c: BoardSurface, more: readonly number[]): number[] {
  const { needAt, sAt } = spacingOf(c);
  const inside = [...c.stretches.map((q) => q.s0), ...more].filter((q) => q > 0 && q < 1);
  const cuts = [...new Set([0, ...inside, 1])].sort((p, q) => p - q);
  const out = [0];
  for (let k = 1; k < cuts.length; k++) {
    const [a, b] = [needAt(cuts[k - 1]!), needAt(cuts[k]!)];
    const steps = Math.max(1, Math.ceil(b - a));
    for (let q = 1; q < steps; q++) out.push(sAt(a + ((b - a) * q) / steps));
    out.push(cuts[k]!);
  }
  return out;
}

const nets = new WeakMap<BoardSurface, HalfNet>();

/** `c` sampled (module comment), once. */
export function halfNet(c: BoardSurface): HalfNet {
  const hit = nets.get(c);
  if (hit) return hit;
  const { ring, deck, bottom } = c.parts;
  // the ring's columns, every panel corner among them
  const s = columnsOf(c, [deck.sN, bottom.sN, deck.sT, bottom.sT]);
  // a panel's end edges: the ring's columns on them as w, 0 at the corner and 1/2 on the stringer
  const noseOf = (F: PanelOnRing): number[] =>
    s
      .filter((q) => q <= F.sN)
      .map((q) => (1 - q / F.sN) / 2)
      .reverse();
  const tailOf = (F: PanelOnRing): number[] =>
    s.filter((q) => q >= F.sT).map((q) => (q - F.sT) / (2 * (1 - F.sT)));
  // the panels' rows across, half a panel: w = 0 at the rail, 1/2 on the stringer
  const rows = [...noseOf(deck), ...tailOf(deck)];
  const step = 0.5 / DISPLAY.acrossHalf;
  for (let k = 1; k < DISPLAY.acrossHalf; k++) {
    const w = k * step;
    if (rows.every((r) => Math.abs(r - w) > DISPLAY.crowd * step)) rows.push(w);
  }
  const half = [...new Set(rows)].sort((a, b) => a - b);
  const both = (w: readonly number[]): Float64Array =>
    Float64Array.from([
      ...w,
      ...w
        .slice(0, -1)
        .reverse()
        .map((q) => 1 - q),
    ]);
  const ws = both(half);
  const nw = ws.length;
  const vs = Float64Array.from([
    ...Array.from({ length: DISPLAY.bandRows }, (_, k) => 1 + k / DISPLAY.bandRows),
    ...Array.from({ length: DISPLAY.tuckRows + 1 }, (_, k) => 2 + k / DISPLAY.tuckRows),
  ]);
  const outward = new Map(c.faces.map((f) => [f.surface, f.outward]));
  const ringOut = c.faces.find((f) => f.kind === 'rail')!.outward;
  const ringNet = netOf(ring.band, Float64Array.from(s), vs, ringOut);
  const nv = vs.length;
  const panel = (F: PanelOnRing, col: number): { net: Panel; edge: number[] } => {
    const us = Float64Array.from(s.filter((q) => q > F.sN && q < F.sT));
    const noseW = both(noseOf(F));
    const tailW = both(tailOf(F));
    const out = outward.get(F.surface)!;
    const net = [
      netOf(F.surface, Float64Array.of(F.sN), noseW, out),
      netOf(F.surface, Float64Array.of(F.sT), tailW, out),
    ].reduce(append, netOf(F.surface, us, ws, out));
    const nose = Array.from(noseW, (_, k) => us.length * nw + k);
    const tail = Array.from(tailW, (_, k) => us.length * nw + nose.length + k);
    // the panel's vertex at each of the ring's columns, and its mirror across the stringer
    const first = (nose.length - 1) / 2;
    const last = first + us.length + 1;
    const pairs = s.map((_, i): [number, number] => {
      if (i <= first) return [nose[first - i]!, nose[first + i]!];
      if (i >= last) return [tail[i - last]!, tail[tail.length - 1 - (i - last)]!];
      const k = (i - first - 1) * nw;
      return [k, k + nw - 1];
    });
    // the panel's edges are the ring's own points; at its corners, where it has no normal of its own, the ring's
    // without hard edges
    const corners = [first, last];
    const atCorners = netOf(
      ring.smooth ?? ring.band,
      Float64Array.of(F.sN, F.sT),
      Float64Array.of(F.vFoot),
      ringOut,
    );
    pairs.forEach((pair, i) => {
      const from = i * nv + col;
      const corner = corners.indexOf(i);
      pair.forEach((to, side) => {
        const m = side === 0 ? 1 : -1;
        for (let q = 0; q < 3; q++)
          net.pos[3 * to + q] = ringNet.pos[3 * from + q]! * (q === 1 ? m : 1);
        if (corner < 0) return;
        for (let q = 0; q < 3; q++)
          net.nrm[3 * to + q] = atCorners.nrm[3 * corner + q]! * (q === 1 ? m : 1);
        net.k1[to] = atCorners.k1[corner]!;
        net.k2[to] = atCorners.k2[corner]!;
      });
    });
    return { net: { ...net, nose, tail }, edge: pairs.map((q) => q[0]) };
  };
  const d = panel(deck, 0);
  const b = panel(bottom, nv - 1);
  const out: HalfNet = {
    ring: ringNet,
    deck: d.net,
    bottom: b.net,
    apexRow: DISPLAY.bandRows,
    edge: { deck: d.edge, bottom: b.edge },
  };
  nets.set(c, out);
  return out;
}

/** The two triangles of a grid cell, cut along its shorter diagonal, wound to agree with `flip`. */
function cell(
  pos: Float64Array,
  a: number,
  b: number,
  c: number,
  d: number,
  flip: boolean,
  emit: (i: number, j: number, k: number) => void,
): void {
  const len = (i: number, j: number): number =>
    Math.hypot(
      pos[3 * i]! - pos[3 * j]!,
      pos[3 * i + 1]! - pos[3 * j + 1]!,
      pos[3 * i + 2]! - pos[3 * j + 2]!,
    );
  const put = (i: number, j: number, k: number): void => (flip ? emit(i, k, j) : emit(i, j, k));
  // a (i, j), b (i + 1, j), c (i + 1, j + 1), d (i, j + 1): `Su x Sv` sees a, b, c counter-clockwise
  if (len(a, c) <= len(b, d)) {
    put(a, b, c);
    put(a, c, d);
  } else {
    put(a, b, d);
    put(b, c, d);
  }
}

/** Every cell of a sampled surface, over the given columns and rows, as triangles of its own vertices. */
export function trianglesOf(
  net: Net,
  outward: boolean,
  emit: (i: number, j: number, k: number) => void,
  rows: readonly [number, number] = [0, net.vs.length - 1],
  cols: readonly [number, number] = [0, net.us.length - 1],
): void {
  const nv = net.vs.length;
  for (let i = cols[0]; i < cols[1]; i++)
    for (let j = rows[0]; j < rows[1]; j++) {
      const a = i * nv + j;
      cell(net.pos, a, a + nv, a + nv + 1, a + 1, !outward, emit);
    }
}

/**
 * A panel's triangles: its grid's, and the strips between its first column and its nose edge and between its
 * last and its tail edge. Both sides of a strip run from w = 0; the one whose next point comes first steps.
 * `half` stops at the stringer.
 */
export function panelTriangles(
  p: Panel,
  outward: boolean,
  emit: (i: number, j: number, k: number) => void,
  half = false,
): void {
  const nw = p.vs.length;
  const upTo = (n: number): number => (half ? (n - 1) / 2 : n - 1);
  trianglesOf(p, outward, emit, [0, upTo(nw)]);
  const w = (k: number): number => p.par[2 * k + 1]!;
  // `out`: whether the edge lies on the far side of the column in u, for an outward panel
  const strip = (col: number, edge: readonly number[], out: boolean): void => {
    const put = (i: number, j: number, k: number): void => (out ? emit(i, j, k) : emit(i, k, j));
    const nj = upTo(nw);
    const nk = upTo(edge.length);
    for (let j = 0, k = 0; j < nj || k < nk; ) {
      const a = col + j;
      const b = edge[k]!;
      const ahead = k === nk ? -1 : j === nj ? 1 : w(a + 1) - w(edge[k + 1]!);
      if (j < nj && k < nk && Math.abs(ahead) < GUARD.sameRow) {
        cell(p.pos, a, b, edge[k + 1]!, a + 1, !out, emit);
        j++;
        k++;
      } else if (ahead < 0) {
        put(a, b, a + 1);
        j++;
      } else {
        put(a, b, edge[k + 1]!);
        k++;
      }
    }
  };
  strip(0, p.nose, !outward);
  strip((p.us.length - 1) * nw, p.tail, outward);
}

/** The board's mesh: both halves of the ring, the deck and the bottom (module comment). */
export function meshClean(c: BoardSurface, o: { readonly curvature?: boolean } = {}): CleanMesh {
  const net = halfNet(c);
  const positions: number[] = [];
  const normals: number[] = [];
  const k1: number[] = [];
  const k2: number[] = [];
  const face: number[] = [];
  const indices: number[] = [];
  const put = (n: Net, k: number, part: number, mirror: 1 | -1): number => {
    positions.push(n.pos[3 * k]!, mirror * n.pos[3 * k + 1]!, n.pos[3 * k + 2]!);
    normals.push(n.nrm[3 * k]!, mirror * n.nrm[3 * k + 1]!, n.nrm[3 * k + 2]!);
    k1.push(n.k1[k]!);
    k2.push(n.k2[k]!);
    return face.push(part) - 1;
  };
  const outwardOf = (kind: CleanFaceKind): boolean => c.faces.find((f) => f.kind === kind)!.outward;

  const { ring } = net;
  const nv = ring.vs.length;
  const last = nv - 1;
  const ringOut = outwardOf('rail');
  const lines: { band: number[]; tuck: number[]; apex: number[]; cross: number[] } = {
    band: [],
    tuck: [],
    apex: [],
    cross: [],
  };
  const segment = (to: number[], a: number, b: number, mirror: 1 | -1): void => {
    for (const k of [a, b])
      to.push(ring.pos[3 * k]!, mirror * ring.pos[3 * k + 1]!, ring.pos[3 * k + 2]!);
  };
  const colOf = (s: number): number => {
    let best = 0;
    ring.us.forEach((u, i) => {
      if (Math.abs(u - s) < Math.abs(ring.us[best]! - s)) best = i;
    });
    return best;
  };
  for (const mirror of [1, -1] as const) {
    for (const st of c.stretches) {
      const part =
        RING_PART[st.kind === 'wall' ? 'tailEdge' : st.kind === 'crotch' ? 'corner' : st.kind];
      const cols = [colOf(st.s0), colOf(st.s1)] as const;
      for (const [rows, id] of [
        [[0, net.apexRow], part],
        [[net.apexRow, last], part + CLEAN_FACE.tuck],
      ] as const) {
        const at = new Map<number, number>();
        const vertex = (k: number): number => {
          let v = at.get(k);
          if (v === undefined) at.set(k, (v = put(ring, k, id, mirror)));
          return v;
        };
        trianglesOf(
          ring,
          ringOut === (mirror === 1),
          (i, j, k) => indices.push(vertex(i), vertex(j), vertex(k)),
          rows,
          cols,
        );
      }
      if (st.s0 > 0)
        for (let j = 0; j < last; j++)
          segment(lines.cross, cols[0] * nv + j, cols[0] * nv + j + 1, mirror);
    }
    for (let i = 0; i + 1 < ring.us.length; i++) {
      segment(lines.band, i * nv, (i + 1) * nv, mirror);
      segment(lines.tuck, i * nv + last, (i + 1) * nv + last, mirror);
      segment(lines.apex, i * nv + net.apexRow, (i + 1) * nv + net.apexRow, mirror);
    }
  }
  for (const which of ['deck', 'bottom'] as const) {
    const n = net[which];
    const base = face.length;
    for (let k = 0; k < n.k1.length; k++) put(n, k, CLEAN_FACE[which], 1);
    panelTriangles(n, outwardOf(which), (i, j, k) => indices.push(base + i, base + j, base + k));
  }
  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    indices: Uint32Array.from(indices),
    face: Uint8Array.from(face),
    seams: {
      positions: Float32Array.from([...lines.band, ...lines.tuck, ...lines.apex, ...lines.cross]),
      bandEdges: (lines.band.length + lines.tuck.length) / 6,
    },
    vertexCount: face.length,
    ...(o.curvature ? { k1: Float32Array.from(k1), k2: Float32Array.from(k2) } : {}),
  };
}
