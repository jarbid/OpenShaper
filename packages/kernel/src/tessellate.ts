// SPDX-License-Identifier: GPL-3.0-or-later
import { getLength, getMaxThickness, getMaxWidth, getWidthAtPos, type BezierBoard } from './board';
import {
  MIN_DIM,
  isFinite3,
  loftPoint,
  loftRing,
  loftSection,
  ringFractions,
  ringHalf,
  type Vert3,
} from './loft';
import { classifyHalfRing } from './ring-classify';
import { CUTOUT_EPS, cachedOutlineSegments, hasTailCutout, yInOut } from './outline-cutout';

/**
 * A triangle mesh of the board surface, ready for upload to a GPU buffer.
 *
 * Coordinate convention (cm): X = length axis (tail at 0, nose at +X), Y = width (across,
 * rail-to-rail), Z = height (up). `positions` and `normals` are flat xyz triples;
 * `indices` are triangle vertex indices (3 per triangle).
 */
export interface BoardMesh {
  positions: Float32Array;
  indices: Uint32Array;
  normals: Float32Array;
  /**
   * Present only when tessellated with `classify: true` (the surface-analysis path):
   * per vertex, the height of the rail tuck at its station, the weight of the bottom
   * zone (1 on the bottom, fading to 0 past the tuck) and whether the vertex lies on
   * a singular fan / wall where curvature is meaningless (1 = mask).
   */
  tuckZ?: Float32Array;
  bottomWeight?: Float32Array;
  masked?: Uint8Array;
  /** Derived analysis results attached by the analysis worker; see surface-analysis.ts. */
  analysis?: import('./surface-analysis').MeshAnalysis;
  validity?: import('./surface-analysis').MeshValidity;
}

export interface TessellateOptions {
  /** Number of longitudinal stations sampled across the length (default 120). */
  lengthSteps?: number;
  /** Number of points around each cross-section ring (default 48). */
  ringSteps?: number;
  /**
   * Target edge length per face, in cm. When set (and explicit `lengthSteps` /
   * `ringSteps` are not), the step counts are derived from the board's dimensions
   * so faces are ~uniform regardless of board size — finer values give denser meshes.
   */
  targetFaceSize?: number;
  /** Also emit the per-vertex bottom classification (see {@link BoardMesh.tuckZ}). */
  classify?: boolean;
}

/** Per-vertex classification collected while a mesh is built (only when asked for). */
interface Meta {
  tuckZ: number[];
  weight: number[];
  mask: number[];
}
const newMeta = (): Meta => ({ tuckZ: [], weight: [], mask: [] });
const setMeta = (m: Meta | null, v: number, tuckZ: number, weight: number, mask: number): void => {
  if (!m) return;
  m.tuckZ[v] = tuckZ;
  m.weight[v] = weight;
  m.mask[v] = mask;
};
const packMeta = (mesh: BoardMesh, m: Meta | null): BoardMesh => {
  if (!m) return mesh;
  const n = mesh.positions.length / 3;
  const tuckZ = new Float32Array(n);
  const bottomWeight = new Float32Array(n);
  const masked = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    tuckZ[i] = m.tuckZ[i] ?? 0;
    bottomWeight[i] = m.weight[i] ?? 0;
    masked[i] = m.mask[i] ?? 1;
  }
  return { ...mesh, tuckZ, bottomWeight, masked };
};

const DEFAULT_LENGTH_STEPS = 120;
const DEFAULT_RING_STEPS = 48;

const MIN_LENGTH_STEPS = 8;
const MAX_LENGTH_STEPS = 1200;
const MIN_RING_STEPS = 12;
const MAX_RING_STEPS = 400;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * Derive `(lengthSteps, ringSteps)` so that each quad edge is roughly
 * `targetFaceSize` cm. The length axis is straightforward; the ring count is sized
 * from an estimate of the section perimeter (a half-ellipse from max width + max
 * thickness, doubled for the closed loop). Results are clamped to sane bounds.
 */
