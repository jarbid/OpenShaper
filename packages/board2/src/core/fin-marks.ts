// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A fin box as a finished board shows it, for the 3D view only: its mouth as a flat face lying on the bottom, and its
 * slots as faces a hair proud of that. Each is a strip of triangles from one end to the other, its vertices read off the
 * bottom, so it follows rocker, vee and concave. A face ends where the bottom does, on a box that hangs over an edge.
 */
import { BOX_MARK } from '../clean/budget';
import type { Figure } from './fin-boxes';
import { boxOutline, type BoxPlan, type FinPlan } from './fin-plan';

/** Triangles in board cm, facing down and out of the bottom. */
export interface MarkMesh {
  readonly positions: number[];
  readonly indices: number[];
}

type Vec3 = readonly [number, number, number];

/** Places across a strip: its two sides and its middle. */
const ACROSS = [-1, 0, 1];

/**
 * Adds to `mesh` the face of a figure, `along` cm in front of the middle of a box, `lift` cm under the bottom `zAt`
 * gives, which is `undefined` where there is none.
 */
export function addMark(
  mesh: MarkMesh,
  figure: Figure,
  along: number,
  box: Pick<BoxPlan, 'x' | 'y'>,
  plan: Pick<FinPlan, 'back' | 'front'>,
  zAt: (x: number, y: number) => number | undefined,
  lift: number,
): void {
  // the outline on its own, along x: it is the same on both sides of that
  const own = boxOutline(figure, { x: 0, y: 0 }, { back: [0, 0], front: [1, 0] }, BOX_MARK);
  /** Half the width there. */
  const half = (a: number): number =>
    own.reduce((most, [x0, y0], i) => {
      const [x1, y1] = own[(i + 1) % own.length]!;
      if ((x0 - a) * (x1 - a) > 0) return most;
      const y =
        x1 === x0 ? Math.max(Math.abs(y0), Math.abs(y1)) : y0 + ((a - x0) / (x1 - x0)) * (y1 - y0);
      return Math.max(most, Math.abs(y));
    }, 0);
  const stations = [...new Set(own.map(([x]) => x))].sort((a, b) => a - b);
  const size = Math.hypot(plan.front[0] - plan.back[0], plan.front[1] - plan.back[1]);
  const [dx, dy] = [(plan.front[0] - plan.back[0]) / size, (plan.front[1] - plan.back[1]) / size];
  /** Every vertex of the strip, `ACROSS` to a station: none where there is no bottom. */
  const at = stations.flatMap((a) => {
    const w = half(a);
    return ACROSS.map((side): Vec3 | undefined => {
      const x = box.x + (along + a) * dx - side * w * dy;
      const y = box.y + (along + a) * dy + side * w * dx;
      const z = zAt(x, y);
      return z === undefined ? undefined : [x, y, z - lift];
    });
  });
  const made = new Map<number, number>();
  const put = (k: number): number => {
    const known = made.get(k);
    if (known !== undefined) return known;
    const next = mesh.positions.length / 3;
    mesh.positions.push(...at[k]!);
    made.set(k, next);
    return next;
  };
  const n = ACROSS.length;
  for (let i = 0; i + 1 < stations.length; i++)
    for (let j = 0; j + 1 < n; j++) {
      const k = i * n + j;
      for (const triangle of [
        [k, k + 1, k + n + 1],
        [k, k + n + 1, k + n],
      ])
        if (triangle.every((q) => at[q])) mesh.indices.push(...triangle.map(put));
    }
}
