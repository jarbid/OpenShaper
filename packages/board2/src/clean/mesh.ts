// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The clean surface as triangles, for the 3D view: points, exact normals and curvature read off the
 * surfaces themselves, never averaged from the triangles.
 *
 * **No cracks.** The rail ring is sampled once along each half of the outline, and a panel's edge is the
 * ring's own row of points: a panel's edge parameter is the ring's s ({@link footOf}), so the two agree to
 * rounding, and the ring's point is the one both use. The panels' rows across are therefore the ends'
 * samples of the outline as well as an even run.
 *
 * **Parts.** Each vertex says which part of the board it is on, in the ids the Patches view uses. Where two
 * parts meet each has its own vertices (their positions are the same numbers); `same` names the one vertex
 * that stands for them.
 */
import { createScratch, surfaceEvalGridInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { DISPLAY } from './budget';
import type { CleanFaceKind, CleanSurface } from './surface';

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

/** A sampled surface: its parameters and, per vertex, position, normal and curvatures. */
export interface Net {
  readonly surface: NurbsSurface;
  readonly us: Float64Array;
  readonly vs: Float64Array;
  readonly pos: Float64Array;
  readonly nrm: Float64Array;
  readonly k1: Float64Array;
  readonly k2: Float64Array;
}

/** The plus half: the ring over s in [0, 1] and v in [1, 3], and each panel over its whole width. */
export interface HalfNet {
  readonly ring: Net;
  readonly deck: Net;
  readonly bottom: Net;
  /** Index in the ring's `vs` of the apex. */
  readonly apexRow: number;
  /** Index in the panels' `us` of the ring's column `i`, or its row in w past a panel's end. */
  readonly edge: readonly (readonly [number, number])[];
}

/** Samples `surface` on the grid; `outward` says which way `Su x Sv` points. */
function netOf(surface: NurbsSurface, us: Float64Array, vs: Float64Array, outward: boolean): Net {
  const n = us.length * vs.length;
  const d = new Float64Array(18 * n);
  surfaceEvalGridInto(surface, us, vs, 2, d, createScratch({ maxDegree: 3, maxDerivs: 2 }));
  const pos = new Float64Array(3 * n);
  const nrm = new Float64Array(3 * n);
  const k1 = new Float64Array(n);
  const k2 = new Float64Array(n);
  const sign = outward ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const o = 18 * k;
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
  return { surface, us, vs, pos, nrm, k1, k2 };
}

/** The dense outline cut so that no step is longer than `DISPLAY.step` or turns more than `DISPLAY.turn`: s in [a, b], ends included. */
function alongOutline(c: CleanSurface, a: number, b: number): number[] {
  const { x, y, s } = c.parts.half.dense;
  const n = x.length;
  // how many samples the outline has asked for up to each vertex
  const need = new Float64Array(n);
  for (let j = 1; j < n; j++) {
    const len = Math.hypot(x[j]! - x[j - 1]!, y[j]! - y[j - 1]!);
    let turn = 0;
    if (j + 1 < n) {
      const ax = x[j]! - x[j - 1]!;
      const ay = y[j]! - y[j - 1]!;
      const bx = x[j + 1]! - x[j]!;
      const by = y[j + 1]! - y[j]!;
      turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
    }
    need[j] = need[j - 1]! + len / DISPLAY.step + turn / DISPLAY.turn;
  }
  const needAt = (q: number): number => {
    let j = 1;
    while (j < n - 1 && s[j]! < q) j++;
    const f = (q - s[j - 1]!) / (s[j]! - s[j - 1]!);
    return need[j - 1]! + f * (need[j]! - need[j - 1]!);
  };
  const from = needAt(a);
  const steps = Math.max(1, Math.ceil(needAt(b) - from));
  const out = [a];
  let j = 1;
  for (let k = 1; k < steps; k++) {
    const t = from + ((needAt(b) - from) * k) / steps;
    while (j < n - 1 && need[j]! < t) j++;
    const f = (t - need[j - 1]!) / (need[j]! - need[j - 1]!);
    out.push(s[j - 1]! + f * (s[j]! - s[j - 1]!));
  }
  out.push(b);
  return out;
}

/** The outline's samples over [a, b], every joint of the parts among them. */
function withJoints(c: CleanSurface, a: number, b: number): number[] {
  const cuts = [a, ...c.stretches.map((q) => q.s0).filter((q) => q > a && q < b), b];
  return cuts.flatMap((q, k) => (k === 0 ? [a] : alongOutline(c, cuts[k - 1]!, q).slice(1)));
}

const nets = new WeakMap<CleanSurface, HalfNet>();

/** `c` sampled (module comment), once. */
export function halfNet(c: CleanSurface): HalfNet {
  const hit = nets.get(c);
  if (hit) return hit;
  const { ring, deck, bottom } = c.parts;
  const { sN, sT } = deck;
  // the panels' rows across, half a panel: w = 0 at the rail, 1/2 on the stringer
  const rows = [
    ...withJoints(c, 0, sN).map((s) => (1 - s / sN) / 2),
    ...withJoints(c, sT, 1).map((s) => (s - sT) / (2 * (1 - sT))),
  ];
  const step = 0.5 / DISPLAY.acrossHalf;
  for (let k = 1; k < DISPLAY.acrossHalf; k++) {
    const w = k * step;
    if (rows.every((r) => Math.abs(r - w) > DISPLAY.crowd * step)) rows.push(w);
  }
  const half = [...new Set(rows)].sort((a, b) => a - b);
  const nh = half.length;
  const ws = Float64Array.from([
    ...half,
    ...half
      .slice(0, -1)
      .reverse()
      .map((w) => 1 - w),
  ]);
  const us = Float64Array.from(withJoints(c, sN, sT));
  const s: number[] = [];
  const edge: [number, number][] = [];
  for (let j = nh - 1; j > 0; j--) {
    s.push(sN * (1 - 2 * half[j]!));
    edge.push([0, j]);
  }
  us.forEach((u, i) => {
    s.push(u);
    edge.push([i, 0]);
  });
  for (let j = 1; j < nh; j++) {
    s.push(sT + 2 * (1 - sT) * half[j]!);
    edge.push([us.length - 1, j]);
  }
  const vs = Float64Array.from([
    ...Array.from({ length: DISPLAY.bandRows }, (_, k) => 1 + k / DISPLAY.bandRows),
    ...Array.from({ length: DISPLAY.tuckRows + 1 }, (_, k) => 2 + k / DISPLAY.tuckRows),
  ]);
  const outward = new Map(c.faces.map((f) => [f.surface, f.outward]));
  const ringOut = c.faces.find((f) => f.kind === 'rail')!.outward;
  const ringNet = netOf(ring.band, Float64Array.from(s), vs, ringOut);
  const nv = vs.length;
  const panel = (F: typeof deck, col: number): Net => {
    const net = netOf(F.surface, us, ws, outward.get(F.surface)!);
    // the panel's edges are the ring's own points; at its corners, where it has no normal of its own, the ring's
    edge.forEach(([iu, iw], i) => {
      const from = i * nv + col;
      for (const [row, mirror] of [
        [iw, 1],
        [ws.length - 1 - iw, -1],
      ] as const) {
        const to = iu * ws.length + row;
        for (let q = 0; q < 3; q++)
          net.pos[3 * to + q] = ringNet.pos[3 * from + q]! * (q === 1 ? mirror : 1);
        if ((iu === 0 || iu === us.length - 1) && iw === 0) {
          for (let q = 0; q < 3; q++)
            net.nrm[3 * to + q] = ringNet.nrm[3 * from + q]! * (q === 1 ? mirror : 1);
          net.k1[to] = ringNet.k1[from]!;
          net.k2[to] = ringNet.k2[from]!;
        }
      }
    });
    return net;
  };
  const out: HalfNet = {
    ring: ringNet,
    deck: panel(deck, 0),
    bottom: panel(bottom, nv - 1),
    apexRow: DISPLAY.bandRows,
    edge,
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

/** The board's mesh: both halves of the ring, the deck and the bottom (module comment). */
export function meshClean(c: CleanSurface, o: { readonly curvature?: boolean } = {}): CleanMesh {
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
    for (let k = 0; k < n.us.length * n.vs.length; k++) put(n, k, CLEAN_FACE[which], 1);
    trianglesOf(n, outwardOf(which), (i, j, k) => indices.push(base + i, base + j, base + k));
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