export const tessellationSteps = (
  board: BezierBoard,
  targetFaceSize: number,
): { lengthSteps: number; ringSteps: number } => {
  const face = Math.max(0.05, targetFaceSize);
  const length = getLength(board);
  const a = getMaxWidth(board) / 2; // semi-axis across
  const b = Math.max(getMaxThickness(board), 1e-3); // semi-axis up
  // Ramanujan's ellipse-perimeter approximation; the ring is the full closed loop.
  const perimeter = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  return {
    lengthSteps: clamp(Math.ceil(length / face), MIN_LENGTH_STEPS, MAX_LENGTH_STEPS),
    ringSteps: clamp(Math.ceil(perimeter / face), MIN_RING_STEPS, MAX_RING_STEPS),
  };
};

const addVert = (positions: number[], v: Vert3): number => {
  const index = positions.length / 3;
  positions.push(v.x, v.y, v.z);
  return index;
};

/**
 * Tessellate a board into a closed triangle mesh.
 *
 * Samples `lengthSteps` stations across (0, length), builds a `ringSteps`-point
 * cross-section ring at each, stitches adjacent rings with quads (two triangles),
 * and caps the nose/tail with fans to a tip vertex. Per-vertex normals are the
 * area-weighted average of adjacent face normals.
 *
 * Robust against null/degenerate sections (skipped) and NaN samples.
 */
