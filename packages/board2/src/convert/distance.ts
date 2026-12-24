// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the distance from a point to a triangle mesh, through a uniform grid of cells.
 *
 * Each triangle is listed in every cell its bounding box touches. A query searches rings of
 * cells of growing radius round the point's cell and stops once the best distance found is no
 * larger than the distance to the next ring, so the answer is the exact nearest distance to
 * the triangles (within `maxDistance`; farther reads as `Infinity`).
 */

/** The closest point of triangle `abc` to `p` (Ericson, Real-Time Collision Detection, 5.1.5), as a squared distance. */
function triangleDistance2(
  px: number,
  py: number,
  pz: number,
  t: ArrayLike<number>,
  a: number,
  b: number,
  c: number,
): number {
  const ax = t[a]!;
  const ay = t[a + 1]!;
  const az = t[a + 2]!;
  const abx = t[b]! - ax;
  const aby = t[b + 1]! - ay;
  const abz = t[b + 2]! - az;
  const acx = t[c]! - ax;
  const acy = t[c + 1]! - ay;
  const acz = t[c + 2]! - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  const out = (qx: number, qy: number, qz: number): number =>
    (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
  if (d1 <= 0 && d2 <= 0) return out(ax, ay, az);
  const bpx = px - t[b]!;
  const bpy = py - t[b + 1]!;
  const bpz = pz - t[b + 2]!;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return out(t[b]!, t[b + 1]!, t[b + 2]!);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return out(ax + v * abx, ay + v * aby, az + v * abz);
  }
  const cpx = px - t[c]!;
  const cpy = py - t[c + 1]!;
  const cpz = pz - t[c + 2]!;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return out(t[c]!, t[c + 1]!, t[c + 2]!);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return out(ax + w * acx, ay + w * acy, az + w * acz);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return out(
      t[b]! + w * (t[c]! - t[b]!),
      t[b + 1]! + w * (t[c + 1]! - t[b + 1]!),
      t[b + 2]! + w * (t[c + 2]! - t[b + 2]!),
    );
  }
  const den = 1 / (va + vb + vc);
  const v = vb * den;
  const w = vc * den;
  return out(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}

export interface TriangleIndex {
  /** Distance from `(x, y, z)` to the nearest triangle, or `Infinity` beyond `maxDistance`. */
  distance(x: number, y: number, z: number, maxDistance: number): number;
}

/** An index over the triangles `indices` of `positions` (xyz per vertex), with cubic cells of side `cell`. */
export function triangleIndex(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
  cell: number,
): TriangleIndex {
  let x0 = Infinity;
  let y0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    x0 = Math.min(x0, positions[i]!);
    y0 = Math.min(y0, positions[i + 1]!);
    z0 = Math.min(z0, positions[i + 2]!);
    x1 = Math.max(x1, positions[i]!);
    y1 = Math.max(y1, positions[i + 1]!);
    z1 = Math.max(z1, positions[i + 2]!);
  }
  const nx = Math.max(1, Math.ceil((x1 - x0) / cell) + 1);
  const ny = Math.max(1, Math.ceil((y1 - y0) / cell) + 1);
  const nz = Math.max(1, Math.ceil((z1 - z0) / cell) + 1);
  const cellOf = (v: number, lo: number, n: number): number =>
    Math.min(n - 1, Math.max(0, Math.floor((v - lo) / cell)));
  const buckets = new Map<number, number[]>();
  const nt = indices.length / 3;
  for (let k = 0; k < nt; k++) {
    const a = 3 * indices[3 * k]!;
    const b = 3 * indices[3 * k + 1]!;
    const c = 3 * indices[3 * k + 2]!;
    const lo = [0, 1, 2].map((d) =>
      Math.min(positions[a + d]!, positions[b + d]!, positions[c + d]!),
    );
    const hi = [0, 1, 2].map((d) =>
      Math.max(positions[a + d]!, positions[b + d]!, positions[c + d]!),
    );
    for (let i = cellOf(lo[0]!, x0, nx); i <= cellOf(hi[0]!, x0, nx); i++) {
      for (let j = cellOf(lo[1]!, y0, ny); j <= cellOf(hi[1]!, y0, ny); j++) {
        for (let l = cellOf(lo[2]!, z0, nz); l <= cellOf(hi[2]!, z0, nz); l++) {
          const key = (i * ny + j) * nz + l;
          let list = buckets.get(key);
          if (list === undefined) buckets.set(key, (list = []));
          list.push(k);
        }
      }
    }
  }
  return {
    distance(px, py, pz, maxDistance) {
      const ci = Math.floor((px - x0) / cell);
      const cj = Math.floor((py - y0) / cell);
      const cl = Math.floor((pz - z0) / cell);
      let best = Infinity;
      const rings = Math.ceil(maxDistance / cell) + 1;
      for (let r = 0; r <= rings; r++) {
        for (let i = ci - r; i <= ci + r; i++) {
          if (i < 0 || i >= nx) continue;
          for (let j = cj - r; j <= cj + r; j++) {
            if (j < 0 || j >= ny) continue;
            for (let l = cl - r; l <= cl + r; l++) {
              if (l < 0 || l >= nz) continue;
              // only the shell of the ring is new
              if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(l - cl)) !== r) continue;
              const list = buckets.get((i * ny + j) * nz + l);
              if (list === undefined) continue;
              for (const k of list) {
                const d = triangleDistance2(
                  px,
                  py,
                  pz,
                  positions,
                  3 * indices[3 * k]!,
                  3 * indices[3 * k + 1]!,
                  3 * indices[3 * k + 2]!,
                );
                if (d < best) best = d;
              }
            }
          }
        }
        // every triangle not yet seen lies at least r cells away from the point's cell
        if (Math.sqrt(best) <= r * cell) break;
      }
      const d = Math.sqrt(best);
      return d <= maxDistance ? d : Infinity;
    },
  };
}
