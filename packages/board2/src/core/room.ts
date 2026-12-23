// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The room a rail has at each place of the outline (docs/design/core-design.md, 2.1, rule 6): the radius of the
 * largest circle inside the outline that touches it there. A rail wider than that would meet itself.
 *
 * The outline is sampled, both halves of it, and a circle is shrunk until no sample is inside. A tree of boxes
 * over runs of neighbouring samples skips what the circle cannot reach, so the work grows with the samples and
 * hardly with the outline's shape.
 */
import { CURVES, CURVES_LAYOUT } from '../clean/budget';
import type { Plan } from './outline';

/** The half outline's samples, nose to tail; every segment has one at each of its ends. */
export interface OutlineSamples {
  /** Place along the outline, cm. */
  readonly l: Float64Array;
  /** The length each sample stands for, cm: they add up to the half outline. */
  readonly w: Float64Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Into the board. */
  readonly nx: Float64Array;
  readonly ny: Float64Array;
  /** Curvature, positive where the outline is convex, 1/cm. */
  readonly k: Float64Array;
}

/** Fewest steps over a segment, however short. */
const LEAST_STEPS = 8;

export function samplesOf(plan: Plan, spacing: number = CURVES_LAYOUT.outline): OutlineSamples {
  const steps = plan.segments.map((q) => Math.max(LEAST_STEPS, Math.ceil((q.l1 - q.l0) / spacing)));
  const n = steps.reduce((sum, m) => sum + m + 1, 0);
  const a = Array.from({ length: 7 }, () => new Float64Array(n));
  const [l, w, x, y, nx, ny, k] = a as [Float64Array, ...Float64Array[]] & Float64Array[];
  let j = 0;
  plan.segments.forEach((q, i) => {
    const first = j;
    q.walk(steps[i]!, (at, p) => {
      l[j] = at;
      x![j] = p.x;
      y![j] = p.y;
      nx![j] = -p.ty;
      ny![j] = p.tx;
      k![j] = p.k;
      j++;
    });
    for (let m = first + 1; m < j; m++) {
      const half = 0.5 * (l[m]! - l[m - 1]!);
      w![m] = half;
      w![m - 1] = w![m - 1]! + half;
    }
  });
  return { l, w: w!, x: x!, y: y!, nx: nx!, ny: ny!, k: k! };
}

/** Samples in a leaf of the tree. */
const RUN = 16;

/** Boxes `[x0, x1, y0, y1]` in heap order over runs of samples: node 1 holds them all, node i's halves are 2i and 2i + 1. */
function boxesOf(o: OutlineSamples): { box: Float64Array; leaves: number } {
  const n = o.x.length;
  let leaves = 1;
  while (leaves * RUN < n) leaves *= 2;
  const box = new Float64Array(8 * leaves);
  for (let i = 2 * leaves - 1; i >= 1; i--) {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    if (i >= leaves) {
      const from = (i - leaves) * RUN;
      for (let j = from; j < Math.min(n, from + RUN); j++) {
        x0 = Math.min(x0, o.x[j]!);
        x1 = Math.max(x1, o.x[j]!);
        y0 = Math.min(y0, o.y[j]!);
        y1 = Math.max(y1, o.y[j]!);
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
export function roomAt(o: OutlineSamples): Float64Array {
  const n = o.x.length;
  const { box, leaves } = boxesOf(o);
  // a sample does not bound its own circle, nor does its double where two segments meet
  let gap = Infinity;
  for (const v of o.w) gap = Math.min(gap, v);
  const own = gap * gap;
  const out = new Float64Array(n);
  const stack: number[] = [];
  let near = 0;
  let side = 1;
  for (let i = 0; i < n; i++) {
    const [px, py, mx, my, k] = [o.x[i]!, o.y[i]!, o.nx[i]!, o.ny[i]!, o.k[i]!];
    let size = k > 0 ? Math.min(CURVES_LAYOUT.open, 1 / k) : CURVES_LAYOUT.open;
    // shrinks the circle to pass through sample j, or its mirror (m = -1), where that lies inside it
    const meet = (j: number, m: number): void => {
      const dx = o.x[j]! - px;
      const dy = m * o.y[j]! - py;
      const inward = dx * mx + dy * my;
      const d2 = dx * dx + dy * dy;
      if (inward > 0 && d2 > own && d2 < 2 * inward * size) {
        size = d2 / (2 * inward);
        near = j;
        side = m;
      }
    };
    // what the last sample's circle touched is most often what this one's does
    const [guess, m0] = [near, side];
    for (let j = Math.max(0, guess - 1); j <= Math.min(n - 1, guess + 1); j++) meet(j, m0);
    for (const m of [1, -1]) {
      stack.push(1);
      while (stack.length > 0) {
        const q = stack.pop()!;
        const gx = outside(px + size * mx, box[4 * q]!, box[4 * q + 1]!);
        const gy = outside(m * (py + size * my), box[4 * q + 2]!, box[4 * q + 3]!);
        if (gx * gx + gy * gy >= size * size) continue;
        if (q < leaves) stack.push(2 * q, 2 * q + 1);
        else {
          const from = (q - leaves) * RUN;
          for (let j = from; j < Math.min(n, from + RUN); j++) meet(j, m);
        }
      }
    }
    out[i] = size;
  }
  return out;
}

/**
 * Rule 6's room at any place: the largest function under `room` that grows by at most `grade` per cm along the
 * outline, averaged over a bell curve. Both are even across the stringer, so the mirrored half carries on.
 */
export function limitOf(o: OutlineSamples, room: Float64Array): (l: number) => number {
  const { grade, smooth } = CURVES.room;
  const n = room.length;
  const g = Float64Array.from(room);
  for (let i = 1; i < n; i++) g[i] = Math.min(g[i]!, g[i - 1]! + grade * (o.l[i]! - o.l[i - 1]!));
  for (let i = n - 2; i >= 0; i--)
    g[i] = Math.min(g[i]!, g[i + 1]! + grade * (o.l[i + 1]! - o.l[i]!));
  const length = o.l[n - 1]!;
  const reach = CURVES_LAYOUT.bell * smooth;
  const firstFrom = (l: number): number => {
    let [a, b] = [0, n];
    while (a < b) {
      const m = (a + b) >> 1;
      if (o.l[m]! < l) a = m + 1;
      else b = m;
    }
    return a;
  };
  return (l) => {
    let sum = 0;
    let all = 0;
    const over = (centre: number): void => {
      for (let j = firstFrom(centre - reach); j < n && o.l[j]! <= centre + reach; j++) {
        const t = (o.l[j]! - centre) / smooth;
        const e = o.w[j]! * Math.exp(-0.5 * t * t);
        sum += e * g[j]!;
        all += e;
      }
    };
    over(l);
    // the mirrored half, where the bell curve reaches over the stringer
    if (l < reach) over(-l);
    if (length - l < reach) over(2 * length - l);
    return sum / all;
  };
}

/** A rail width asked for where there is this much room (rule 6). */
export function narrowed(width: number, room: number): number {
  const { share, soft } = CURVES.room;
  return (width ** -soft + (share * room) ** -soft) ** (-1 / soft);
}