export const tessellateBoard = (board: BezierBoard, opts: TessellateOptions = {}): BoardMesh => {
  // A target face size derives step counts unless explicit counts are given.
  const derived =
    opts.targetFaceSize !== undefined ? tessellationSteps(board, opts.targetFaceSize) : null;
  const lengthSteps = Math.max(
    2,
    Math.floor(opts.lengthSteps ?? derived?.lengthSteps ?? DEFAULT_LENGTH_STEPS),
  );
  const ringSteps = Math.max(
    4,
    Math.floor(opts.ringSteps ?? derived?.ringSteps ?? DEFAULT_RING_STEPS),
  );

  const length = getLength(board);
  if (!Number.isFinite(length) || length <= 0) return emptyMesh();

  // A concave tail (swallow / fish) needs the cutout-aware lofting path; a normal
  // board keeps the original single-loop path exactly (bit-identical meshes).
  if (hasTailCutout(board.outline)) {
    return tessellateCutout(board, length, lengthSteps, ringSteps, opts.classify === true);
  }
  const meta = opts.classify ? newMeta() : null;

  // How each end is closed depends on whether the board really comes to a point
  // there.
  //
  // `loftSection` floors width and thickness at MIN_DIM, so sampling a station at a
  // tip whose true width is 0 does not give a point — it gives a 5 mm ring, and the
  // band leading into it becomes a near-vertical wall that shades badly. But an end
  // with real width (a squash or round tail) is the opposite case: fanning it to a
  // single off-plane apex, as this used to do unconditionally, collapses a full-width
  // transom to a point in the mesh, and so in the STL a shaper cuts.
  //
  // So branch per end on the UNfloored width:
  //   - pointed (< MIN_DIM): inset the last station and fan to a true apex at the tip,
  //     which is what the board actually does;
  //   - blunt: put the station on the tip itself and fan IN ITS OWN PLANE, making the
  //     cap the flat face the geometry has.
  // Either way the mesh still spans the full length — the apex sits at 0 / `length`.
  //
  // (`loftSection` itself is defined on the closed interval: `getNearestCrossSectionIndex`
  // only ever returns a real station, and the clamps collapse the pair at either tip. The
  // inset that used to be applied unconditionally guarded `getInterpolatedCrossSection`,
  // which the mesh has not gone through since the loft became point-blended.)
  const eps = Math.min(0.5, length * 1e-3);
  const pointed0 = getWidthAtPos(board, 0) < MIN_DIM;
  const pointed1 = getWidthAtPos(board, length) < MIN_DIM;
  const x0 = pointed0 ? eps : 0;
  const x1 = pointed1 ? length - eps : length;

  const positions: number[] = [];
  const indices: number[] = [];

  // Each entry: the vertex indices for one ring (a closed loop).
  const rings: number[][] = [];

  for (let s = 0; s < lengthSteps; s++) {
    const x = x0 + ((x1 - x0) * s) / (lengthSteps - 1);
    const ring = loftRing(board, x, ringSteps);
    if (!ring) continue;
    const idx = ring.map((v) => addVert(positions, v));
    if (meta) {
      // The +Y half runs bottom centreline -> deck centreline; the -Y half is its mirror.
      const half = ringHalf(ringSteps);
      const hs = ring.slice(0, half);
      const { tuckZ, weights } = classifyHalfRing(
        hs.map((v) => Math.abs(v.y)),
        hs.map((v) => v.z),
      );
      const end = s === 0 || s === lengthSteps - 1 ? 1 : 0; // next to a cap fan
      for (let i = 0; i < ring.length; i++) {
        const k = i < half ? i : ring.length - i; // mirror index on the -Y half
        setMeta(meta, idx[i]!, tuckZ, weights[k]!, end);
      }
    }
    rings.push(idx);
  }

  if (rings.length < 2) return emptyMesh();

  // Stitch adjacent rings.
  for (let r = 0; r < rings.length - 1; r++) {
    const a = rings[r]!;
    const b = rings[r + 1]!;
    // Rings can differ in length if a degenerate section produced fewer points;
    // stitch only the shared prefix to stay robust.
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const i0 = i;
      const i1 = (i + 1) % n;
      const a0 = a[i0]!;
      const a1 = a[i1]!;
      const b0 = b[i0]!;
      const b1 = b[i1]!;
      // Quad (a0,a1,b1,b0) -> two triangles, wound consistently.
      indices.push(a0, b0, a1);
      indices.push(a1, b0, b1);
    }
  }

  // Fan the end ring to a hub vertex on the centerline at `capX` — the tip itself for
  // a pointed end (a cone), the ring's own plane for a blunt one (a flat cap). The hub
  // takes the ring's mean height, which is its centroid: the ring is symmetric about
  // y = 0 by construction (`loftRing`).
  const capEnd = (ring: number[], capX: number, reverse: boolean): void => {
    if (ring.length < 3) return;
    let zSum = 0;
    for (const vi of ring) zSum += positions[vi * 3 + 2]!;
    const tipZ = zSum / ring.length;
    if (!isFinite3(capX, 0, tipZ)) return;
    const tip = addVert(positions, { x: capX, y: 0, z: tipZ });
    setMeta(meta, tip, tipZ, 0, 1);
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const i0 = ring[i]!;
      const i1 = ring[(i + 1) % n]!;
      if (reverse) indices.push(tip, i1, i0);
      else indices.push(tip, i0, i1);
    }
  };

  capEnd(rings[0]!, pointed0 ? 0 : x0, false);
  capEnd(rings[rings.length - 1]!, pointed1 ? length : x1, true);

  return packMeta(finalizeMesh(positions, indices), meta);
};

/** cm: |y| below this is on the centre plane (the weld tolerance of the analysis). */
const ON_CENTRE_PLANE = 1e-6;

const emptyMesh = (): BoardMesh => ({
  positions: new Float32Array(0),
  indices: new Uint32Array(0),
  normals: new Float32Array(0),
});

/**
 * Compute area-weighted per-vertex normals, orient the shell outward, and pack the
 * working arrays into a `BoardMesh`. Shared by the normal and cutout loft paths.
 */
