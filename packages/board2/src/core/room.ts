// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The room a rail has at each place of the outline (docs/design/core-design.md, 2.1, rule 6): the radius of the
 * largest circle inside the outline that touches it there. A rail wider than that would meet itself.
 *
 * The outline is sampled, both halves of it, and a circle is shrunk until no sample is inside. A tree of boxes
 * over runs of neighbouring samples skips what the circle cannot reach, so the work grows with the samples and
 * hardly with the outline's shape. The other half is the same samples again where the two sides are equal.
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

/** Samples with boxes `[x0, x1, y0, y1]` in heap order over runs of them: node 1 holds them all, node i's halves are 2i and 2i + 1. */
interface Tree {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly box: Float64Array;
  readonly leaves: number;
}

function treeOf({ x, y }: OutlineSamples): Tree {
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
  return { x, y, box, leaves };
}

/** How far `v` lies outside `[a, b]`. */
const outside = (v: number, a: number, b: number): number => (v < a ? a - v : v > b ? v - b : 0);

/** The room at each sample, cm. `other`: the other half, in its own frame. */
export function roomAt(samples: OutlineSamples, other: OutlineSamples = samples): Float64Array {
  const { l, x, y, nx, ny, k } = samples;
  const n = x.length;
  const here = treeOf(samples);
  const over = other === samples ? here : treeOf(other);
  // a sample does not bound its own circle, nor does its double where two segments meet
  let step = Infinity;
  for (let j = 1; j < n; j++) if (l[j]! > l[j - 1]!) step = Math.min(step, l[j]! - l[j - 1]!);
  const own = (0.5 * step) ** 2;
  const out = new Float64Array(n);
  // the trees' nodes still to look at, one more at each level down; the other half's are negative
  const stack = new Int32Array(2 + Math.log2(Math.max(here.leaves, over.leaves)));
  let near = 0;
  let side = 1;
  for (let i = 0; i < n; i++) {
    const [px, py, mx, my] = [x[i]!, y[i]!, nx[i]!, ny[i]!];
    let size = k[i]! > 0 ? Math.min(CURVES_LAYOUT.open, 1 / k[i]!) : CURVES_LAYOUT.open;
    // what the last sample's circle touched is most often what this one's does
    let [half, tree] = [side, side > 0 ? here : over];
    let [from, to] = [Math.max(0, near - 1), Math.min(tree.x.length, near + 2)];
    let top = 0;
    stack[top++] = -1;
    stack[top++] = 1;
    while (from < to) {
      // shrinks the circle to pass through each sample of the run that lies inside it
      const { x: xs, y: ys } = tree;
      for (let j = from; j < to; j++) {
        const dx = xs[j]! - px;
        const dy = half * ys[j]! - py;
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
        [half, tree] = node > 0 ? [1, here] : [-1, over];
        const { box, leaves } = tree;
        const gx = outside(px + size * mx, box[4 * q]!, box[4 * q + 1]!);
        const gy = outside(half * (py + size * my), box[4 * q + 2]!, box[4 * q + 3]!);
        if (gx * gx + gy * gy >= size * size) continue;
        if (q < leaves) {
          stack[top++] = 2 * node;
          stack[top++] = 2 * node + half;
        } else {
          from = (q - leaves) * RUN;
          to = Math.min(tree.x.length, from + RUN);
        }
      }
    }
    out[i] = size;
  }
  return out;
}

/** Gauss points for the bell curve over the step between two samples, which is short beside it. */
const BELL = gaussLegendre(3);

/** One half's room at its samples, and how fast it may grow along the outline, per cm. */
export interface HalfRoom {
  readonly samples: OutlineSamples;
  readonly room: Float64Array;
  readonly grade?: ((l: number) => number) | undefined;
}

/**
 * Rule 6's room at any place: the largest function under `room` that grows by at most `grade` per cm along the
 * outline, averaged over a bell curve. Both are even across the stringer, so the mirrored half carries on.
 */
export const limitOf = (
  samples: OutlineSamples,
  room: Float64Array,
  grade?: (l: number) => number,
): ((l: number) => number) => {
  const half = grown({ samples, room, grade });
  return averaged(half, half);
};

/** The same of two different halves: each carries on into the other over the stringer. */
export function limitsOf(
  left: HalfRoom,
  right: HalfRoom,
): readonly [(l: number) => number, (l: number) => number] {
  let [a, b] = [grown(left), grown(right)];
  // what one half lets the other have on the stringer. It has grown past any room long before it is round the board
  const nose = Math.min(a.room[0]!, b.room[0]!);
  const tail = Math.min(a.room[a.room.length - 1]!, b.room[b.room.length - 1]!);
  [a, b] = [a, b].map((half) => {
    const room = Float64Array.from(half.room);
    [room[0], room[room.length - 1]] = [nose, tail];
    return grown({ ...half, room });
  }) as [HalfRoom, HalfRoom];
  return [averaged(a, b), averaged(b, a)];
}

/** A half with no more room at any sample than it may have grown to from any other. */
function grown({ samples, room, grade = () => CURVES.room.grade }: HalfRoom): HalfRoom {
  const at = samples.l;
  const n = room.length;
  const g = Float64Array.from(room);
  const growth = (i: number): number => grade(0.5 * (at[i - 1]! + at[i]!)) * (at[i]! - at[i - 1]!);
  for (let i = 1; i < n; i++) g[i] = Math.min(g[i]!, g[i - 1]! + growth(i));
  for (let i = n - 2; i >= 0; i--) g[i] = Math.min(g[i]!, g[i + 1]! + growth(i + 1));
  return { samples, room: g, grade };
}

/** A half's room averaged over the bell curve, which reads `other` past the stringer. */
function averaged(half: HalfRoom, other: HalfRoom): (l: number) => number {
  const { smooth } = CURVES.room;
  const reach = CURVES_LAYOUT.bell * smooth;
  const lengthOf = ({ samples: { l } }: HalfRoom): number => l[l.length - 1]!;
  const length = lengthOf(half);
  const both = length + lengthOf(other);
  const firstFrom = (at: Float64Array, l: number): number => {
    let [a, b] = [0, at.length];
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
    const over = ({ samples: { l: at }, room: g }: HalfRoom, centre: number): void => {
      for (let j = Math.max(1, firstFrom(at, centre - reach)); j < at.length; j++) {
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
    over(half, l);
    // the other half, where the bell curve reaches over the stringer
    if (l < reach) over(other, -l);
    if (length - l < reach) over(other, both - l);
    return sum / all;
  };
}

/** A rail width asked for where there is this much room, of which it may take `share` (rule 6). */
export function narrowed(width: number, room: number, share: number = CURVES.room.share): number {
  const { soft } = CURVES.room;
  return (width ** -soft + (share * room) ** -soft) ** (-1 / soft);
}
