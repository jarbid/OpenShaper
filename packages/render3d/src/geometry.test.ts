/**
 * Tests for geometry.ts — boardGeometry and boardSpan.
 *
 * boardGeometry wraps tessellateBoard with Three.js BufferGeometry. We test the
 * pure numeric output (vertex / index / normal counts, centering, span) by
 * calling tessellateBoard directly and verifying the invariants that
 * boardGeometry enforces. Three.js BufferGeometry is imported from 'three' which
 * is a dev dependency of this package, so it is available in Vitest without needing
 * a real WebGL context (Three.js geometry objects are plain JS — no GPU required).
 */
import {
  board,
  crossSection,
  getLength,
  getMaxRocker,
  getMaxThickness,
  getMaxWidth,
  knot,
  splineFromKnots,
  tessellateBoard,
  vec2,
  type BezierBoard,
  type BoardMesh,
} from '@openshaper/kernel';
import { describe, expect, it } from 'vitest';
import {
  apexGuideAsync,
  boardBox,
  boardCenter,
  boardGeometry,
  boardSpan,
  curvatureAsync,
  deviationAsync,
  deviationGeometry,
  MESH_CACHE_SIZE,
  meshCacheSize,
  tessellateAsync,
} from './geometry';
import { curvatureGeometry } from './surface-geometry';
import { curvatureUniforms } from './CurvatureSurface';
import { DIVERGING_RAMP, NO_DATA_STRIPES, hexToRgb } from './analysis-palette';
import type { DeviationMesh } from './deviation-mesh';
import { deviationUniforms } from './DeviationSurface';
import { stationBoard, swallowBoard } from './test-support/boards';
import { apexGuideLine } from './guide-lines';

// ---------------------------------------------------------------------------
// Shared test board — same shape used in board-store.test.ts so the tessellator
// has at least 3 cross-sections and can produce a valid mesh.
// ---------------------------------------------------------------------------
function makeBoard(): BezierBoard {
  const k = (ex: number, ey: number) => knot(vec2(ex, ey), vec2(ex - 5, ey), vec2(ex + 5, ey));
  const outline = splineFromKnots([k(0, 0), k(50, 20), k(100, 0)]);
  const bottom = splineFromKnots([k(0, 5), k(100, 5)]);
  const deck = splineFromKnots([k(0, 11), k(100, 11)]);
  const prof = splineFromKnots([
    knot(vec2(0, 5), vec2(0, 5), vec2(10, 5)),
    knot(vec2(10, 8), vec2(10, 6), vec2(10, 8)),
  ]);
  const cs = [crossSection(0, prof), crossSection(50, prof), crossSection(100, prof)];
  return board(outline, bottom, deck, cs);
}

// ---------------------------------------------------------------------------
// tessellateBoard — pure kernel function, no Three.js dependency.
// ---------------------------------------------------------------------------
describe('tessellateBoard (kernel)', () => {
  it('produces non-empty typed arrays for a valid board', () => {
    const mesh = tessellateBoard(makeBoard());
    expect(mesh.positions.length).toBeGreaterThan(0);
    expect(mesh.indices.length).toBeGreaterThan(0);
    expect(mesh.normals.length).toBeGreaterThan(0);
  });

  it('positions array length is a multiple of 3 (xyz triples)', () => {
    const mesh = tessellateBoard(makeBoard());
    expect(mesh.positions.length % 3).toBe(0);
  });

  it('normals array is same length as positions', () => {
    const mesh = tessellateBoard(makeBoard());
    expect(mesh.normals.length).toBe(mesh.positions.length);
  });

  it('indices array length is a multiple of 3 (triangle list)', () => {
    const mesh = tessellateBoard(makeBoard());
    expect(mesh.indices.length % 3).toBe(0);
  });

  it('all vertex indices are in-range for the positions array', () => {
    const mesh = tessellateBoard(makeBoard());
    const vertCount = mesh.positions.length / 3;
    for (let i = 0; i < mesh.indices.length; i++) {
      expect(mesh.indices[i]).toBeGreaterThanOrEqual(0);
      expect(mesh.indices[i]).toBeLessThan(vertCount);
    }
  });

  it('all normals are unit length (±1e-4)', () => {
    const mesh = tessellateBoard(makeBoard());
    for (let v = 0; v < mesh.positions.length / 3; v++) {
      const nx = mesh.normals[v * 3]!;
      const ny = mesh.normals[v * 3 + 1]!;
      const nz = mesh.normals[v * 3 + 2]!;
      const len = Math.hypot(nx, ny, nz);
      expect(len).toBeCloseTo(1, 4);
    }
  });

  it('produces fewer vertices with smaller lengthSteps', () => {
    const b = makeBoard();
    const coarse = tessellateBoard(b, { lengthSteps: 8 });
    const fine = tessellateBoard(b, { lengthSteps: 40 });
    expect(coarse.positions.length).toBeLessThan(fine.positions.length);
  });

  it('returns empty arrays for a board with too few cross-sections', () => {
    // No cross-sections → volume computations degenerate; tessellator should return empty.
    const outline = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(10, 0)),
      knot(vec2(100, 0), vec2(90, 0), vec2(100, 0)),
    ]);
    const flat = splineFromKnots([
      knot(vec2(0, 5), vec2(0, 5), vec2(10, 5)),
      knot(vec2(100, 5), vec2(90, 5), vec2(100, 5)),
    ]);
    const b = board(outline, flat, flat, []); // no cross-sections
    const mesh = tessellateBoard(b);
    // With no cross-sections every ring returns null → empty mesh
    expect(mesh.positions.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// boardSpan — pure numeric, derived directly from kernel dimension getters.
// ---------------------------------------------------------------------------
describe('boardSpan', () => {
  it('returns a positive finite span for a valid board', () => {
    const span = boardSpan(makeBoard());
    expect(Number.isFinite(span)).toBe(true);
    expect(span).toBeGreaterThan(0);
  });

  it('span is close to the board length (within a factor of 2)', () => {
    // The board outline runs 0..100 cm, so span should be roughly 100 cm.
    const span = boardSpan(makeBoard());
    expect(span).toBeGreaterThan(50);
    expect(span).toBeLessThan(200);
  });

  it('falls back to 200 when the board has no finite dimensions', () => {
    // A zero-extent board (all knots collapsed to a point) has length 0, so the
    // span helper falls back to the default framing distance.
    const dot = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(0, 0)),
      knot(vec2(0, 0), vec2(0, 0), vec2(0, 0)),
    ]);
    const b = board(dot, dot, dot, []);
    expect(boardSpan(b)).toBe(200);
  });
});

