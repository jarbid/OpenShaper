// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Surface analysis of a render triangle mesh: discrete curvature, slope, concave
 * depth, and a mesh-validity report. Pure and framework-free; reads ONLY a
 * {@link BoardMesh} (positions + indices, plus the optional bottom classification the
 * tessellator emits for concave depth). Nothing here feeds back into geometry: the
 * fields are a derived view of the one surface definition, never a second surface.
 *
 * Formulation, continuity class, masking and failure modes: docs/design/surface-analysis.md.
 * Units: curvature in 1/cm, slope in degrees, depth in cm.
 */
import { WELD_EPS, ZERO_AREA_REL } from './analysis-tolerances';
import type { BoardMesh } from './tessellate';

export interface MeshAnalysis {
  /** Signed mean curvature H (1/cm): + convex (outward normal), − concave. */
  mean: Float32Array;
  /** Gaussian curvature K (1/cm²). */
  gaussian: Float32Array;
  /** max(|k1|, |k2|) (1/cm). */
  maxCurvature: Float32Array;
  /** Angle of the surface from horizontal, degrees (0 flat … 90 vertical). */
  slope: Float32Array;
  /** Signed height of the bottom above the tuck chord (cm); 0 off the bottom, NaN if unclassified. */
  concave: Float32Array;
  /** Median edge length (cm) of the analysed mesh — the resolution the legend warns about. */
  medianEdge: number;
}

export interface MeshValidity {
  boundaryEdges: number;
  nonManifoldEdges: number;
  inconsistentEdges: number;
  zeroAreaTriangles: number;
  /** Segment endpoints (xyz xyz …) per defect kind, ready to draw as line segments. */
  boundarySegments: Float32Array;
  nonManifoldSegments: Float32Array;
  inconsistentSegments: Float32Array;
  zeroAreaSegments: Float32Array;
}

/** Vertices welded by quantised position: `ids[v]` is the welded id of vertex v. */
interface Welded {
  ids: Int32Array;
  count: number;
  /** Position of each welded vertex (first alias). */
  pos: Float64Array;
}

const weld = (positions: Float32Array): Welded => {
  const n = positions.length / 3;
  const ids = new Int32Array(n);
  let size = 16;
  while (size < n * 2) size <<= 1;
  const table = new Int32Array(size).fill(-1);
  const qx = new Int32Array(n);
  const qy = new Int32Array(n);
  const qz = new Int32Array(n);
  const rep: number[] = [];
  const inv = 1 / WELD_EPS;
  for (let v = 0; v < n; v++) {
    const ix = Math.round(positions[v * 3]! * inv) | 0;
    const iy = Math.round(positions[v * 3 + 1]! * inv) | 0;
    const iz = Math.round(positions[v * 3 + 2]! * inv) | 0;
    qx[v] = ix;
    qy[v] = iy;
    qz[v] = iz;
    let h =
      (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & (size - 1);
    for (;;) {
      const slot = table[h]!;
      if (slot === -1) {
        table[h] = v;
        ids[v] = rep.length;
        rep.push(v);
        break;
      }
      if (qx[slot] === ix && qy[slot] === iy && qz[slot] === iz) {
        ids[v] = ids[slot]!;
        break;
      }
      h = (h + 1) & (size - 1);
    }
  }
  const pos = new Float64Array(rep.length * 3);
  for (let i = 0; i < rep.length; i++) {
    const v = rep[i]!;
    pos[i * 3] = positions[v * 3]!;
    pos[i * 3 + 1] = positions[v * 3 + 1]!;
    pos[i * 3 + 2] = positions[v * 3 + 2]!;
  }
  return { ids, count: rep.length, pos };
};

const edgeKey = (a: number, b: number, n: number): number => (a < b ? a * n + b : b * n + a);

const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = Float64Array.from(xs).sort();
  return s[s.length >> 1]!;
};

/** The median edge length (cm) of the welded mesh. */
const medianEdgeLength = (w: Welded, indices: Uint32Array): number => {
  const lens: number[] = [];
  const stride = Math.max(1, Math.floor(indices.length / 3 / 4096));
  for (let t = 0; t < indices.length; t += 3 * stride) {
    const a = w.ids[indices[t]!]!;
    const b = w.ids[indices[t + 1]!]!;
    if (a === b) continue;
    lens.push(
      Math.hypot(
        w.pos[a * 3]! - w.pos[b * 3]!,
        w.pos[a * 3 + 1]! - w.pos[b * 3 + 1]!,
        w.pos[a * 3 + 2]! - w.pos[b * 3 + 2]!,
      ),
    );
  }
  return median(lens);
};

