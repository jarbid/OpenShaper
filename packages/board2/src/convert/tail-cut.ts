// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A cut straight down through the tail that an old board has besides its outline, as Shape3D has a swallow or a fish tail:
 * the outline goes round it, and the old surface ends on its wall (docs/design/old-boards.md, 2).
 */
import { CONVERSION, CURVES_LIMITS } from '../clean/budget';
import { valueAt } from './along';
import { leftHalf } from './apart';
import type { Half } from './apart';
import type { XY } from './old-board';

/** The edge of the cut from above, in smooth pieces from the stringer out to the tail or past it, each point farther out. */
export type CutEdge = readonly (readonly XY[])[];

/** How far along the board the cut goes at each distance from the stringer, cm. Past the tail it is less than 0. */
function depthOf(edge: CutEdge): (out: number) => number {
  const points = edge.flat();
  const [x, y] = [0, 1].map((k) => points.map((p) => p[k]!));
  return (out) => valueAt(y!, x!, Math.abs(out));
}

/**
 * An outline's pieces with the cut in them, for a tail that runs straight across. Nothing where it is no such tail, or where
 * the cut takes its corner off as well: that would make the board shorter.
 */
export function roundCut(edge: CutEdge, pieces: readonly (readonly XY[])[]): XY[][] | undefined {
  const [tail, ...rest] = pieces.map((piece) => [...piece]);
  const out = tail!.at(-1)![1];
  const across = rest.length > 0 && tail!.every(([x]) => x <= CONVERSION.same);
  const beside = Math.min(...edge.flat().map(([x, y]) => Math.hypot(x, y - out)));
  if (!across || (depthOf(edge)(out) > 0 && beside >= CURVES_LIMITS.spacing)) return undefined;
  const inside = edge
    .map((piece) => piece.filter(([x, y]) => x > 0 && y < out))
    .filter((piece) => piece.length > 0);
  const last = inside.at(-1)!;
  // what is left of the tail beside the cut, where that is more than a point
  const flat = out - last.at(-1)![1] >= CURVES_LIMITS.spacing;
  const tip: XY = [0, flat ? last.at(-1)![1] : out];
  last.push(tip);
  return [...inside, ...(flat ? [[tip, [0, out] as const]] : []), ...rest];
}

/** An old surface without what the cut takes from it, and with the cut's own wall. */
export function cutAway({ positions, indices, part }: Half, edge: CutEdge): Half {
  const depth = depthOf(edge);
  const points = Array.from({ length: part.length }, (_, p) => [
    ...positions.subarray(3 * p, 3 * p + 3),
  ]);
  const parts = [...part];
  const left = points.map(([x, y]) => x! - depth(y!));
  const add = (point: number[], of: Half['part'][number]): number => {
    parts.push(of);
    return points.push(point) - 1;
  };
  /** The place between `a` and `b` that is on the edge. */
  const between = new Map<string, number>();
  const cross = (a: number, b: number): number => {
    const key = `${Math.min(a, b)} ${Math.max(a, b)}`;
    if (!between.has(key)) {
      let [on, off] = left[a]! >= 0 ? [points[a]!, points[b]!] : [points[b]!, points[a]!];
      while (Math.hypot(...on.map((v, k) => v - off[k]!)) > CONVERSION.same) {
        const middle = on.map((v, k) => (v + off[k]!) / 2);
        if (middle[0]! >= depth(middle[1]!)) on = middle;
        else off = middle;
      }
      between.set(key, add(on, parts[a]!));
    }
    return between.get(key)!;
  };
  const triangles: number[] = [];
  const [over, under] = [new Set<number>(), new Set<number>()];
  for (let t = 0; t < indices.length; t += 3) {
    const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    const [a, b, c] = corners.map((p) => points[p]!) as [number[], number[], number[]];
    const up = (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!) > 0;
    const kept = corners.flatMap((p, k) => {
      const next = corners[(k + 1) % 3]!;
      const here = left[p]! >= 0;
      if (here === left[next]! >= 0) return here ? [p] : [];
      const on = cross(p, next);
      (up ? over : under).add(on);
      return here ? [p, on] : [on];
    });
    for (let k = 2; k < kept.length; k++) triangles.push(kept[0]!, kept[k - 1]!, kept[k]!);
  }
  // the wall, from its lower edge to its upper one
  const [upper, lower] = [over, under].map((some) =>
    [...some].map((q) => points[q]!).sort((a, b) => a[1]! - b[1]!),
  );
  const [beside, below] = [1, 2].map((k) => lower!.map((q) => q[k]!));
  const low = upper!.map(([, y]) => valueAt(beside!, below!, y!));
  const tall = Math.max(...upper!.map(([, , z], i) => z! - low[i]!));
  const rows = Math.ceil(tall / CONVERSION.measure.face);
  const columns = upper!.map(([x, y, z], i) =>
    Array.from({ length: rows + 1 }, (_, k) =>
      add([x!, y!, low[i]! + (k / rows) * (z! - low[i]!)], 'rail'),
    ),
  );
  columns.slice(1).forEach((column, i) => {
    const before = columns[i]!;
    for (let k = 1; k < column.length; k++) {
      triangles.push(before[k - 1]!, before[k]!, column[k]!);
      triangles.push(before[k - 1]!, column[k]!, column[k - 1]!);
    }
  });
  return leftHalf({ positions: points.flat(), indices: triangles }, (p) => parts[p]!);
}
