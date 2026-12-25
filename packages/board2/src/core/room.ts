// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The room a rail has at each place of the outline (docs/design/core-design.md, 2.1, rule 6): the radius of the
 * largest circle inside the outline that touches it there. A rail wider than that would meet itself.
 *
 * The outline is sampled, both halves of it, and a circle is shrunk until no sample is inside. A tree of boxes
 * over runs of neighbouring samples skips what the circle cannot reach, so the work grows with the samples and
 * hardly with the outline's shape.
 */
import { gaussLegendre } from '@openshaper/geom';
import { CURVES, CURVES_LAYOUT } from '../clean/budget';
import type { Plan } from './outline';

/** The half outline's samples, nose to tail; every segment has one at each of its ends and at each of its knots. */
export interface OutlineSamples {
  /** Place along the outline, cm. */
  readonly l: Float64Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Into the board. */
  readonly nx: Float64Array;
  readonly ny: Float64Array;
  /** Curvature, positive where the outline is convex, 1/cm. */
  readonly k: Float64Array;
}

export function samplesOf(plan: Plan, spacing: number = CURVES_LAYOUT.outline): OutlineSamples {
  const at: number[] = [];
  for (const q of plan.segments) q.walk(spacing, (l, p) => at.push(l, p.x, p.y, -p.ty, p.tx, p.k));
  const n = at.length / 6;
  const column = (c: number): Float64Array => {
    const a = new Float64Array(n);
    for (let j = 0; j < n; j++) a[j] = at[6 * j + c]!;
    return a;
  };
  return {
    l: column(0),
    x: column(1),
    y: column(2),
    nx: column(3),
    ny: column(4),
    k: column(5),
  };
}

/** Samples in a leaf of the tree. */
const RUN = 16;

/** Boxes `[x0, x1, y0, y1]` in heap order over runs of samples: node 1 holds them all, node i's halves are 2i and 2i + 1. */
function boxesOf(x: Float64Array, y: Float64Array): { box: Float64Array; leaves: number } {
  const n = x.length;
  let leaves = 1;
  while (leaves * RUN < n) leaves *= 2;
  const box = new Float64Array(8 * leaves);
  for (let i = 2 * leaves - 1; i >= 1; i--) {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    if (i >= leaves) {
      const from = (i - leaves) * RUN;
      for (let j = from; j < Math.min(n, from + RUN); j++) {
        x0 = Math.min(x0, x[j]!);
        x1 = Math.max(x1, x[j]!);
        y0 = Math.min(y0, y[j]!);
        y1 = Math.max(y1, y[j]!);
      }
    } else {
      const [a, b] = [8 * i, 8 * i + 4];
      x0 = Math.min(box[a]!, box[b]!);
      x1 = Math.max(box[a + 1]!, box[b + 1]!);
      y0 = Math.min(box[a + 2]!, box[b + 2]!);
      y1 = Math.max(box[a + 3]!, box[b + 3]!);
    }
    box.set([x0, x1, y0, y1], 4 * i);
  }
  return { box, leaves };
}

/** How far `v` lies outside `[a, b]`. */
const outside = (v: number, a: number, b: number): number => (v < a ? a - v : v > b ? v - b : 0);

