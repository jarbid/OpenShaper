// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A section of the clean surface at a place along the board, cut from the surface itself.
 *
 * The plane is first run through the sampled half of the board (mesh.ts's `halfNet`), which says which
 * cells it crosses and in what order. Each crossing is then moved along its cell's edge, in the surface's
 * own parameters, until the surface there is on the plane: every point of the section is a point of the
 * surface, and the sampling only decides how many there are.
 */
import { createScratch, gaussLegendre, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { ALONG, CUT, DISPLAY, DRAG_DISPLAY, GUARD } from './budget';
import type { Detail } from './budget';
import { halfNet, panelTriangles, trianglesOf } from './mesh';
import type { Net } from './mesh';
import { footOf } from './seam';
import type { BoardSurface, DrawnSurface } from './finish';

/** The plus half as one connected set of triangles: where parts meet they share a vertex. */
interface Half {
  readonly nets: readonly Net[];
  /** Per vertex: which net, and its index in it. */
  readonly net: Uint8Array;
  readonly at: Uint32Array;
  readonly x: Float64Array;
  readonly tris: Uint32Array;
  /** Where each net's own triangles start among them. */
  readonly from: readonly number[];
}

const halves = new WeakMap<DrawnSurface, { readonly detail: Detail; readonly half: Half }>();

function halfOf(c: DrawnSurface, detail: Detail): Half {
  const hit = halves.get(c);
  if (hit?.detail === detail) return hit.half;
  const n = halfNet(c, detail);
  const nets = [n.ring, n.deck, n.bottom];
  const nv = n.ring.vs.length;
  const counts = nets.map((q) => q.pos.length / 3);
  const base = [0, counts[0]!, counts[0]! + counts[1]!];
  const total = base[2]! + counts[2]!;
  const net = new Uint8Array(total);
  const at = new Uint32Array(total);
  const x = new Float64Array(total);
  const same = Uint32Array.from({ length: total }, (_, i) => i);
  nets.forEach((q, k) => {
    for (let i = 0; i < counts[k]!; i++) {
      net[base[k]! + i] = k;
      at[base[k]! + i] = i;
      x[base[k]! + i] = q.pos[3 * i]!;
    }
  });
  // a panel's edge is the ring's column foot: one vertex
  for (const [k, row, edge] of [
    [1, 0, n.edge.deck],
    [2, nv - 1, n.edge.bottom],
  ] as const)
    edge.forEach((v, i) => {
      same[base[k]! + v] = i * nv + row;
    });
  // half a panel: w in [0, 1/2]
  const own = [
    trianglesOf(n.ring, true),
    panelTriangles(n.deck, true, true),
    panelTriangles(n.bottom, true, true),
  ];
  const tris = new Uint32Array(own.reduce((m, q) => m + q.length, 0));
  const from: number[] = [];
  let end = 0;
  own.forEach((q, k) => {
    from.push(end);
    for (const v of q) tris[end++] = same[base[k]! + v]!;
  });
  const out: Half = { nets, net, at, x, tris, from };
  halves.set(c, { detail, half: out });
  return out;
}

/** Rounds of the secant search along a cell's edge; it converges in a handful, and stops at `GUARD.onPlane`. */
const ROUNDS = 60;

/** Where a section goes over one of the ring's own lines: 1 the deck's edge, 2 the widest line, 3 the bottom's edge. */
export interface SectionMark {
  readonly row: number;
  /** Which point of the section it is. */
  readonly i: number;
  /** The place round the ring. */
  readonly s: number;
}

export interface CleanCut {
  /** `[y0, z0, y1, z1, ...]`, as `sectionClean` gives it. */
  readonly line: number[];
  /** In the order of the line. Behind the bottom of a notch it goes over each line twice. */
  readonly marks: readonly SectionMark[];
}

/** A net's surface: the ring's 0, the deck's 1, the bottom's 2. */
type NetId = 0 | 1 | 2;
type Place = readonly [u: number, v: number];

/** Where the plane goes through an edge of the triangles. */
interface Crossing {
  readonly y: number;
  readonly z: number;
  /** On which net's surface it was found, and where on that. */
  readonly k: NetId;
  readonly uv: Place;
  /** The crossings beside it, each with the net of the triangle between. */
  readonly to: { readonly key: number; readonly k: NetId }[];
}

/** `X`, with the crossings of the plane there in order: the first one twice where they go round a tip. */
function walk(c: DrawnSurface, x: number, detail: Detail) {
  const h = halfOf(c, detail);
  const X = Math.min(c.length - DISPLAY.endInset, Math.max(c.start + DISPLAY.endInset, x));
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const p = new Float64Array(3);
  // the parameters of a vertex on the net of a triangle: a shared vertex is the ring's, and the panel has its own
  const crossings = new Map<number, Crossing>();
  const total = h.x.length;
  const above = (v: number): boolean => h.x[v]! > X;
  const nets = h.nets;
  const point = (a: number, b: number): Crossing => {
    // both ends on one net: a triangle of a panel may have ring vertices, whose edge is then the ring's own row
    const k = Math.max(h.net[a]!, h.net[b]!) as NetId;
    const uv = (v: number): Place => {
      const q = nets[h.net[v]!]!;
      const i = h.at[v]!;
      if (h.net[v] === k) return [q.par[2 * i]!, q.par[2 * i + 1]!];
      // the ring's foot seen from the panel
      return footOf(k === 1 ? c.parts.deck : c.parts.bottom, q.par[2 * i]!);
    };
    const A = uv(a);
    const B = uv(b);
    const S = nets[k]!.surface;
    let lo = 0;
    let hi = 1;
    let fl = h.x[a]! - X;
    let fh = h.x[b]! - X;
    let t = fl / (fl - fh);
    for (let r = 0; r < ROUNDS; r++) {
      surfaceEvalInto(S, A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1]), 0, p, 0, sc);
      const f = p[0]! - X;
      if (Math.abs(f) < GUARD.onPlane || hi - lo < GUARD.onPlane) break;
      // regula falsi with the Illinois step: the end that stays is halved, so neither can stall
      if (f > 0 === fh > 0) {
        hi = t;
        fh = f;
        fl /= 2;
      } else {
        lo = t;
        fl = f;
        fh /= 2;
      }
      t = lo + ((hi - lo) * fl) / (fl - fh);
    }
    return {
      y: p[1]!,
      z: p[2]!,
      k,
      uv: [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])],
      to: [],
    };
  };
  const crossing = (a: number, b: number): number => {
    const key = a < b ? a * total + b : b * total + a;
    if (!crossings.has(key)) crossings.set(key, point(Math.min(a, b), Math.max(a, b)));
    return key;
  };
  for (let t = 0; t < h.tris.length; t += 3) {
    const v = [h.tris[t]!, h.tris[t + 1]!, h.tris[t + 2]!] as const;
    if (above(v[0]) === above(v[1]) && above(v[1]) === above(v[2])) continue;
    const ends: number[] = [];
    for (const [i, j] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ] as const)
      if (above(v[i]) !== above(v[j])) ends.push(crossing(v[i], v[j]));
    const k: NetId = t < h.from[1]! ? 0 : t < h.from[2]! ? 1 : 2;
    crossings.get(ends[0]!)!.to.push({ key: ends[1]!, k });
    crossings.get(ends[1]!)!.to.push({ key: ends[0]!, k });
  }
  // the half's open edges lie on the stringer: the section's two ends are its points with one neighbour
  const tips = [...crossings].filter(([, q]) => q.to.length === 1);
  if (tips.length !== 2 && tips.length !== 0)
    throw new Error(`the section at ${X.toFixed(2)} cm is not one curve (${tips.length} ends)`);
  tips.sort((a, b) => a[1].z - b[1].z);
  let start = tips[0]?.[0];
  let from = -1;
  if (start === undefined) {
    // behind the notch: a loop round one tip, from the wall's innermost point, the bottom first
    start = [...crossings].reduce((m, q) => (q[1].y < m[1].y ? q : m))[0];
    const [a, b] = crossings.get(start)!.to.map((q) => q.key) as [number, number];
    from = crossings.get(a)!.z < crossings.get(b)!.z ? b : a;
  }
  /** Each with the net of the triangle that leads to the next. */
  const path: { readonly at: Crossing; readonly k: NetId }[] = [];
  for (let key = start; ; ) {
    const q = crossings.get(key)!;
    const next = q.to.find((n) => n.key !== from);
    path.push({ at: q, k: next?.k ?? 0 });
    if (next === undefined || (key === start && path.length > 1)) break;
    from = key;
    key = next.key;
  }
  // a fish's walls may be cut twice: then the loop walked is not the whole section
  if (path.length - (tips.length === 0 ? 1 : 0) !== crossings.size)
    throw new Error(`the section at ${X.toFixed(2)} cm is in more than one piece`);
  return { X, path, nets };
}

