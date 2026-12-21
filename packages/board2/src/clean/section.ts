// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A section of the clean surface at a place along the board, cut from the surface itself.
 *
 * The plane is first run through the sampled half of the board (mesh.ts's `halfNet`), which says which
 * cells it crosses and in what order. Each crossing is then moved along its cell's edge, in the surface's
 * own parameters, until the surface there is on the plane: every point of the section is a point of the
 * surface, and the sampling only decides how many there are.
 */
import { createScratch, surfaceEvalInto } from '@openshaper/geom';
import { DISPLAY, GUARD } from './budget';
import { halfNet, trianglesOf } from './mesh';
import type { Net } from './mesh';
import { footOf } from './surface';
import type { CleanSurface } from './surface';

/** The plus half as one connected set of triangles: where parts meet they share a vertex. */
interface Half {
  readonly nets: readonly Net[];
  /** Per vertex: which net, and its index in it. */
  readonly net: Uint8Array;
  readonly at: Uint32Array;
  readonly x: Float64Array;
  readonly tris: Uint32Array;
}

const halves = new WeakMap<CleanSurface, Half>();

function halfOf(c: CleanSurface): Half {
  const hit = halves.get(c);
  if (hit) return hit;
  const n = halfNet(c);
  const nets = [n.ring, n.deck, n.bottom];
  const nv = n.ring.vs.length;
  const counts = nets.map((q) => q.us.length * q.vs.length);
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
  for (const [k, row] of [
    [1, 0],
    [2, nv - 1],
  ] as const)
    n.edge.forEach(([iu, iw], i) => {
      same[base[k]! + iu * nets[k]!.vs.length + iw] = i * nv + row;
    });
  const tris: number[] = [];
  nets.forEach((q, k) => {
    // half a panel: w in [0, 1/2]
    const rows = [0, k === 0 ? q.vs.length - 1 : (q.vs.length - 1) / 2] as const;
    trianglesOf(
      q,
      true,
      (a, b, d) => tris.push(same[base[k]! + a]!, same[base[k]! + b]!, same[base[k]! + d]!),
      rows,
    );
  });
  const out: Half = { nets, net, at, x, tris: Uint32Array.from(tris) };
  halves.set(c, out);
  return out;
}

/** Rounds of the secant search along a cell's edge; it converges in a handful, and stops at `GUARD.onPlane`. */
const ROUNDS = 60;

/**
 * The half section at x as a polyline `[y0, z0, y1, z1, ...]` from the bottom's stringer point round the
 * rail to the deck's (board coordinates, plus side). `x` is held `DISPLAY.endInset` inside the ends.
 */
export function sectionClean(c: CleanSurface, x: number): number[] {
  const h = halfOf(c);
  const X = Math.min(c.length - DISPLAY.endInset, Math.max(DISPLAY.endInset, x));
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const p = new Float64Array(3);
  // the parameters of a vertex on the net of a triangle: a shared vertex is the ring's, and the panel has its own
  const crossings = new Map<number, { y: number; z: number; to: number[] }>();
  const total = h.x.length;
  const above = (v: number): boolean => h.x[v]! > X;
  const nets = h.nets;
  const nv = nets[0]!.vs.length;
  const point = (a: number, b: number): { y: number; z: number; to: number[] } => {
    // both ends on one net: a triangle of a panel may have ring vertices, whose edge is then the ring's own row
    const k = Math.max(h.net[a]!, h.net[b]!);
    const uv = (v: number): readonly [number, number] => {
      const q = nets[h.net[v]!]!;
      const i = h.at[v]!;
      const w = q.vs.length;
      if (h.net[v] === k) return [q.us[Math.floor(i / w)]!, q.vs[i % w]!];
      // the ring's foot seen from the panel
      const F = k === 1 ? c.parts.deck : c.parts.bottom;
      return footOf(F, nets[0]!.us[Math.floor(i / nv)]!);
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
    return { y: p[1]!, z: p[2]!, to: [] };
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
    crossings.get(ends[0]!)!.to.push(ends[1]!);
    crossings.get(ends[1]!)!.to.push(ends[0]!);
  }
  // the half's open edges lie on the stringer: the section's two ends are its points with one neighbour
  const tips = [...crossings].filter(([, q]) => q.to.length === 1);
  if (tips.length !== 2)
    throw new Error(`the section at ${X.toFixed(2)} cm is not one curve (${tips.length} ends)`);
  tips.sort((a, b) => a[1].z - b[1].z);
  const out: number[] = [];
  let from = -1;
  let key = tips[0]![0];
  for (;;) {
    const q = crossings.get(key)!;
    out.push(q.y, q.z);
    const next = q.to.find((k) => k !== from);
    if (next === undefined) return out;
    from = key;
    key = next;
  }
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
export function probeClean(c: CleanSurface, x: number, samples: number): number[] {
  const pts = sectionClean(c, x);
  let wide = 0;
  for (let i = 2; i < pts.length; i += 2) if (pts[i]! > pts[wide]!) wide = i;
  const count = Math.max(3, Math.floor(samples));
  const nb = Math.ceil(count / 2);
  const bottom = spread(pts.slice(0, wide + 2), Math.max(2, nb));
  const deck = spread(pts.slice(wide), count - nb + 1).slice(2);
  const rocker = c.parts.section.rocker(Math.min(c.length, Math.max(0, x)));
  const out = [...bottom, ...deck];
  for (let i = 1; i < out.length; i += 2) out[i] = out[i]! - rocker;
  return out;
}