describe('boardBox', () => {
  it('is the length, the width, and the thickness plus rocker, and its greatest side is the span', () => {
    const b = swallowBoard();
    const box = boardBox(b);
    expect(box.x).toBe(getLength(b));
    expect(box.y).toBe(getMaxWidth(b));
    expect(box.z).toBe(getMaxThickness(b) + getMaxRocker(b));
    expect(Math.max(box.x, box.y, box.z)).toBe(boardSpan(b));
  });

  it('gives a side the board has no number for the span, so the box still frames something', () => {
    // makeBoard() has no cross-sections: no thickness. Its length and width stand, and the missing
    // height is the span.
    const b = makeBoard();
    const box = boardBox(b);
    expect(box.x).toBe(getLength(b));
    expect(box.z).toBe(boardSpan(b));
  });

  it('gives every side the span fallback when the board has no usable dimensions', () => {
    const dot = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(0, 0)),
      knot(vec2(0, 0), vec2(0, 0), vec2(0, 0)),
    ]);
    expect(boardBox(board(dot, dot, dot, []))).toEqual({ x: 200, y: 200, z: 200 });
  });
});

// ---------------------------------------------------------------------------
// boardGeometry — Three.js wrapper (no WebGL needed; BufferGeometry is pure JS).
// ---------------------------------------------------------------------------
describe('boardGeometry (Three.js wrapper)', () => {
  it('returns a BufferGeometry with position, normal and index attributes', () => {
    const b = makeBoard();
    const g = boardGeometry(b);
    const mesh = tessellateBoard(b);
    // Same vertices, normals and triangles as the kernel mesh it wraps.
    expect(g.attributes['position']!.count).toBe(mesh.positions.length / 3);
    expect(g.attributes['normal']!.count).toBe(mesh.normals.length / 3);
    expect(g.index!.count).toBe(mesh.indices.length);
    expect(g.index!.count).toBeGreaterThan(0);
  });

  it('position attribute item size is 3', () => {
    const g = boardGeometry(makeBoard());
    expect(g.attributes['position']!.itemSize).toBe(3);
  });

  it('normal attribute item size is 3', () => {
    const g = boardGeometry(makeBoard());
    expect(g.attributes['normal']!.itemSize).toBe(3);
  });

  it('vertex count matches tessellation', () => {
    const b = makeBoard();
    const mesh = tessellateBoard(b);
    const g = boardGeometry(b);
    // After center() the vertex count is unchanged
    expect(g.attributes['position']!.count).toBe(mesh.positions.length / 3);
  });

  it('is centered (bounding box min+max ≈ 0) after boardGeometry call', () => {
    const g = boardGeometry(makeBoard());
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    // center() shifts so midpoint is at origin; allow small float error
    expect((bb.min.x + bb.max.x) / 2).toBeCloseTo(0, 3);
    expect((bb.min.y + bb.max.y) / 2).toBeCloseTo(0, 3);
    expect((bb.min.z + bb.max.z) / 2).toBeCloseTo(0, 3);
  });
});