/**
 * The half section at x as a polyline `[y0, z0, y1, z1, ...]` from the bottom's stringer point round the
 * rail to the deck's (board coordinates, plus side). Behind the bottom of a notch it is the loop round the
 * plus tip, from the wall and back to it. `x` is held `DISPLAY.endInset` inside the ends.
 */
export const sectionClean = (c: BoardSurface, x: number): number[] =>
  walk(c, x, DISPLAY).path.flatMap(({ at }) => [at.y, at.z]);

/** A crossing's place on the surface of net `net`: a shared vertex is the ring's, and the panel has its own. */
const on = (c: DrawnSurface, { k, uv }: Crossing, net: NetId): Place =>
  k === net ? uv : footOf(net === 1 ? c.parts.deck : c.parts.bottom, uv[0]);

/** Moves (u, v) onto the plane at `X` and leaves the point there, with its tangents, in `d`. */
function onPlane(
  surface: NurbsSurface,
  u: number,
  v: number,
  X: number,
  d: Float64Array,
  sc: ReturnType<typeof createScratch>,
): Place {
  for (let r = 0; r < ROUNDS; r++) {
    surfaceEvalInto(surface, u, v, 1, d, 0, sc);
    const off = d[0]! - X;
    const [xu, xv] = [d[3]!, d[6]!];
    if (Math.abs(off) < GUARD.onPlane) break;
    const steep = xu * xu + xv * xv;
    u = Math.min(1, Math.max(0, u - (off * xu) / steep));
    v -= (off * xv) / steep;
  }
  return [u, v];
}