/**
 * Discrete differential geometry on vertex one-rings.
 *
 * - Mean curvature: cotangent Laplace–Beltrami of the position over the mixed Voronoi
 *   area (Meyer et al. 2003): H·n = −Δp/2, signed against the angle-weighted outward
 *   normal, so a sphere of radius R reads +1/R.
 * - Gaussian curvature: angle deficit, K = (2π − Σθ)/A.
 * - Principal curvatures from H and K; the field reports max(|k1|, |k2|).
 *
 * Open (boundary / non-manifold) vertices and vertices touching a zero-area triangle
 * are NaN, as is anything the tessellator flagged `masked` (cap fans, cutout walls).
 */
export function analyseMesh(mesh: BoardMesh): MeshAnalysis {
  const nv = mesh.positions.length / 3;
  const nt = mesh.indices.length / 3;
  const w = weld(mesh.positions);
  const W = w.count;
  const P = w.pos;

  const edgeLen = medianEdgeLength(w, mesh.indices);
  const zeroArea = Math.max(1e-300, ZERO_AREA_REL * edgeLen * edgeLen);

  const lap = new Float64Array(W * 3);
  const nrm = new Float64Array(W * 3);
  const angSum = new Float64Array(W);
  const area = new Float64Array(W);
  const bad = new Uint8Array(W); // 1 = open / degenerate one-ring
  const edgeUse = new Map<number, number>();

  for (let t = 0; t < nt; t++) {
    const a = w.ids[mesh.indices[t * 3]!]!;
    const b = w.ids[mesh.indices[t * 3 + 1]!]!;
    const c = w.ids[mesh.indices[t * 3 + 2]!]!;
    if (a === b || b === c || a === c) {
      // Collapsed by welding: a degenerate fan sliver. It owns no area; flag its corners.
      bad[a] = bad[b] = bad[c] = 1;
      continue;
    }
    const ids = [a, b, c];
    for (let k = 0; k < 3; k++) {
      const key = edgeKey(ids[k]!, ids[(k + 1) % 3]!, W);
      edgeUse.set(key, (edgeUse.get(key) ?? 0) + 1);
    }
    const ex = [0, 0, 0];
    const ey = [0, 0, 0];
    const ez = [0, 0, 0];
    // Edge k runs corner k -> corner k+1.
    for (let k = 0; k < 3; k++) {
      const i = ids[k]! * 3;
      const j = ids[(k + 1) % 3]! * 3;
      ex[k] = P[j]! - P[i]!;
      ey[k] = P[j + 1]! - P[i + 1]!;
      ez[k] = P[j + 2]! - P[i + 2]!;
    }
    // Face normal, unnormalised (|f| = 2 × area): e0 × e1.
    const fx = ey[0]! * ez[1]! - ez[0]! * ey[1]!;
    const fy = ez[0]! * ex[1]! - ex[0]! * ez[1]!;
    const fz = ex[0]! * ey[1]! - ey[0]! * ex[1]!;
    const twoA = Math.hypot(fx, fy, fz);
    const triArea = twoA / 2;
    if (!(triArea > zeroArea)) {
      bad[a] = bad[b] = bad[c] = 1;
      continue;
    }
    const l2 = [0, 1, 2].map((k) => ex[k]! * ex[k]! + ey[k]! * ey[k]! + ez[k]! * ez[k]!);
    // Interior angle at corner k between edge k (k→k+1) and the reversed edge k−1.
    const cot = [0, 0, 0];
    const ang = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const pk = (k + 2) % 3;
      const dx = ex[k]! * -ex[pk]! + ey[k]! * -ey[pk]! + ez[k]! * -ez[pk]!;
      cot[k] = dx / twoA; // cot = dot / |cross|
      ang[k] = Math.atan2(twoA, dx);
    }
    const obtuse = ang.some((x) => x > Math.PI / 2);
    for (let k = 0; k < 3; k++) {
      const v = ids[k]!;
      angSum[v] = angSum[v]! + ang[k]!;
      nrm[v * 3] = nrm[v * 3]! + (ang[k]! * fx) / twoA;
      nrm[v * 3 + 1] = nrm[v * 3 + 1]! + (ang[k]! * fy) / twoA;
      nrm[v * 3 + 2] = nrm[v * 3 + 2]! + (ang[k]! * fz) / twoA;
      // Mixed area share of this corner.
      let share: number;
      if (!obtuse) {
        // Voronoi: ⅛ (cot α |PR|² + cot β |PQ|²) with α,β the angles opposite the two
        // edges leaving this corner.
        const nxt = (k + 1) % 3; // corner opposite edge k+2 … see below
        const prv = (k + 2) % 3;
        // Edge k (k→k+1) is opposite corner k+2; edge k+2 (k+2→k) is opposite corner k+1.
        share = (cot[prv]! * l2[k]! + cot[nxt]! * l2[prv]!) / 8;
      } else {
        share = ang[k]! > Math.PI / 2 ? triArea / 2 : triArea / 4;
      }
      area[v] = area[v]! + share;
    }
    // Cotangent Laplacian: edge k (k→k+1) is opposite corner k+2.
    for (let k = 0; k < 3; k++) {
      const i = ids[k]!;
      const j = ids[(k + 1) % 3]!;
      const wgt = cot[(k + 2) % 3]! / 2;
      lap[i * 3] = lap[i * 3]! + wgt * (P[j * 3]! - P[i * 3]!);
      lap[i * 3 + 1] = lap[i * 3 + 1]! + wgt * (P[j * 3 + 1]! - P[i * 3 + 1]!);
      lap[i * 3 + 2] = lap[i * 3 + 2]! + wgt * (P[j * 3 + 2]! - P[i * 3 + 2]!);
      lap[j * 3] = lap[j * 3]! + wgt * (P[i * 3]! - P[j * 3]!);
      lap[j * 3 + 1] = lap[j * 3 + 1]! + wgt * (P[i * 3 + 1]! - P[j * 3 + 1]!);
      lap[j * 3 + 2] = lap[j * 3 + 2]! + wgt * (P[i * 3 + 2]! - P[j * 3 + 2]!);
    }
  }

  // Open vertices: an incident edge used by other than two triangles.
  for (const [key, uses] of edgeUse) {
    if (uses === 2) continue;
    bad[Math.floor(key / W)] = 1;
    bad[key % W] = 1;
  }

  const wMean = new Float32Array(W).fill(NaN);
  const wGauss = new Float32Array(W).fill(NaN);
  const wMax = new Float32Array(W).fill(NaN);
  const wSlope = new Float32Array(W).fill(NaN);
  for (let v = 0; v < W; v++) {
    const len = Math.hypot(nrm[v * 3]!, nrm[v * 3 + 1]!, nrm[v * 3 + 2]!);
    if (len < 1e-12) continue;
    const nx = nrm[v * 3]! / len;
    const ny = nrm[v * 3 + 1]! / len;
    const nz = nrm[v * 3 + 2]! / len;
    wSlope[v] = (Math.acos(Math.min(1, Math.abs(nz))) * 180) / Math.PI;
    const A = area[v]!;
    if (bad[v] || !(A > 0)) continue;
    const lx = lap[v * 3]! / A;
    const ly = lap[v * 3 + 1]! / A;
    const lz = lap[v * 3 + 2]! / A;
    const H = -(lx * nx + ly * ny + lz * nz) / 2;
    const K = (2 * Math.PI - angSum[v]!) / A;
    wMean[v] = H;
    wGauss[v] = K;
    wMax[v] = Math.abs(H) + Math.sqrt(Math.max(0, H * H - K));
  }

  const mean = new Float32Array(nv);
  const gaussian = new Float32Array(nv);
  const maxCurvature = new Float32Array(nv);
  const slope = new Float32Array(nv);
  const concave = new Float32Array(nv);
  const masked = mesh.masked;
  for (let v = 0; v < nv; v++) {
    const id = w.ids[v]!;
    const off = masked !== undefined && masked[v] === 1;
    mean[v] = off ? NaN : wMean[id]!;
    gaussian[v] = off ? NaN : wGauss[id]!;
    maxCurvature[v] = off ? NaN : wMax[id]!;
    slope[v] = wSlope[id]!;
    concave[v] =
      mesh.tuckZ && mesh.bottomWeight
        ? (mesh.positions[v * 3 + 2]! - mesh.tuckZ[v]!) * mesh.bottomWeight[v]!
        : NaN;
  }
  return { mean, gaussian, maxCurvature, slope, concave, medianEdge: edgeLen };
}

