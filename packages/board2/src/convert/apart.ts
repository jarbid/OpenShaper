// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * How far two boards are from each other over their left halves, by area (docs/design/old-boards.md, 5). Each is measured
 * from its own points to the other's triangles, so neither can hide what the other lacks.
 */
import { CONVERSION } from '../clean/budget';
import { triangleIndex } from './distance';
import type { ConversionReport, Part } from './report';

/** The left half of a board's surface: triangles, which part each point is on, and the area each stands for. */
export interface Half {
  readonly positions: Float64Array;
  readonly indices: readonly number[];
  readonly part: readonly Part[];
  readonly area: Float64Array;
}

/** The left half of a mesh: every triangle that reaches into that side. */
export function leftHalf(
  mesh: { readonly positions: ArrayLike<number>; readonly indices: ArrayLike<number> },
  partOf: (point: number) => Part,
): Half {
  const { positions: p, indices } = mesh;
  const kept = new Map<number, number>();
  const triangles: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    if (!corners.some((c) => p[3 * c + 1]! > 0)) continue;
    for (const c of corners) {
      if (!kept.has(c)) kept.set(c, kept.size);
      triangles.push(kept.get(c)!);
    }
  }
  const points = [...kept.keys()];
  const positions = Float64Array.from(
    points.flatMap((c) => [p[3 * c]!, p[3 * c + 1]!, p[3 * c + 2]!]),
  );
  const area = new Float64Array(points.length);
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [3 * triangles[t]!, 3 * triangles[t + 1]!, 3 * triangles[t + 2]!];
    const [ux, uy, uz] = [0, 1, 2].map((k) => positions[b + k]! - positions[a + k]!) as [
      number,
      number,
      number,
    ];
    const [vx, vy, vz] = [0, 1, 2].map((k) => positions[c + k]! - positions[a + k]!) as [
      number,
      number,
      number,
    ];
    const size = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    for (const q of [a, b, c]) area[q / 3]! += size / 6;
  }
  return { positions, indices: triangles, part: points.map(partOf), area };
}

/** A mesh as a mirror shows it, its right side on the left. */
export const mirrored = <T extends { readonly positions: Float32Array }>(mesh: T): T => ({
  ...mesh,
  positions: mesh.positions.map((v, i) => (i % 3 === 1 ? -v : v)),
});

/** The volume of the whole board, cm³: twice what lies between each triangle and the stringer. */
export function volumeOf({ positions: p, indices }: Half): number {
  let sum = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [3 * indices[t]!, 3 * indices[t + 1]!, 3 * indices[t + 2]!];
    // its shadow on the stringer's plane, twice, with the side it faces
    const shadow =
      (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!);
    sum += (shadow * (p[a + 1]! + p[b + 1]! + p[c + 1]!)) / 6;
  }
  return Math.abs(2 * sum);
}

/** How far one is from the other. */
interface Apart extends Pick<ConversionReport, 'most' | 'typical'> {
  /** What 95% of the deck is within. */
  readonly deck: number;
}

/** What 95% of some places is within, the nearest place first. */
function within(read: readonly { readonly cm: number; readonly area: number }[]): number {
  const all = read.reduce((sum, { area }) => sum + area, 0);
  let sum = 0;
  return read.find(({ area }) => (sum += area) >= 0.95 * all)?.cm ?? 0;
}

function from(a: Half, b: Half): Apart {
  const { cell, reach, places } = CONVERSION.measure;
  const index = triangleIndex(b.positions, b.indices, cell);
  // an odd step, so that it does not stay on one row of a grid
  const every = Math.floor(a.part.length / places) | 1;
  const read: { cm: number; at: number; area: number }[] = [];
  for (let i = 0; i < a.part.length; i += every) {
    const [x, y, z] = [a.positions[3 * i]!, a.positions[3 * i + 1]!, a.positions[3 * i + 2]!];
    if (y >= 0) read.push({ cm: index.distance(x, y, z, reach), at: i, area: a.area[i]! });
  }
  read.sort((p, q) => p.cm - q.cm);
  const far = read.at(-1)!;
  return {
    most: { cm: far.cm, x: a.positions[3 * far.at]!, part: a.part[far.at]! },
    typical: within(read),
    deck: within(read.filter(({ at }) => a.part[at] === 'deck')),
  };
}

/** The larger of each number. */
export const farther = (a: Apart, b: Apart): Apart => ({
  most: a.most.cm >= b.most.cm ? a.most : b.most,
  typical: Math.max(a.typical, b.typical),
  deck: Math.max(a.deck, b.deck),
});

/** How far two boards are apart, both ways. */
export const apart = (a: Half, b: Half): Apart => farther(from(a, b), from(b, a));