const finalizeMesh = (positions: number[], indices: number[]): BoardMesh => {
  const vertexCount = positions.length / 3;
  const normals = new Float32Array(positions.length);

  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t]!;
    const ib = indices[t + 1]!;
    const ic = indices[t + 2]!;

    const ax = positions[ia * 3]!;
    const ay = positions[ia * 3 + 1]!;
    const az = positions[ia * 3 + 2]!;
    const bx = positions[ib * 3]!;
    const by = positions[ib * 3 + 1]!;
    const bz = positions[ib * 3 + 2]!;
    const cx = positions[ic * 3]!;
    const cy = positions[ic * 3 + 1]!;
    const cz = positions[ic * 3 + 2]!;

    const e1x = bx - ax;
    const e1y = by - ay;
    const e1z = bz - az;
    const e2x = cx - ax;
    const e2y = cy - ay;
    const e2z = cz - az;

    // Cross product (unnormalized => area-weighted).
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    if (!isFinite3(nx, ny, nz)) continue;

    normals[ia * 3] = normals[ia * 3]! + nx;
    normals[ia * 3 + 1] = normals[ia * 3 + 1]! + ny;
    normals[ia * 3 + 2] = normals[ia * 3 + 2]! + nz;
    normals[ib * 3] = normals[ib * 3]! + nx;
    normals[ib * 3 + 1] = normals[ib * 3 + 1]! + ny;
    normals[ib * 3 + 2] = normals[ib * 3 + 2]! + nz;
    normals[ic * 3] = normals[ic * 3]! + nx;
    normals[ic * 3 + 1] = normals[ic * 3 + 1]! + ny;
    normals[ic * 3 + 2] = normals[ic * 3 + 2]! + nz;
  }

  for (let v = 0; v < vertexCount; v++) {
    const nx = normals[v * 3]!;
    const ny = normals[v * 3 + 1]!;
    const nz = normals[v * 3 + 2]!;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-9 && Number.isFinite(len)) {
      normals[v * 3] = nx / len;
      normals[v * 3 + 1] = ny / len;
      normals[v * 3 + 2] = nz / len;
    } else {
      // Degenerate vertex: fall back to a stable up normal rather than NaN/zero.
      normals[v * 3] = 0;
      normals[v * 3 + 1] = 0;
      normals[v * 3 + 2] = 1;
    }
  }

  // --- orient the whole shell outward ---
  // Winding is locally consistent, but its global direction is incidental: the
  // normals may point INTO the board. A FrontSide material would then cull the
  // outward faces and the board renders see-through. Measure orientation against
  // the centroid and, if inverted, flip every normal AND reverse triangle winding
  // (so face culling and lighting agree).
  orientOutward(positions, indices, normals, vertexCount);

  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    normals,
  };
};

/**
 * Loft a board whose outline has a concave tail notch (swallow / fish).
 *
 * Each station maps to inner/outer half-widths (y_in, y_out): the section profile's
 * lateral coordinate is remapped from [0, y_out] to [y_in, y_out], so in the notch
 * the rails pull away from the centerline (when y_in == 0 the map is the identity,
 * so the solid body is unchanged). The board is built as two independent half-shells
 * (±Y); in the notch each half is sealed by a deck↔bottom "wall" (the ring loop's
 * closing edge), while in the body the wall is skipped and the halves meet at the
 * centerline. Each half's first/last ring is fanned shut so both pod tubes are closed.
 *
 * Stations are cosine-clustered toward the tail tip (and nose) so the fast-curving
 * notch walls and tips are well resolved without a dense mesh through the middle.
 */