/** The room at each sample, cm. */
export function roomAt({ l, x, y, nx, ny, k }: OutlineSamples): Float64Array {
  const n = x.length;
  const { box, leaves } = boxesOf(x, y);
  // a sample does not bound its own circle, nor does its double where two segments meet
  let step = Infinity;
  for (let j = 1; j < n; j++) if (l[j]! > l[j - 1]!) step = Math.min(step, l[j]! - l[j - 1]!);
  const own = (0.5 * step) ** 2;
  const out = new Float64Array(n);
  // the tree's nodes still to look at, one more at each level down; the mirrored half's are negative
  const stack = new Int32Array(2 + Math.log2(leaves));
  let near = 0;
  let side = 1;
  for (let i = 0; i < n; i++) {
    const [px, py, mx, my] = [x[i]!, y[i]!, nx[i]!, ny[i]!];
    let size = k[i]! > 0 ? Math.min(CURVES_LAYOUT.open, 1 / k[i]!) : CURVES_LAYOUT.open;
    // what the last sample's circle touched is most often what this one's does
    let [from, to, half] = [Math.max(0, near - 1), Math.min(n, near + 2), side];
    let top = 0;
    stack[top++] = -1;
    stack[top++] = 1;
    while (from < to) {
      // shrinks the circle to pass through each sample of the run that lies inside it
      for (let j = from; j < to; j++) {
        const dx = x[j]! - px;
        const dy = half * y[j]! - py;
        const inward = dx * mx + dy * my;
        const d2 = dx * dx + dy * dy;
        if (inward > 0 && d2 > own && d2 < 2 * inward * size) {
          size = d2 / (2 * inward);
          near = j;
          side = half;
        }
      }
      // the next run it still reaches
      from = to;
      while (top > 0 && from === to) {
        const node = stack[--top]!;
        const q = Math.abs(node);
        half = node > 0 ? 1 : -1;
        const gx = outside(px + size * mx, box[4 * q]!, box[4 * q + 1]!);
        const gy = outside(half * (py + size * my), box[4 * q + 2]!, box[4 * q + 3]!);
        if (gx * gx + gy * gy >= size * size) continue;
        if (q < leaves) {
          stack[top++] = 2 * node;
          stack[top++] = 2 * node + half;
        } else {
          from = (q - leaves) * RUN;
          to = Math.min(n, from + RUN);
        }
      }
    }
    out[i] = size;
  }
  return out;
}

/** Gauss points for the bell curve over the step between two samples, which is short beside it. */
const BELL = gaussLegendre(3);

/**
 * Rule 6's room at any place: the largest function under `room` that grows by at most `grade` per cm along the
 * outline, averaged over a bell curve. Both are even across the stringer, so the mirrored half carries on.
 */
export function limitOf(
  o: OutlineSamples,
  room: Float64Array,
  grade: (l: number) => number = () => CURVES.room.grade,
): (l: number) => number {
  const { smooth } = CURVES.room;
  const at = o.l;
  const n = room.length;
  const g = Float64Array.from(room);
  const growth = (i: number): number => grade(0.5 * (at[i - 1]! + at[i]!)) * (at[i]! - at[i - 1]!);
  for (let i = 1; i < n; i++) g[i] = Math.min(g[i]!, g[i - 1]! + growth(i));
  for (let i = n - 2; i >= 0; i--) g[i] = Math.min(g[i]!, g[i + 1]! + growth(i + 1));
  const length = at[n - 1]!;
  const reach = CURVES_LAYOUT.bell * smooth;
  const firstFrom = (l: number): number => {
    let [a, b] = [0, n];
    while (a < b) {
      const m = (a + b) >> 1;
      if (at[m]! < l) a = m + 1;
      else b = m;
    }
    return a;
  };
  return (l) => {
    let sum = 0;
    let all = 0;
    const over = (centre: number): void => {
      for (let j = Math.max(1, firstFrom(centre - reach)); j < n; j++) {
        const [a, b] = [at[j - 1]!, at[j]!];
        if (a > centre + reach) break;
        // it is straight between two samples
        for (let q = 0; q < BELL.nodes.length; q++) {
          const share = 0.5 * (1 + BELL.nodes[q]!);
          const t = (a + share * (b - a) - centre) / smooth;
          const e = BELL.weights[q]! * (b - a) * Math.exp(-0.5 * t * t);
          sum += e * (g[j - 1]! + share * (g[j]! - g[j - 1]!));
          all += e;
        }
      }
    };
    over(l);
    // the mirrored half, where the bell curve reaches over the stringer
    if (l < reach) over(-l);
    if (length - l < reach) over(2 * length - l);
    return sum / all;
  };
}

/** A rail width asked for where there is this much room, of which it may take `share` (rule 6). */
export function narrowed(width: number, room: number, share: number = CURVES.room.share): number {
  const { soft } = CURVES.room;
  return (width ** -soft + (share * room) ** -soft) ** (-1 / soft);
}