/**
 * The same with its marks, of a board that may be a step of a drag. The plane is run through a drag's coarse cells, which
 * the drag has made already, and the points between two crossings are found on the surface by themselves: each starts on
 * the straight line between them in the surface's own parameters and is moved onto the plane.
 */
export function cutClean(c: DrawnSurface, x: number): CleanCut {
  const { X, path, nets } = walk(c, x, DRAG_DISPLAY);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(12);
  const line: number[] = [];
  const marks: SectionMark[] = [];
  path.forEach(({ at, k }, i) => {
    if (at.k === 0 && Number.isInteger(at.uv[1]))
      marks.push({ row: at.uv[1], i: line.length / 2, s: at.uv[0] });
    line.push(at.y, at.z);
    const next = path[i + 1]?.at;
    if (!next) return;
    const [a, b] = [on(c, at, k), on(c, next, k)];
    const { surface } = nets[k]!;
    const count = CUT[k];
    for (let j = 1; j < count; j++) {
      const u = a[0] + ((b[0] - a[0]) * j) / count;
      const v = a[1] + ((b[1] - a[1]) * j) / count;
      onPlane(surface, u, v, X, d, sc);
      line.push(d[1]!, d[2]!);
    }
  });
  return { line, marks };
}

/** A stretch between two crossings is halved at most this many times. */
const HALVINGS = 30;

/** How far (p, q) lies from the straight line from a to b. */
function offChord(
  [ay, az]: readonly [number, number],
  [by, bz]: readonly [number, number],
  p: number,
  q: number,
): number {
  const [dy, dz] = [by - ay, bz - az];
  const long = dy * dy + dz * dz;
  const t = long > 0 ? Math.min(1, Math.max(0, ((p - ay) * dy + (q - az) * dz) / long)) : 0;
  return Math.hypot(p - ay - t * dy, q - az - t * dz);
}

/**
 * The section at x for paper and for a cutter: as {@link sectionClean}, with as many points of the surface between
 * its crossings as it takes for the straight lines between them to stay within `chord` cm of it. A stretch is
 * halved until the surface at its quarters and its middle is that near.
 */
export function traceClean(c: BoardSurface, x: number, chord: number): number[] {
  const { X, path, nets } = walk(c, x, DISPLAY);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(12);
  const first = path[0]!.at;
  const line: number[] = [first.y, first.z];
  path.slice(1).forEach(({ at: next }, i) => {
    const { at, k } = path[i]!;
    const [a, b] = [on(c, at, k), on(c, next, k)];
    const { surface } = nets[k]!;
    const point = (t: number): [number, number] => {
      onPlane(surface, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, X, d, sc);
      return [d[1]!, d[2]!];
    };
    const halve = (
      t0: number,
      p0: [number, number],
      t1: number,
      p1: [number, number],
      left: number,
    ): void => {
      const tm = (t0 + t1) / 2;
      const [q1, pm, q3] = [point((t0 + tm) / 2), point(tm), point((tm + t1) / 2)];
      if (left > 0 && [q1, pm, q3].some(([y, z]) => offChord(p0, p1, y, z) > chord)) {
        halve(t0, p0, tm, pm, left - 1);
        halve(tm, pm, t1, p1, left - 1);
      } else line.push(...p1);
    };
    halve(0, [at.y, at.z], 1, [next.y, next.z], HALVINGS);
  });
  return line;
}