const tessellateCutout = (
  board: BezierBoard,
  length: number,
  lengthSteps: number,
  ringSteps: number,
  classify = false,
): BoardMesh => {
  const meta = classify ? newMeta() : null;
  const segments = cachedOutlineSegments(board.outline);
  const eps = Math.min(0.5, length * 1e-3);
  const x0 = eps;
  const x1 = length - eps;
  const half = ringHalf(ringSteps);
  const fs = ringFractions(board, half);

  const positions: number[] = [];
  const indices: number[] = [];

  // Longitudinal stations. A uniform/cosine distribution in x under-samples the
  // concave wall where it runs nearly parallel to y (a big change in y_in over a
  // tiny change in x → large flat facets). So seed coarse cosine stations, then
  // recursively subdivide any interval whose midpoint (y_in, y_out) deviates from a
  // straight chord — concentrating rings exactly where the outline bends, so the
  // mesh follows the bezier with smooth, consistent facets.
  const lat = (x: number): [number, number] => {
    const { yIn, yOut } = yInOut(segments, x);
    return [yIn, yOut];
  };
  const FLATNESS = 0.04; // cm: max midpoint deviation from the chord before splitting
  const STEP = 0.6; // cm: max lateral change of y_in / y_out per facet (bounds facet size)
  const minDx = Math.max((x1 - x0) / (MAX_LENGTH_STEPS * 1.5), 0.008);
  const xs: number[] = [x0];
  const refine = (a: number, b: number, depth: number): void => {
    const m = (a + b) / 2;
    const [ia, oa] = lat(a);
    const [ib, ob] = lat(b);
    const [im, om] = lat(m);
    // Split where the curve bends (midpoint off the chord) OR where the boundary moves
    // too far laterally across the interval (a near-vertical wall → big flat facet).
    const dev = Math.max(Math.abs(im - (ia + ib) / 2), Math.abs(om - (oa + ob) / 2));
    const step = Math.max(Math.abs(ia - ib), Math.abs(oa - ob));
    if (
      (dev > FLATNESS || step > STEP) &&
      b - a > minDx &&
      depth < 24 &&
      xs.length < MAX_LENGTH_STEPS
    ) {
      refine(a, m, depth + 1);
      refine(m, b, depth + 1);
    } else {
      xs.push(b);
    }
  };
  for (let s = 1; s < lengthSteps; s++) {
    const u0 = (s - 1) / (lengthSteps - 1);
    const u1 = s / (lengthSteps - 1);
    const cd0 = (1 - Math.cos(u0 * Math.PI)) / 2;
    const cd1 = (1 - Math.cos(u1 * Math.PI)) / 2;
    refine(x0 + cd0 * (x1 - x0), x0 + cd1 * (x1 - x0), 0);
  }

  // A tip is where the outer rail meets the notch wall (or the stringer at the nose):
  // the section's width goes to zero. Rows narrower than CUTOUT_EPS all sit on the same
  // vertical line, so more than one of them is a doubled, zero-thickness sheet. Keep only
  // the extreme row of each such run; the tip is then one row, closed by `pinchWall` below.
  const wide = (x: number): boolean => {
    const { yIn, yOut } = yInOut(segments, x);
    return yOut >= (yIn < CUTOUT_EPS ? 0 : yIn) + CUTOUT_EPS;
  };
  const firstWide = xs.findIndex(wide);
  if (firstWide > 1) xs.splice(1, firstWide - 1);
  let lastWide = -1;
  for (let i = xs.length - 1; i >= 0; i--) {
    if (wide(xs[i]!)) {
      lastWide = i;
      break;
    }
  }
  if (lastWide !== -1 && lastWide < xs.length - 2)
    xs.splice(lastWide + 1, xs.length - lastWide - 2);

  const yIns: number[] = [];
  const collapsed: boolean[] = [];
  const rightRows: (number[] | null)[] = [];
  const leftRows: (number[] | null)[] = [];

  for (const x of xs) {
    const section = loftSection(board, x);
    if (!section) {
      yIns.push(0);
      collapsed.push(false);
      rightRows.push(null);
      leftRows.push(null);
      continue;
    }
    let { yIn, yOut } = yInOut(segments, x);
    if (yIn < CUTOUT_EPS) yIn = 0;
    if (yOut < yIn + CUTOUT_EPS) yOut = yIn; // collapsed tip → zero-width sliver
    yIns.push(yIn);
    collapsed.push(yOut <= yIn);

    const scale = yOut > 1e-6 ? (yOut - yIn) / yOut : 0;
    const right: number[] = [];
    const left: number[] = [];
    let ok = true;
    for (let i = 0; i < half; i++) {
      const p = loftPoint(section, fs[i]!);
      const mapped = yIn + p.x * scale; // p.x ∈ [0, yOut] → [yIn, yOut]
      const z = p.y + section.rocker;
      if (!isFinite3(x, mapped, z)) {
        ok = false;
        break;
      }
      right.push(addVert(positions, { x, y: mapped, z }));
      left.push(addVert(positions, { x, y: -mapped, z }));
    }
    if (meta && ok) {
      const ys = right.map((v) => positions[v * 3 + 1]!);
      const zs = right.map((v) => positions[v * 3 + 2]!);
      const { tuckZ, weights } = classifyHalfRing(ys, zs);
      const wall = yIn > CUTOUT_EPS; // the deck<->bottom wall closes the ring here
      for (let j = 0; j < half; j++) {
        const m = wall && (j === 0 || j === half - 1) ? 1 : 0;
        setMeta(meta, right[j]!, tuckZ, weights[j]!, m);
        setMeta(meta, left[j]!, tuckZ, weights[j]!, m);
      }
    }
    if (!ok || right.length < 2) {
      rightRows.push(null);
      leftRows.push(null);
      continue;
    }
    rightRows.push(right);
    leftRows.push(left);
  }

  // A triangle lying wholly in the centre plane (y = 0) is where a half-shell's ring has
  // collapsed onto the stringer at a tip: both halves would emit the same sliver, a
  // doubled zero-thickness sheet. Neither is part of the surface, so neither is emitted;
  // the halves then meet along the sliver's remaining edge.
  const emit = (p: number, q: number, r: number): void => {
    const onPlane = (v: number): boolean => Math.abs(positions[v * 3 + 1]!) < ON_CENTRE_PLANE;
    if (onPlane(p) && onPlane(q) && onPlane(r)) return;
    indices.push(p, q, r);
  };

  // Stitch one half-shell's rows; `mirror` flips the winding for the -Y side.
  const stitch = (rows: (number[] | null)[], mirror: boolean): void => {
    for (let r = 0; r < rows.length - 1; r++) {
      const a = rows[r];
      const b = rows[r + 1];
      if (!a || !b) continue;
      // Close the deck↔bottom wall (the ring's wrap edge) only inside the notch. A
      // collapsed tip row is closed by `pinchWall` instead of by the wrap edge.
      const cut = yIns[r]! > CUTOUT_EPS || yIns[r + 1]! > CUTOUT_EPS;
      const pinched = cut && (collapsed[r]! || collapsed[r + 1]!);
      const lim = cut && !pinched ? half : half - 1;
      for (let j = 0; j < lim; j++) {
        const j1 = (j + 1) % half;
        const a0 = a[j]!;
        const a1 = a[j1]!;
        const b0 = b[j]!;
        const b1 = b[j1]!;
        if (!mirror) {
          emit(a0, b0, a1);
          emit(a1, b0, b1);
        } else {
          emit(a0, a1, b0);
          emit(a1, b1, b0);
        }
      }
      if (pinched) pinchWall(a, b, collapsed[r]!, mirror);
    }
  };

  // The wall of a notch ends at a tip in a single deck↔bottom edge, but the collapsed
  // row is a chain of `half` points on that line. The wall's closing quad would span
  // the whole line, leaving the chain's edges with one triangle each (and, with a cap
  // fan behind them, doubled). Fan the wall polygon onto the chain instead: every chain
  // edge then has exactly the rail triangle on one side and the wall triangle on the
  // other, and no cap is needed. Winding follows the quad it replaces.
  const pinchWall = (a: number[], b: number[], aCollapsed: boolean, mirror: boolean): void => {
    const h = half;
    const tri = (p: number, q: number, r: number): void => {
      if (!mirror) indices.push(p, r, q);
      else indices.push(p, q, r);
    };
    if (!aCollapsed) {
      // boundary a[h-1], b[h-1] … b[0], a[0]; fan from a[h-1]
      tri(a[h - 1]!, b[0]!, a[0]!);
      for (let j = 0; j < h - 1; j++) tri(a[h - 1]!, b[j + 1]!, b[j]!);
    } else {
      // boundary a[h-1], b[h-1], b[0], a[0] … a[h-2]; fan from b[h-1]
      tri(b[h - 1]!, b[0]!, a[0]!);
      for (let j = 0; j < h - 1; j++) tri(b[h - 1]!, a[j]!, a[j + 1]!);
    }
  };

  stitch(rightRows, false);
  stitch(leftRows, true);

  // Fan a half's end ring (rail + wall) to its centroid so the pod tube is capped.
  const capRow = (row: number[] | null, reverse: boolean): void => {
    if (!row || row.length < 3) return;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const vi of row) {
      sx += positions[vi * 3]!;
      sy += positions[vi * 3 + 1]!;
      sz += positions[vi * 3 + 2]!;
    }
    const n = row.length;
    const cx = sx / n;
    const cy = sy / n;
    const cz = sz / n;
    if (!isFinite3(cx, cy, cz)) return;
    const tip = addVert(positions, { x: cx, y: cy, z: cz });
    setMeta(meta, tip, cz, 0, 1);
    if (meta) for (const vi of row) meta.mask[vi] = 1; // ring next to a cap fan
    for (let i = 0; i < n; i++) {
      const i0 = row[i]!;
      const i1 = row[(i + 1) % n]!;
      if (reverse) indices.push(tip, i1, i0);
      else indices.push(tip, i0, i1);
    }
  };

  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < rightRows.length; i++) {
    if (rightRows[i]) {
      if (firstIdx === -1) firstIdx = i;
      lastIdx = i;
    }
  }
  // A collapsed end row is a tip, already closed by the strip into it (see `pinchWall`
  // and the welded stringer); only an end row with real width is capped. A cap must walk
  // each ring edge opposite to the strip next to it: the strip uses a[j1]→a[j] on its
  // first row and b[j]→b[j1] on its last, and the -Y half is the mirror image.
  if (firstIdx !== -1 && lastIdx !== firstIdx) {
    if (!collapsed[firstIdx]) {
      capRow(rightRows[firstIdx]!, false);
      capRow(leftRows[firstIdx]!, true);
    }
    if (!collapsed[lastIdx]) {
      capRow(rightRows[lastIdx]!, true);
      capRow(leftRows[lastIdx]!, false);
    }
  }

  return packMeta(finalizeMesh(positions, indices), meta);
};

