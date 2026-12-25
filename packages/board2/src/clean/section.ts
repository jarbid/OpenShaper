// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A section of the clean surface at a place along the board, cut from the surface itself.
 *
 * The plane is first run through the sampled board (mesh.ts's `halfNet`), which says which cells it crosses and in what
 * order. Each crossing is then moved along its cell's edge, in the surface's own parameters, until the surface there is
 * on the plane: every point of the section is a point of the surface, and the sampling only decides how many there are.
 *
 * A section is half of the board's: from the bottom's point on the stringer round the rail to the deck's, y outward. On
 * equal sides half the board is run through. Where the sides differ all of it is, and what the plane crosses is taken
 * apart on the stringer.
 */
import { createScratch, gaussLegendre, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { ALONG, CUT, DISPLAY, DRAG_DISPLAY, GUARD } from './budget';
import type { Detail } from './budget';
import { halfNet, panelTriangles, trianglesOf } from './mesh';
import type { Net } from './mesh';
import { footOf } from './seam';
import type { BoardSurface, DrawnSurface, PanelOnRing } from './finish';

/** A sampled part of the board. */
interface Sheet {
  readonly net: Net;
  /** The deck or the bottom, and nothing for the ring. */
  readonly panel?: PanelOnRing;
  /** The right half of the ring, whose y is outward too. */
  readonly right: boolean;
}

/** The sampled board as one connected set of triangles: where parts meet they share a vertex. */
interface Skin {
  /**
   * The ring's halves, the deck and the bottom. A vertex that two of them share is the first one's, and an edge of a
   * triangle between two of them is the later one's.
   */
  readonly sheets: readonly Sheet[];
  /** Per vertex: which sheet, and its index in it. */
  readonly sheet: Uint8Array;
  readonly at: Uint32Array;
  readonly x: Float64Array;
  readonly tris: Uint32Array;
  /** Where each sheet's own triangles start among them. */
  readonly from: readonly number[];
}

const skins = new WeakMap<DrawnSurface, { readonly detail: Detail; readonly skin: Skin }>();

/** Half the board where its sides are the same, else all of it. */
function skinOf(c: DrawnSurface, detail: Detail): Skin {
  const hit = skins.get(c);
  if (hit?.detail === detail) return hit.skin;
  const n = halfNet(c, detail);
  const { right } = n;
  const sheets: Sheet[] = [
    { net: n.ring, right: false },
    ...(right ? [{ net: right.ring, right: true }] : []),
    { net: n.deck, panel: c.parts.deck, right: false },
    { net: n.bottom, panel: c.parts.bottom, right: false },
  ];
  const [deck, bottom] = [sheets.length - 2, sheets.length - 1];
  const counts = sheets.map((q) => q.net.pos.length / 3);
  const base = counts.map((_, k) => counts.slice(0, k).reduce((sum, m) => sum + m, 0));
  const total = base[bottom]! + counts[bottom]!;
  const sheet = new Uint8Array(total);
  const at = new Uint32Array(total);
  const x = new Float64Array(total);
  const same = Uint32Array.from({ length: total }, (_, i) => i);
  sheets.forEach(({ net }, k) => {
    for (let i = 0; i < counts[k]!; i++) {
      sheet[base[k]! + i] = k;
      at[base[k]! + i] = i;
      x[base[k]! + i] = net.pos[3 * i]!;
    }
  });
  const nv = n.ring.vs.length;
  if (right) {
    // the ring's halves meet on the stringer, at the nose and at the tail
    const [left, own] = [n.ring.us.length - 1, right.ring.us.length - 1];
    for (let j = 0; j < nv; j++) {
      same[base[1]! + j] = j;
      same[base[1]! + own * nv + j] = left * nv + j;
    }
  }
  // a panel's edge is the ring's column foot: one vertex
  for (const [k, row, which] of [
    [deck, 0, 'deck'],
    [bottom, nv - 1, 'bottom'],
  ] as const) {
    n.edge[which].forEach((v, i) => {
      same[base[k]! + v] = i * nv + row;
    });
    right?.edge[which].forEach((v, i) => {
      same[base[k]! + v] = same[base[1]! + i * nv + row]!;
    });
  }
  const own = [
    ...sheets.slice(0, deck).map(({ net }) => trianglesOf(net, true)),
    ...[n.deck, n.bottom].map((net) => panelTriangles(net, true, !right)),
  ];
  const tris = new Uint32Array(own.reduce((m, q) => m + q.length, 0));
  const from: number[] = [];
  let end = 0;
  own.forEach((q, k) => {
    from.push(end);
    for (const v of q) tris[end++] = same[base[k]! + v]!;
  });
  const skin: Skin = { sheets, sheet, at, x, tris, from };
  skins.set(c, { detail, skin });
  return skin;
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

export interface HalfCut {
  /** `[y0, z0, y1, z1, ...]`, as `sectionClean` gives it. */
  readonly line: number[];
  /** In the order of the line. Behind the bottom of a notch it goes over each line twice. */
  readonly marks: readonly SectionMark[];
}

export interface CleanCut extends HalfCut {
  /** The right half where the sides differ, its y outward too. Where only one side reaches x the other's line is empty. */
  readonly right?: HalfCut;
}

type Place = readonly [u: number, v: number];

/** Where the plane goes through an edge of the triangles. */
interface Crossing {
  readonly y: number;
  readonly z: number;
  /** On which sheet's surface it was found, and where on that. */
  readonly k: number;
  readonly uv: Place;
  /** The crossings beside it, each with the sheet of the triangle between. */
  readonly to: { readonly key: number; readonly k: number }[];
}

/** One side's crossings in order, each with the sheet of the triangle that leads to the next. */
type Path = readonly { readonly at: Crossing; readonly k: number }[];

/** A place of sheet `from` as another sheet's own: what two of them share is the ring's. */
const seenOn = (sheets: readonly Sheet[], from: number, uv: Place, to: number): Place => {
  const { panel } = sheets[to]!;
  // on the stringer the two halves of the ring have the same places
  return from === to || !panel ? uv : footOf(panel, uv[0], sheets[from]!.right);
};

/** The point of a panel on the stringer at `X`, near a place of it. */
function onStringer(surface: NurbsSurface, [u, w]: Place, X: number): { uv: Place; z: number } {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(9);
  for (let r = 0; r < ROUNDS; r++) {
    surfaceEvalInto(surface, u, w, 1, d, 0, sc);
    const [dx, dy] = [d[0]! - X, d[1]!];
    if (Math.max(Math.abs(dx), Math.abs(dy)) < GUARD.onPlane) break;
    const whole = d[3]! * d[7]! - d[4]! * d[6]!;
    u -= (dx * d[7]! - dy * d[6]!) / whole;
    w -= (dy * d[3]! - dx * d[4]!) / whole;
  }
  return { uv: [u, w], z: d[2]! };
}

/** The crossings of a plane through both sides, taken apart: the left side's and the right's, y outward, their ends on the stringer. */
function apart(
  crossings: ReadonlyMap<number, Crossing>,
  sheets: readonly Sheet[],
  X: number,
): readonly [Map<number, Crossing>, Map<number, Crossing>] {
  const sides = [new Map<number, Crossing>(), new Map<number, Crossing>()] as const;
  const put = (side: 0 | 1, key: number, q: Omit<Crossing, 'to'>): void => {
    if (!sides[side].has(key)) sides[side].set(key, { ...q, y: Math.abs(q.y), to: [] });
  };
  const link = (side: 0 | 1, a: number, b: number, k: number): void => {
    sides[side].get(a)!.to.push({ key: b, k });
    sides[side].get(b)!.to.push({ key: a, k });
  };
  let next = Math.max(...crossings.keys()) + 1;
  for (const [a, p] of crossings)
    for (const { key: b, k } of p.to) {
      if (b < a) continue;
      const q = crossings.get(b)!;
      const side = p.y + q.y > 0 ? 0 : 1;
      if (p.y * q.y >= 0) {
        put(side, a, p);
        put(side, b, q);
        link(side, a, b, k);
        continue;
      }
      const [m, n] = [p, q].map((e) => seenOn(sheets, e.k, e.uv, k));
      const t = p.y / (p.y - q.y);
      const near: Place = [m![0] + t * (n![0] - m![0]), m![1] + t * (n![1] - m![1])];
      const end = { y: 0, k, ...onStringer(sheets[k]!.net.surface, near, X) };
      for (const [key, e] of [
        [a, p],
        [b, q],
      ] as const) {
        const own = e.y > 0 ? 0 : 1;
        put(own, key, e);
        put(own, next, end);
        link(own, key, next, k);
      }
      next++;
    }
  return sides;
}

/** One side's crossings in order, from the bottom to the deck: the first one twice where they go round a tip. */
function inOrder(crossings: ReadonlyMap<number, Crossing>, X: number): Path {
  if (crossings.size === 0) return [];
  // its ends are on the stringer, and have one neighbour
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
  const path: { readonly at: Crossing; readonly k: number }[] = [];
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
  return path;
}

/** `X`, and the crossings of the plane there with half the board, or with its left half and its right one. */
function walk(c: DrawnSurface, x: number, detail: Detail) {
  const h = skinOf(c, detail);
  const X = Math.min(c.length - DISPLAY.endInset, Math.max(c.start + DISPLAY.endInset, x));
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const p = new Float64Array(3);
  const crossings = new Map<number, Crossing>();
  const total = h.x.length;
  const above = (v: number): boolean => h.x[v]! > X;
  const { sheets } = h;
  const two = sheets.some((q) => q.right);
  /** Whether a vertex is where the two halves of the ring meet. */
  const onStringerAt = (v: number): boolean => {
    const { net } = sheets[0]!;
    const s = net.par[2 * h.at[v]!]!;
    return h.sheet[v] === 0 && (s === 0 || s === 1);
  };
  const point = (a: number, b: number): Crossing => {
    // both ends on one sheet: a triangle of a panel may have ring vertices, whose edge is then the ring's own row
    const k = Math.max(h.sheet[a]!, h.sheet[b]!);
    // the parameters of a vertex on the sheet of a triangle: a shared vertex is the ring's, and the panel has its own
    const uv = (v: number): Place => {
      const { par } = sheets[h.sheet[v]!]!.net;
      const i = h.at[v]!;
      return seenOn(sheets, h.sheet[v]!, [par[2 * i]!, par[2 * i + 1]!], k);
    };
    const A = uv(a);
    const B = uv(b);
    const S = sheets[k]!.net.surface;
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
    const y = sheets[k]!.right ? -p[1]! : p[1]!;
    return {
      y: two && onStringerAt(a) && onStringerAt(b) ? 0 : y,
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
    let k = h.from.length - 1;
    while (t < h.from[k]!) k--;
    crossings.get(ends[0]!)!.to.push({ key: ends[1]!, k });
    crossings.get(ends[1]!)!.to.push({ key: ends[0]!, k });
  }
  const sides = two ? apart(crossings, sheets, X) : [crossings];
  return { X, sheets, paths: sides.map((side) => inOrder(side, X)) };
}

const pathOf = (paths: readonly Path[], right: boolean): Path => (right && paths[1]) || paths[0]!;

/** What a sheet's y is times to be outward on a side. */
const outward = ({ panel }: Sheet, right: boolean): 1 | -1 => (right && panel ? -1 : 1);

/**
 * The half section at x as a polyline `[y0, z0, y1, z1, ...]` from the bottom's stringer point round the rail to the
 * deck's, y outward. Behind the bottom of a notch it is the loop round one tip, from the wall and back to it. `x` is held
 * `DISPLAY.endInset` inside the ends. `right`: the right half, which on equal sides is the same; nothing where a side does
 * not reach x.
 */
export const sectionClean = (c: BoardSurface, x: number, right = false): number[] =>
  pathOf(walk(c, x, DISPLAY).paths, right).flatMap(({ at }) => [at.y, at.z]);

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
  const { X, paths, sheets } = walk(c, x, DRAG_DISPLAY);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(12);
  const [left, right] = paths.map((path, side): HalfCut => {
    const line: number[] = [];
    const marks: SectionMark[] = [];
    path.forEach(({ at, k }, i) => {
      if (!sheets[at.k]!.panel && Number.isInteger(at.uv[1]))
        marks.push({ row: at.uv[1], i: line.length / 2, s: at.uv[0] });
      line.push(at.y, at.z);
      const next = path[i + 1]?.at;
      if (!next) return;
      const [a, b] = [seenOn(sheets, at.k, at.uv, k), seenOn(sheets, next.k, next.uv, k)];
      const sheet = sheets[k]!;
      const m = outward(sheet, side === 1);
      const count = CUT[sheet.panel?.which ?? 'ring'];
      for (let j = 1; j < count; j++) {
        const u = a[0] + ((b[0] - a[0]) * j) / count;
        const v = a[1] + ((b[1] - a[1]) * j) / count;
        onPlane(sheet.net.surface, u, v, X, d, sc);
        line.push(m * d[1]!, d[2]!);
      }
    });
    return { line, marks };
  });
  return { ...left!, ...(right && { right }) };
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
export function traceClean(c: BoardSurface, x: number, chord: number, right = false): number[] {
  const { X, paths, sheets } = walk(c, x, DISPLAY);
  const path = pathOf(paths, right);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(12);
  const line: number[] = path.slice(0, 1).flatMap(({ at }) => [at.y, at.z]);
  path.slice(1).forEach(({ at: next }, i) => {
    const { at, k } = path[i]!;
    const [a, b] = [seenOn(sheets, at.k, at.uv, k), seenOn(sheets, next.k, next.uv, k)];
    const sheet = sheets[k]!;
    const m = outward(sheet, right && paths.length > 1);
    const point = (t: number): [number, number] => {
      onPlane(sheet.net.surface, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, X, d, sc);
      return [m * d[1]!, d[2]!];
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
 * The area of the whole cross section at x, cm²: how much foam there is per cm of length there. It is `∮ y dz` round each
 * half section on the surface itself (the stringer, at y = 0, adds nothing). Between two crossings the surface is walked
 * along one fixed direction across the plane, so that y and z have exact derivatives, and is added up at Gauss points.
 */
export function areaClean(c: DrawnSurface, x: number): number {
  const { X, paths, sheets } = walk(c, x, DRAG_DISPLAY);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(12);
  const { nodes, weights } = gaussLegendre(ALONG.gauss);
  const areas = paths.map((path, side) => {
    let sum = 0;
    path.slice(1).forEach(({ at: next }, i) => {
      const { at, k } = path[i]!;
      const [a, b] = [seenOn(sheets, at.k, at.uv, k), seenOn(sheets, next.k, next.uv, k)];
      const [du, dv] = [b[0] - a[0], b[1] - a[1]];
      const { surface } = sheets[k]!.net;
      const m = outward(sheets[k]!, side === 1);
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
        sum += (weights[q]! / 2) * (m * d[1]!) * rise;
      }
    });
    return Math.abs(sum);
  });
  const [left, right = left] = areas;
  return left! + right!;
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
