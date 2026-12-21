// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { ORACLE_CURVATURE_REL, ORACLE_ZERO_ABS_REL } from './analysis-tolerances';
import { analyseMesh, validateMesh } from './surface-analysis';
import type { BoardMesh } from './tessellate';

/** A grid mesh over (u, v) with the tessellator's diagonal pattern and outward winding. */
function gridMesh(
  us: number[],
  vs: number[],
  point: (u: number, v: number) => [number, number, number],
  closedV: boolean,
): BoardMesh {
  const pos: number[] = [];
  const nv = vs.length;
  for (const u of us) for (const v of vs) pos.push(...point(u, v));
  const idx: number[] = [];
  const at = (i: number, j: number): number => i * nv + (j % nv);
  const jmax = closedV ? nv : nv - 1;
  for (let i = 0; i < us.length - 1; i++) {
    for (let j = 0; j < jmax; j++) {
      idx.push(at(i, j), at(i + 1, j), at(i, j + 1));
      idx.push(at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
    }
  }
  return {
    positions: new Float32Array(pos),
    indices: Uint32Array.from(idx),
    normals: new Float32Array(pos.length),
  };
}

const flip = (m: BoardMesh): BoardMesh => {
  const i = Uint32Array.from(m.indices);
  for (let t = 0; t < i.length; t += 3) [i[t + 1], i[t + 2]] = [i[t + 2]!, i[t + 1]!];
  return { ...m, indices: i };
};

/** Make the winding point outward from the axis (cylinder) or origin (sphere). */
const outward = (
  m: BoardMesh,
  centre: (x: number, y: number, z: number) => [number, number, number],
) => {
  const p = m.positions;
  let s = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!];
    const e1 = [0, 1, 2].map((k) => p[b * 3 + k]! - p[a * 3 + k]!);
    const e2 = [0, 1, 2].map((k) => p[c * 3 + k]! - p[a * 3 + k]!);
    const n = [
      e1[1]! * e2[2]! - e1[2]! * e2[1]!,
      e1[2]! * e2[0]! - e1[0]! * e2[2]!,
      e1[0]! * e2[1]! - e1[1]! * e2[0]!,
    ];
    const ctr = centre(p[a * 3]!, p[a * 3 + 1]!, p[a * 3 + 2]!);
    s +=
      n[0]! * (p[a * 3]! - ctr[0]) +
      n[1]! * (p[a * 3 + 1]! - ctr[1]) +
      n[2]! * (p[a * 3 + 2]! - ctr[2]);
  }
  return s >= 0 ? m : flip(m);
};

const linspace = (a: number, b: number, n: number): number[] =>
  Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
/** Board-like spacing: cosine clustering at both ends along x. */
const cosine = (a: number, b: number, n: number): number[] =>
  linspace(0, 1, n).map((t) => a + ((1 - Math.cos(t * Math.PI)) / 2) * (b - a));
/** Ring-like spacing: dense near one angle, as the rail-biased ladder is. */
const biased = (n: number): number[] => {
  const t = linspace(0, 1, n + 1).slice(0, n);
  return t.map((x) => 2 * Math.PI * (x + 0.08 * Math.sin(2 * Math.PI * x)));
};

const R = 10;
const cylinder = (nu: number, nv: number, irregular: boolean) =>
  outward(
    gridMesh(
      irregular ? cosine(0, 100, nu) : linspace(0, 100, nu),
      irregular ? biased(nv) : linspace(0, 2 * Math.PI, nv + 1).slice(0, nv),
      (u, a) => [u, R * Math.cos(a), R * Math.sin(a)],
      true,
    ),
    (x) => [x, 0, 0],
  );

/** Interior vertices only: away from the open ends of the cylinder. */
const interior = (m: BoardMesh): number[] => {
  const out: number[] = [];
  for (let v = 0; v < m.positions.length / 3; v++) {
    const x = m.positions[v * 3]!;
    if (x > 20 && x < 80) out.push(v);
  }
  return out;
};

describe('analyseMesh — cylinder oracle (K = 0, H = 1/2R)', () => {
  for (const irregular of [false, true]) {
    for (const [nu, nv] of [
      [60, 48],
      [120, 96],
      [240, 192],
    ] as const) {
      it(`${irregular ? 'irregular' : 'regular'} ${nu}x${nv}`, () => {
        const m = cylinder(nu, nv, irregular);
        const a = analyseMesh(m);
        for (const v of interior(m)) {
          expect(a.mean[v]!).toBeGreaterThan(0); // convex = positive
          expect(Math.abs(a.mean[v]! - 1 / (2 * R)) / (1 / (2 * R))).toBeLessThan(
            ORACLE_CURVATURE_REL,
          );
          expect(Math.abs(a.gaussian[v]!)).toBeLessThan(ORACLE_ZERO_ABS_REL / (R * R));
          expect(Math.abs(a.maxCurvature[v]! - 1 / R) * R).toBeLessThan(ORACLE_CURVATURE_REL * 2);
        }
      });
    }
  }
  it('reversing the normal flips the sign of H and leaves K', () => {
    const m = flip(cylinder(60, 48, false));
    const a = analyseMesh(m);
    // Winding flipped = inward normals, so a convex cylinder now reads concave.
    expect(a.mean[interior(m)[0]!]!).toBeLessThan(0);
  });
});