/**
 * Flip normals + triangle winding in place if the mesh's per-vertex normals
 * predominantly point toward the centroid (i.e. the shell is inside-out).
 */
const orientOutward = (
  positions: number[],
  indices: number[],
  normals: Float32Array,
  vertexCount: number,
): void => {
  if (vertexCount === 0) return;

  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let v = 0; v < vertexCount; v++) {
    cx += positions[v * 3]!;
    cy += positions[v * 3 + 1]!;
    cz += positions[v * 3 + 2]!;
  }
  cx /= vertexCount;
  cy /= vertexCount;
  cz /= vertexCount;

  // Sum dot(normal, vertex - centroid): positive => outward, negative => inverted.
  let outwardness = 0;
  for (let v = 0; v < vertexCount; v++) {
    const rx = positions[v * 3]! - cx;
    const ry = positions[v * 3 + 1]! - cy;
    const rz = positions[v * 3 + 2]! - cz;
    outwardness += normals[v * 3]! * rx + normals[v * 3 + 1]! * ry + normals[v * 3 + 2]! * rz;
  }

  if (outwardness >= 0) return;

  for (let i = 0; i < normals.length; i++) normals[i] = -normals[i]!;
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const swap = indices[t + 1]!;
    indices[t + 1] = indices[t + 2]!;
    indices[t + 2] = swap;
  }
};
