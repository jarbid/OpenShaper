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
  const ids = w.ids;
  const idx = mesh.indices;

  const edgeLen = medianEdgeLength(w, idx);
  const zeroArea = Math.max(1e-300, ZERO_AREA_REL * edgeLen * edgeLen);

  const lap = new Float64Array(W * 3);
  const nrm = new Float64Array(W * 3);
  const angSum = new Float64Array(W);
  const area = new Float64Array(W);
  const bad = new Uint8Array(W); // 1 = open / mis-wound / degenerate one-ring
  // A closed, consistently wound one-ring uses every neighbour once as "next" and once
  // as "previous", so these hashed sums cancel to exactly 0 (mod 2^32). A boundary,
  // non-manifold or mis-wound vertex leaves a remainder — no edge table needed.
  const ringSum = new Int32Array(W);
  const hash = (v: number): number => Math.imul(v + 1, 0x9e3779b1) ^ (v << 7);

  for (let t = 0; t < nt; t++) {
    const a = ids[idx[t * 3]!]!;
    const b = ids[idx[t * 3 + 1]!]!;
    const c = ids[idx[t * 3 + 2]!]!;
    if (a === b || b === c || a === c) {
      // Collapsed by welding: a degenerate fan sliver. It owns no area; flag its corners.
      bad[a] = bad[b] = bad[c] = 1;
      continue;
    }
    const ax = P[a * 3]!;
    const ay = P[a * 3 + 1]!;
    const az = P[a * 3 + 2]!;
    const bx = P[b * 3]!;
    const by = P[b * 3 + 1]!;
    const bz = P[b * 3 + 2]!;
    const cx = P[c * 3]!;
    const cy = P[c * 3 + 1]!;
    const cz = P[c * 3 + 2]!;
    // Edges: e0 = a→b, e1 = b→c, e2 = c→a.
    const e0x = bx - ax;
    const e0y = by - ay;
    const e0z = bz - az;
    const e1x = cx - bx;
    const e1y = cy - by;
    const e1z = cz - bz;
    const e2x = ax - cx;
    const e2y = ay - cy;
    const e2z = az - cz;
    // Face normal, unnormalised (|f| = 2 × area): e0 × e1.
    const fx = e0y * e1z - e0z * e1y;
    const fy = e0z * e1x - e0x * e1z;
    const fz = e0x * e1y - e0y * e1x;
    const twoA = Math.sqrt(fx * fx + fy * fy + fz * fz);
    const triArea = twoA / 2;
    if (!(triArea > zeroArea)) {
      bad[a] = bad[b] = bad[c] = 1;
      continue;
    }
    const ha = hash(a);
    const hb = hash(b);
    const hc = hash(c);
    // At a: next = b, prev = c; at b: next = c, prev = a; at c: next = a, prev = b.
    ringSum[a] = (ringSum[a]! + hb - hc) | 0;
    ringSum[b] = (ringSum[b]! + hc - ha) | 0;
    ringSum[c] = (ringSum[c]! + ha - hb) | 0;

    const l0 = e0x * e0x + e0y * e0y + e0z * e0z;
    const l1 = e1x * e1x + e1y * e1y + e1z * e1z;
    const l2 = e2x * e2x + e2y * e2y + e2z * e2z;
    // Interior angle at each corner: dot of the two edges leaving it, over |cross| = 2A.
    const dA = -(e0x * e2x + e0y * e2y + e0z * e2z); // at a: (b−a)·(c−a)
    const dB = -(e1x * e0x + e1y * e0y + e1z * e0z); // at b
    const dC = -(e2x * e1x + e2y * e1y + e2z * e1z); // at c
    const cotA = dA / twoA;
    const cotB = dB / twoA;
    const cotC = dC / twoA;
    const angA = Math.atan2(twoA, dA);
    const angB = Math.atan2(twoA, dB);
    const angC = Math.atan2(twoA, dC);
    const obtuse = dA < 0 || dB < 0 || dC < 0;

    angSum[a] = angSum[a]! + angA;
    angSum[b] = angSum[b]! + angB;
    angSum[c] = angSum[c]! + angC;
    const inv = 1 / twoA;
    const nx = fx * inv;
    const ny = fy * inv;
    const nz = fz * inv;
    nrm[a * 3] = nrm[a * 3]! + angA * nx;
    nrm[a * 3 + 1] = nrm[a * 3 + 1]! + angA * ny;
    nrm[a * 3 + 2] = nrm[a * 3 + 2]! + angA * nz;
    nrm[b * 3] = nrm[b * 3]! + angB * nx;
    nrm[b * 3 + 1] = nrm[b * 3 + 1]! + angB * ny;
    nrm[b * 3 + 2] = nrm[b * 3 + 2]! + angB * nz;
    nrm[c * 3] = nrm[c * 3]! + angC * nx;
    nrm[c * 3 + 1] = nrm[c * 3 + 1]! + angC * ny;
    nrm[c * 3 + 2] = nrm[c * 3 + 2]! + angC * nz;

    // Mixed Voronoi area (Meyer 2003). At corner P with neighbours Q, R:
    // ⅛ (|PR|² cot Q + |PQ|² cot R); obtuse triangles split ½ / ¼ / ¼ of the area.
    if (!obtuse) {
      area[a] = area[a]! + (l2 * cotB + l0 * cotC) / 8;
      area[b] = area[b]! + (l0 * cotC + l1 * cotA) / 8;
      area[c] = area[c]! + (l1 * cotA + l2 * cotB) / 8;
    } else {
      area[a] = area[a]! + (dA < 0 ? triArea / 2 : triArea / 4);
      area[b] = area[b]! + (dB < 0 ? triArea / 2 : triArea / 4);
      area[c] = area[c]! + (dC < 0 ? triArea / 2 : triArea / 4);
    }

    // Cotangent Laplacian: edge a→b is opposite c, b→c opposite a, c→a opposite b.
    const wab = cotC / 2;
    const wbc = cotA / 2;
    const wca = cotB / 2;
    lap[a * 3] = lap[a * 3]! + wab * e0x - wca * e2x;
    lap[a * 3 + 1] = lap[a * 3 + 1]! + wab * e0y - wca * e2y;
    lap[a * 3 + 2] = lap[a * 3 + 2]! + wab * e0z - wca * e2z;
    lap[b * 3] = lap[b * 3]! - wab * e0x + wbc * e1x;
    lap[b * 3 + 1] = lap[b * 3 + 1]! - wab * e0y + wbc * e1y;
    lap[b * 3 + 2] = lap[b * 3 + 2]! - wab * e0z + wbc * e1z;
    lap[c * 3] = lap[c * 3]! - wbc * e1x + wca * e2x;
    lap[c * 3 + 1] = lap[c * 3 + 1]! - wbc * e1y + wca * e2y;
    lap[c * 3 + 2] = lap[c * 3 + 2]! - wbc * e1z + wca * e2z;
  }
  for (let v = 0; v < W; v++) if (ringSum[v] !== 0) bad[v] = 1;

  const wMean = new Float32Array(W).fill(NaN);
  const wGauss = new Float32Array(W).fill(NaN);
  const wMax = new Float32Array(W).fill(NaN);
  const wSlope = new Float32Array(W).fill(NaN);
  for (let v = 0; v < W; v++) {
    const len = Math.sqrt(nrm[v * 3]! ** 2 + nrm[v * 3 + 1]! ** 2 + nrm[v * 3 + 2]! ** 2);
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
    const id = ids[v]!;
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
  const ids = w.ids;
  const edgeLen = medianEdgeLength(w, mesh.indices);
  const zeroArea = Math.max(1e-300, ZERO_AREA_REL * edgeLen * edgeLen);

  // One entry per triangle edge: key = (lo·W + hi)·2 + (travelled lo→hi ? 1 : 0).
  // Sorting groups the uses of an edge; a run of 1 is a boundary, more than 2 is
  // non-manifold, and two uses in the same direction are mis-wound.
  const entries = new Float64Array(nt * 3);
  let n = 0;
  const zero: number[] = [];
  for (let t = 0; t < nt; t++) {
    const a = ids[mesh.indices[t * 3]!]!;
    const b = ids[mesh.indices[t * 3 + 1]!]!;
    const c = ids[mesh.indices[t * 3 + 2]!]!;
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
    const put = (u: number, v: number): void => {
      entries[n++] = (u < v ? u * W + v : v * W + u) * 2 + (u < v ? 1 : 0);
    };
    put(a, b);
    put(b, c);
    put(c, a);
  }
  const sorted = entries.subarray(0, n).sort();

  const boundary: number[] = [];
  const nonManifold: number[] = [];
  const inconsistent: number[] = [];
  const seg = (out: number[], key: number): void => {
    const lo = Math.floor(key / W);
    const hi = key - lo * W;
    out.push(
      P[lo * 3]!,
      P[lo * 3 + 1]!,
      P[lo * 3 + 2]!,
      P[hi * 3]!,
      P[hi * 3 + 1]!,
      P[hi * 3 + 2]!,
    );
  };
  for (let i = 0; i < n; ) {
    const key = Math.floor(sorted[i]! / 2);
    let uses = 0;
    let fwd = 0;
    while (i < n && Math.floor(sorted[i]! / 2) === key) {
      uses++;
      if (sorted[i]! % 2 === 1) fwd++;
      i++;
    }
    if (uses === 1) seg(boundary, key);
    else if (uses > 2) seg(nonManifold, key);
    else if (fwd !== 1) seg(inconsistent, key); // two triangles, same direction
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