/** `count` points of a polyline `[a, b, ...]` at even lengths from its start to its end (`count >= 2`). */
function spread(pts: readonly number[], count: number): number[] {
  const n = pts.length / 2;
  const arc = new Float64Array(n);
  for (let i = 1; i < n; i++)
    arc[i] =
      arc[i - 1]! + Math.hypot(pts[2 * i]! - pts[2 * i - 2]!, pts[2 * i + 1]! - pts[2 * i - 1]!);
  const out: number[] = [];
  let k = 0;
  for (let i = 0; i < count; i++) {
    const target = (arc[n - 1]! * i) / (count - 1);
    while (k + 2 < n && arc[k + 1]! < target) k++;
    const len = arc[k + 1]! - arc[k]!;
    const f = len > 0 ? Math.min(1, (target - arc[k]!) / len) : 0;
    out.push(
      pts[2 * k]! + f * (pts[2 * k + 2]! - pts[2 * k]!),
      pts[2 * k + 1]! + f * (pts[2 * k + 3]! - pts[2 * k + 1]!),
    );
  }
  return out;
}

/**
 * The section at x as the section editor draws one: `samples` points `[d0, h0, d1, h1, ...]` from the
 * bottom's centre round the apex to the deck's, `d` the distance from the stringer and `h` the height
 * above the rocker line at x. The bottom takes the first half of the points, ending on the widest one, and
 * each half is spread evenly by length.
 */
export function probeClean(c: BoardSurface, x: number, samples: number): number[] {
  const pts = sectionClean(c, x);
  let wide = 0;
  for (let i = 2; i < pts.length; i += 2) if (pts[i]! > pts[wide]!) wide = i;
  const count = Math.max(3, Math.floor(samples));
  const nb = Math.ceil(count / 2);
  const bottom = spread(pts.slice(0, wide + 2), Math.max(2, nb));
  const deck = spread(pts.slice(wide), count - nb + 1).slice(2);
  const rocker = c.rocker(Math.min(c.length, Math.max(0, x)));
  const out = [...bottom, ...deck];
  for (let i = 1; i < out.length; i += 2) out[i] = out[i]! - rocker;
  return out;
}

/**
 * The area of the whole cross section at x, cm²: how much foam there is per cm of length there. It is `2 ∮ y dz` round
 * the half section on the surface itself (the stringer, at y = 0, adds nothing). Between two crossings the surface is
 * walked along one fixed direction across the plane, so that y and z have exact derivatives, and is added up at Gauss
 * points.
 */
export function areaClean(c: DrawnSurface, x: number): number {
  const { X, path, nets } = walk(c, x, DRAG_DISPLAY);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(12);
  const { nodes, weights } = gaussLegendre(ALONG.gauss);
  let sum = 0;
  path.slice(1).forEach(({ at: next }, i) => {
    const { at, k } = path[i]!;
    const [a, b] = [on(c, at, k), on(c, next, k)];
    const [du, dv] = [b[0] - a[0], b[1] - a[1]];
    const { surface } = nets[k]!;
    surfaceEvalInto(surface, a[0] + du / 2, a[1] + dv / 2, 1, d, 0, sc);
    // the direction in which x changes fastest, from the middle of the stretch
    const [pu, pv] = [d[3]!, d[6]!];
    for (let q = 0; q < nodes.length; q++) {
      const t = (1 + nodes[q]!) / 2;
      let [u, v] = [a[0] + t * du, a[1] + t * dv];
      for (let r = 0; r < ROUNDS; r++) {
        surfaceEvalInto(surface, u, v, 1, d, 0, sc);
        const off = d[0]! - X;
        const steep = d[3]! * pu + d[6]! * pv;
        if (Math.abs(off) < GUARD.onPlane || steep === 0) break;
        u -= (off * pu) / steep;
        v -= (off * pv) / steep;
      }
      const steep = d[3]! * pu + d[6]! * pv;
      const slide = steep === 0 ? 0 : -(d[3]! * du + d[6]! * dv) / steep;
      const rise = d[5]! * (du + slide * pu) + d[8]! * (dv + slide * pv);
      sum += (weights[q]! / 2) * d[1]! * rise;
    }
  });
  return 2 * Math.abs(sum);
}

/**
 * The volume along the board: `[x0, area0, x1, area1, …]` from the tail to the nose, the places closer together at the
 * ends, where the sections change fastest. A place where the board cannot be cut in one piece is left out.
 */
export function volumeAlong(c: DrawnSurface): number[] {
  const out: number[] = [];
  for (let i = 0; i <= ALONG.places; i++) {
    const x = c.start + ((c.length - c.start) * (1 - Math.cos((Math.PI * i) / ALONG.places))) / 2;
    try {
      out.push(x, areaClean(c, x));
    } catch {
      // more than one piece
    }
  }
  return out;
}