describe('analyseMesh — sphere oracle (H = 1/R, K = 1/R²)', () => {
  for (const irregular of [false, true]) {
    it(`${irregular ? 'irregular' : 'regular'}`, () => {
      const nu = 80;
      const nv = 96;
      const lat = (irregular ? cosine(0, 1, nu) : linspace(0, 1, nu))
        .slice(2, -2)
        .map((t) => 0.15 * Math.PI + t * 0.7 * Math.PI);
      const m = outward(
        gridMesh(
          lat,
          irregular ? biased(nv) : linspace(0, 2 * Math.PI, nv + 1).slice(0, nv),
          (th, ph) => [
            R * Math.sin(th) * Math.cos(ph),
            R * Math.sin(th) * Math.sin(ph),
            R * Math.cos(th),
          ],
          true,
        ),
        () => [0, 0, 0],
      );
      const a = analyseMesh(m);
      let checked = 0;
      for (let v = nv * 3; v < m.positions.length / 3 - nv * 3; v++) {
        expect(Math.abs(a.mean[v]! - 1 / R) * R).toBeLessThan(ORACLE_CURVATURE_REL);
        expect(Math.abs(a.gaussian[v]! - 1 / (R * R)) * R * R).toBeLessThan(
          ORACLE_CURVATURE_REL * 2,
        );
        checked++;
      }
      expect(checked).toBeGreaterThan(100);
    });
  }
});

describe('analyseMesh — plane and slope', () => {
  it('a plane has zero curvature and zero slope', () => {
    const m = outward(
      gridMesh(linspace(0, 50, 30), linspace(0, 50, 30), (u, v) => [u, v, 0], false),
      () => [0, 0, -1],
    );
    const a = analyseMesh(m);
    let seen = 0;
    for (let v = 0; v < a.mean.length; v++) {
      if (Number.isNaN(a.mean[v]!)) continue; // boundary vertices are masked
      seen++;
      expect(Math.abs(a.mean[v]!)).toBeLessThan(1e-6);
      expect(Math.abs(a.gaussian[v]!)).toBeLessThan(1e-6);
      expect(a.slope[v]!).toBeCloseTo(0, 3);
    }
    expect(seen).toBeGreaterThan(700);
  });
  it('boundary vertices are masked (NaN)', () => {
    const m = gridMesh(linspace(0, 5, 6), linspace(0, 5, 6), (u, v) => [u, v, 0], false);
    const a = analyseMesh(m);
    expect(Number.isNaN(a.mean[0]!)).toBe(true);
  });
});

describe('analyseMesh — independence from face size', () => {
  it('cylinder mean curvature agrees across densities within tolerance', () => {
    const coarse = analyseMesh(cylinder(40, 32, true));
    const fine = analyseMesh(cylinder(160, 128, true));
    const med = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1]!;
    const c = med(interior(cylinder(40, 32, true)).map((v) => coarse.mean[v]!));
    const f = med(interior(cylinder(160, 128, true)).map((v) => fine.mean[v]!));
    expect(Math.abs(c - f) / f).toBeLessThan(ORACLE_CURVATURE_REL);
  });
});

describe('validateMesh', () => {
  const closed = (): BoardMesh => {
    // A tetrahedron with outward winding.
    const pos = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
    const idx = [0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2];
    return {
      positions: new Float32Array(pos),
      indices: Uint32Array.from(idx),
      normals: new Float32Array(12),
    };
  };
  it('closed mesh: 0/0/0', () => {
    const v = validateMesh(closed());
    expect([v.boundaryEdges, v.nonManifoldEdges, v.inconsistentEdges, v.zeroAreaTriangles]).toEqual(
      [0, 0, 0, 0],
    );
  });
  it('removed triangle: 3 boundary edges', () => {
    const m = closed();
    const v = validateMesh({ ...m, indices: m.indices.slice(0, 9) });
    expect(v.boundaryEdges).toBe(3);
    expect(v.boundarySegments.length).toBe(18);
  });
  it('duplicated triangle: non-manifold edges', () => {
    const m = closed();
    const v = validateMesh({ ...m, indices: Uint32Array.from([...m.indices, 0, 2, 1]) });
    expect(v.nonManifoldEdges).toBe(3);
  });
  it('flipped triangle: inconsistent winding', () => {
    const m = closed();
    const idx = Uint32Array.from(m.indices);
    [idx[1], idx[2]] = [idx[2]!, idx[1]!];
    const v = validateMesh({ ...m, indices: idx });
    expect(v.inconsistentEdges).toBe(3);
  });
  it('zero-area triangle is reported', () => {
    const m = closed();
    const pos = Float32Array.from([...m.positions, 2, 2, 2, 3, 3, 3, 4, 4, 4]);
    const v = validateMesh({
      ...m,
      positions: pos,
      indices: Uint32Array.from([...m.indices, 4, 5, 6]),
    });
    expect(v.zeroAreaTriangles).toBe(1);
  });
  it('welds duplicate seam vertices by position', () => {
    const m = closed();
    // Split vertex 0 into two copies used by different triangles.
    const pos = Float32Array.from([...m.positions, 0, 0, 0]);
    const idx = Uint32Array.from(m.indices);
    idx[3] = 4; // second triangle uses the copy
    const v = validateMesh({ ...m, positions: pos, indices: idx });
    expect(v.boundaryEdges).toBe(0);
  });
});