// ---------------------------------------------------------------------------
// boardCenter — bounding-box centre of a board mesh.
// ---------------------------------------------------------------------------
describe('boardCenter', () => {
  it('is the bounding-box centre, not the average vertex', () => {
    // bbox x[0,2] y[0,4] z[0,6] → centre (1, 2, 3). The vertex mean is
    // (1, 5/3, 7/3), so a centroid implementation fails this.
    const mesh: BoardMesh = {
      positions: new Float32Array([0, 0, 0, 2, 4, 6, 1, 1, 1]),
      indices: new Uint32Array([0, 1, 2]),
      normals: new Float32Array(9),
    };
    expect(boardCenter(mesh)).toEqual([1, 2, 3]);
  });

  it('is exactly what geometry.center() subtracts from a real board', () => {
    const mesh = tessellateBoard(makeBoard());
    const c = boardCenter(mesh);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      minX = Math.min(minX, mesh.positions[i]!);
      maxX = Math.max(maxX, mesh.positions[i]!);
      minY = Math.min(minY, mesh.positions[i + 1]!);
      maxY = Math.max(maxY, mesh.positions[i + 1]!);
      minZ = Math.min(minZ, mesh.positions[i + 2]!);
      maxZ = Math.max(maxZ, mesh.positions[i + 2]!);
    }
    expect(c[0]).toBeCloseTo((minX + maxX) / 2, 4);
    expect(c[1]).toBeCloseTo((minY + maxY) / 2, 4);
    expect(c[2]).toBeCloseTo((minZ + maxZ) / 2, 4);

    // And the centred geometry really is centred on the origin.
    const g = boardGeometry(makeBoard());
    g.computeBoundingBox();
    expect(Math.abs((g.boundingBox!.min.x + g.boundingBox!.max.x) / 2)).toBeLessThan(1e-3);
  });
});

describe('tessellateAsync cache (no Worker: synchronous path)', () => {
  it('returns the cached mesh for the same board and face size', async () => {
    const b = makeBoard();
    const m1 = await tessellateAsync(b, 5);
    expect(await tessellateAsync(b, 5)).toBe(m1);
    expect(await tessellateAsync(b, 4)).not.toBe(m1);
  });

  it('holds at most MESH_CACHE_SIZE meshes, evicting the least recently used', async () => {
    const base = makeBoard();
    const boards = Array.from({ length: MESH_CACHE_SIZE + 1 }, () => ({ ...base }));
    const first = await tessellateAsync(boards[0]!, 5);
    const second = await tessellateAsync(boards[1]!, 5);
    for (const b of boards.slice(2, MESH_CACHE_SIZE)) await tessellateAsync(b, 5);
    // Touch boards[0] so boards[1] is now the oldest, then overflow by one.
    expect(await tessellateAsync(boards[0]!, 5)).toBe(first);
    await tessellateAsync(boards[MESH_CACHE_SIZE]!, 5);
    expect(meshCacheSize()).toBe(MESH_CACHE_SIZE);
    expect(await tessellateAsync(boards[0]!, 5)).toBe(first);
    expect(await tessellateAsync(boards[1]!, 5)).not.toBe(second);
  });
});

describe('curvatureAsync (no Worker: synchronous path)', () => {
  it('computes once per board and serves the cached result after', async () => {
    const b = stationBoard();
    const first = await curvatureAsync(b);
    expect(await curvatureAsync(b)).toBe(first);
    expect(first.creases).toBe(3);
  });

  it('rejects a concave tail rather than painting a filled-in notch', async () => {
    await expect(curvatureAsync(swallowBoard())).rejects.toThrow(/concave/);
  });
});

describe('apexGuideAsync (no Worker: synchronous path)', () => {
  it('builds the apex guide once per board and face size, then serves it cached', async () => {
    const b = stationBoard();
    const first = await apexGuideAsync(b, 3);
    expect(first).toEqual(apexGuideLine(b, 3));
    expect(await apexGuideAsync(b, 3)).toBe(first);
    expect(await apexGuideAsync(b, 2)).not.toBe(first);
  });
});

