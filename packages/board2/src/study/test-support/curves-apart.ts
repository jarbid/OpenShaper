// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: how far two boards are from each other, over the plus half, by area (docs/design/core-design.md,
 * 3.4). Each is measured from its own points to the other's triangles, so neither can hide what the other lacks.
 */
import { createScratch, surfaceEvalGridInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import type { RingAndPanels } from '../../clean/finish';
import type { RailsMesh } from '../../trim/native';
import { FACE } from '../../trim/solid';
import { triangleIndex } from '../../convert/distance';

export type Region = 'all' | 'deck' | 'bottom' | 'rail' | 'ends';
const PARTS = ['deck', 'bottom', 'rail'] as const;

/** A board's plus half: triangles, which part each point is on, and the area each stands for. */
export interface Half {
  readonly positions: Float64Array;
  readonly indices: readonly number[];
  readonly part: readonly number[];
  readonly area: Float64Array;
}

function half(positions: Float64Array, indices: readonly number[], part: readonly number[]): Half {
  const area = new Float64Array(part.length);
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    const side = (p: number) =>
      [0, 1, 2].map((k) => positions[3 * p + k]! - positions[3 * a + k]!) as [
        number,
        number,
        number,
      ];
    const [u, v] = [side(b), side(c)];
    const size = Math.hypot(
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    );
    for (const p of [a, b, c]) area[p]! += size / 6;
  }
  return { positions, indices, part, area };
}

/** Every knot of a direction in `[from, to]`, and even steps of at most `step` cm between, the whole being `size` cm. */
function stepsOf(
  knots: Iterable<number>,
  [from, to]: readonly [number, number],
  size: number,
  step: number,
): Float64Array {
  const at = [from, ...[...new Set(knots)].filter((q) => q > from && q < to), to];
  const out = at.slice(1).flatMap((b, i) => {
    const a = at[i]!;
    const n = Math.max(1, Math.ceil(((b - a) * size) / step));
    return Array.from({ length: n }, (_, q) => a + ((b - a) * q) / n);
  });
  return Float64Array.from([...out, to]);
}

/** The plus half of a surface, its points on the surface itself, at most about `step` cm apart. `outline`: its half outline's length, cm. */
export function halfOf({ ring, deck, bottom }: RingAndPanels, outline: number, step = 0.5): Half {
  const positions: number[] = [];
  const part: number[] = [];
  const indices: number[] = [];
  const sc = createScratch({ maxDegree: 3, maxDerivs: 0 });
  const add = (s: NurbsSurface, us: Float64Array, vs: Float64Array, which: number): void => {
    const grid = new Float64Array(3 * us.length * vs.length);
    surfaceEvalGridInto(s, us, vs, 0, grid, sc);
    const base = part.length;
    for (const q of grid) positions.push(q);
    for (let i = 0; i < us.length * vs.length; i++) part.push(which);
    for (let i = 0; i + 1 < us.length; i++)
      for (let j = 0; j + 1 < vs.length; j++) {
        const a = base + i * vs.length + j;
        const b = a + vs.length;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
  };
  const along = (s: NurbsSurface): Float64Array => stepsOf(s.u.knots, s.u.domain, outline, step);
  add(
    ring.band,
    along(ring.band),
    Float64Array.from({ length: 49 }, (_, i) => 1 + i / 24),
    2,
  );
  for (const [which, { surface }] of [deck, bottom].entries())
    add(surface, along(surface), stepsOf(surface.v.knots, [0, 0.5], 60, step), which);
  return half(Float64Array.from(positions), indices, part);
}

/** The plus half of the mesh the app draws today: every triangle with a corner on that side. */
export function halfOfMesh({ positions, indices, face }: RailsMesh): Half {
  const kept = new Map<number, number>();
  const out: number[] = [];
  const part: number[] = [];
  const triangles: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    if (!corners.some((p) => positions[3 * p + 1]! >= 0)) continue;
    for (const p of corners) {
      if (!kept.has(p)) {
        kept.set(p, kept.size);
        out.push(positions[3 * p]!, positions[3 * p + 1]!, positions[3 * p + 2]!);
        part.push(face[p] === FACE.deck ? 0 : face[p] === FACE.bottom ? 1 : 2);
      }
      triangles.push(kept.get(p)!);
    }
  }
  return half(Float64Array.from(out), triangles, part);
}

/** Distances in cm: the farthest, what 95% of the area is within, and half of it. */
export interface Apart {
  readonly most: number;
  readonly p95: number;
  readonly half: number;
}

/** `a`'s distance from `b`, all over and by region. The ends are the last 5 cm at each. At most about `places` places are read. */
export function apart(a: Half, b: Half, length: number, places = 9000): Record<Region, Apart> {
  const index = triangleIndex(b.positions, b.indices, 0.7);
  const read: Record<Region, [far: number, area: number][]> = {
    all: [],
    deck: [],
    bottom: [],
    rail: [],
    ends: [],
  };
  const every = Math.max(1, Math.floor(a.part.length / places)) | 1;
  for (let i = 0; i < a.part.length; i += every) {
    const [x, y, z] = [0, 1, 2].map((k) => a.positions[3 * i + k]!) as [number, number, number];
    if (y < 0) continue;
    const one: [number, number] = [index.distance(x, y, z, 1), a.area[i]!];
    read.all.push(one);
    read[PARTS[a.part[i]!]!].push(one);
    if (x < 5 || x > length - 5) read.ends.push(one);
  }
  const within = (v: [number, number][]): Apart => {
    v.sort((p, q) => p[0] - q[0]);
    const whole = v.reduce((s, [, size]) => s + size, 0);
    const upTo = (share: number): number => {
      let s = 0;
      return v.find(([, size]) => (s += size) >= share * whole)?.[0] ?? v.at(-1)![0];
    };
    return { most: v.at(-1)![0], p95: upTo(0.95), half: upTo(0.5) };
  };
  return {
    all: within(read.all),
    deck: within(read.deck),
    bottom: within(read.bottom),
    rail: within(read.rail),
    ends: within(read.ends),
  };
}