/**
 * Mesh validity: open boundary edges, non-manifold edges, neighbours wound against
 * each other, and zero-area triangles. Edges are matched by welded vertex position, so
 * the seam of a cutout's two half-shells is not a boundary.
 */
export function validateMesh(mesh: BoardMesh): MeshValidity {
  const nt = mesh.indices.length / 3;
  const w = weld(mesh.positions);
  const W = w.count;
  const P = w.pos;
  const edgeLen = medianEdgeLength(w, mesh.indices);
  const zeroArea = Math.max(1e-300, ZERO_AREA_REL * edgeLen * edgeLen);

  // Per undirected edge: how many triangles use it, and in which direction.
  const uses = new Map<number, { n: number; fwd: number; a: number; b: number }>();
  const zero: number[] = [];
  for (let t = 0; t < nt; t++) {
    const a = w.ids[mesh.indices[t * 3]!]!;
    const b = w.ids[mesh.indices[t * 3 + 1]!]!;
    const c = w.ids[mesh.indices[t * 3 + 2]!]!;
    let degenerate = a === b || b === c || a === c;
    if (!degenerate) {
      const ux = P[b * 3]! - P[a * 3]!;
      const uy = P[b * 3 + 1]! - P[a * 3 + 1]!;
      const uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
      const vx = P[c * 3]! - P[a * 3]!;
      const vy = P[c * 3 + 1]! - P[a * 3 + 1]!;
      const vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
      const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      degenerate = !(area > zeroArea);
    }
    if (degenerate) {
      zero.push(t);
      continue; // a degenerate triangle owns no edge of the surface
    }
    const tri = [a, b, c];
    for (let k = 0; k < 3; k++) {
      const u = tri[k]!;
      const v = tri[(k + 1) % 3]!;
      const key = edgeKey(u, v, W);
      let e = uses.get(key);
      if (!e) {
        e = { n: 0, fwd: 0, a: Math.min(u, v), b: Math.max(u, v) };
        uses.set(key, e);
      }
      e.n++;
      if (u < v) e.fwd++;
    }
  }

  const boundary: number[] = [];
  const nonManifold: number[] = [];
  const inconsistent: number[] = [];
  const seg = (out: number[], a: number, b: number): void => {
    out.push(P[a * 3]!, P[a * 3 + 1]!, P[a * 3 + 2]!, P[b * 3]!, P[b * 3 + 1]!, P[b * 3 + 2]!);
  };
  for (const e of uses.values()) {
    if (e.n === 1) seg(boundary, e.a, e.b);
    else if (e.n > 2) seg(nonManifold, e.a, e.b);
    else if (e.fwd !== 1) seg(inconsistent, e.a, e.b); // two triangles, same direction
  }
  const zeroSeg: number[] = [];
  for (const t of zero) {
    for (let k = 0; k < 3; k++) {
      const a = mesh.indices[t * 3 + k]!;
      const b = mesh.indices[t * 3 + ((k + 1) % 3)]!;
      zeroSeg.push(
        mesh.positions[a * 3]!,
        mesh.positions[a * 3 + 1]!,
        mesh.positions[a * 3 + 2]!,
        mesh.positions[b * 3]!,
        mesh.positions[b * 3 + 1]!,
        mesh.positions[b * 3 + 2]!,
      );
    }
  }
  return {
    boundaryEdges: boundary.length / 6,
    nonManifoldEdges: nonManifold.length / 6,
    inconsistentEdges: inconsistent.length / 6,
    zeroAreaTriangles: zero.length,
    boundarySegments: new Float32Array(boundary),
    nonManifoldSegments: new Float32Array(nonManifold),
    inconsistentSegments: new Float32Array(inconsistent),
    zeroAreaSegments: new Float32Array(zeroSeg),
  };
}