describe('curvatureGeometry (attribute generation)', () => {
  it('carries position, normal and the three curvature attributes, hull and caps grouped', async () => {
    const m = await curvatureAsync(stationBoard());
    const g = curvatureGeometry(m);
    const verts = m.positions.length / 3;
    expect(g.attributes['position']!.count).toBe(verts);
    expect(g.attributes['normal']!.count).toBe(verts);
    for (const name of ['aMean', 'aGauss', 'aRadius']) {
      expect(g.attributes[name]!.itemSize).toBe(1);
      expect(g.attributes[name]!.count).toBe(verts);
    }
    // The cached arrays themselves, not copies: nothing here may write to them.
    expect(g.attributes['aMean']!.array).toBe(m.mean);
    expect(g.attributes['aRadius']!.array).toBe(m.minRadius);
    expect(g.index!.count).toBe(m.indices.length);
    expect(g.groups).toEqual([
      { start: 0, count: m.hullIndexCount, materialIndex: 0 },
      { start: m.hullIndexCount, count: m.indices.length - m.hullIndexCount, materialIndex: 1 },
    ]);
    // Board coordinates, not centred: the tail sits at x = 0 (less the sliver the
    // fit trims where the tip is thinner than MIN_DIM), the nose at the length.
    g.computeBoundingBox();
    expect(g.boundingBox!.min.x).toBeGreaterThanOrEqual(0);
    expect(g.boundingBox!.min.x).toBeLessThan(0.5);
    expect(g.boundingBox!.max.x).toBeGreaterThan(99.5);
  });

  it('maps each mode to its shader inputs', async () => {
    const { scale } = await curvatureAsync(stationBoard());
    const mean = curvatureUniforms('mean-curvature', scale);
    const gauss = curvatureUniforms('gaussian-curvature', scale);
    const radius = curvatureUniforms('rail-radius', scale);
    expect([mean.uMode.value, gauss.uMode.value, radius.uMode.value]).toEqual([1, 2, 3]);
    expect(mean.uLimit.value).toBe(scale.mean);
    // Gaussian is shown on a 1/R scale, so its limit is the square root.
    expect(gauss.uLimit.value).toBeCloseTo(Math.sqrt(scale.gaussian), 12);
    expect(radius.uLo.value).toBe(scale.radius[0]);
    expect(radius.uHi.value).toBe(scale.radius[1]);
    expect(mean.uCount.value).toBe(7);
    expect(radius.uCount.value).toBe(5);
    // Padded to the shader's fixed array length with the last stop.
    expect(radius.uStops.value).toHaveLength(7);
    expect(radius.uStops.value[6]!.equals(radius.uStops.value[4]!)).toBe(true);
  });

  it('keeps the shader inputs finite on a degenerate scale', () => {
    const u = curvatureUniforms('rail-radius', { mean: 0, gaussian: 0, radius: [0, 0] });
    expect(u.uLo.value).toBeGreaterThan(0);
    expect(u.uHi.value).toBeGreaterThan(u.uLo.value);
    expect(
      curvatureUniforms('mean-curvature', { mean: 0, gaussian: 0, radius: [1, 2] }).uLimit.value,
    ).toBeGreaterThan(0);
  });
});

describe('deviationAsync (no Worker: synchronous path)', () => {
  it('measures once per board, ghost and face size, and serves the cached result after', async () => {
    const b = stationBoard();
    const ghost = stationBoard();
    const first = await deviationAsync(b, ghost, 3);
    expect(await deviationAsync(b, ghost, 3)).toBe(first);
    // Another ghost, or another mesh density, is another measurement.
    expect(await deviationAsync(b, stationBoard(), 3)).not.toBe(first);
    expect(await deviationAsync(b, ghost, 2.5)).not.toBe(first);
  });
});

describe('deviationGeometry (attribute generation)', () => {
  it('packs each vertex as (distance, 1), and no data as (0, 0) so NaN never reaches the GPU', () => {
    const m = {
      positions: new Float32Array(9),
      normals: new Float32Array(9),
      indices: new Uint32Array([0, 1, 2]),
      deviation: new Float32Array([0.25, Number.NaN, -0.5]),
      range: [-0.5, 0.25],
      noData: 1,
    } as DeviationMesh;
    const g = deviationGeometry(m);
    const a = g.attributes['aDeviation']!;
    expect(a.itemSize).toBe(2);
    expect(Array.from(a.array as Float32Array)).toEqual([0.25, 1, 0, 0, -0.5, 1]);
    // The cached arrays themselves, not copies: nothing here may write to them.
    expect(g.attributes['position']!.array).toBe(m.positions);
    expect(g.attributes['normal']!.array).toBe(m.normals);
    expect(Array.from(m.deviation, (d) => (Number.isNaN(d) ? 'NaN' : d))).toEqual([
      0.25,
      'NaN',
      -0.5,
    ]);
  });

  it('feeds the shader the band, the diverging ramp and the no-data stripes', () => {
    const u = deviationUniforms(0.5);
    expect(u.uBand.value).toBe(0.5);
    expect(u.uCount.value).toBe(DIVERGING_RAMP.length);
    expect(u.uStops.value[0]!.toArray()).toEqual(hexToRgb(DIVERGING_RAMP[0]!));
    expect(u.uNoData.value.map((v) => v.toArray())).toEqual(NO_DATA_STRIPES.map(hexToRgb));
    // A zero band would divide by zero in the shader.
    expect(deviationUniforms(0).uBand.value).toBeGreaterThan(0);
  });
});
