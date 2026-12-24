// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the new engine's worker does with a board of curves (docs/design/core-design.md, 3.4): the triangles, what the
 * board measures, or why it cannot be. While the board is dragged each step is drawn from the one before it, unchecked
 * and in coarser triangles; let go of, it is built afresh, checked and drawn in full.
 *
 * It carries the engine, so only its worker imports it, and `tools/perf/curves-drag`, which times the same steps.
 */
import { CLEAN_FACE, DRAG_DISPLAY, measureClean, meshClean } from '@openshaper/board2/clean';
import { buildCurves, draftCurves } from '@openshaper/board2/core';
import type { CurvesBoard, CurvesDraft } from '@openshaper/board2/core';
import type { PatchSeams } from '@openshaper/render3d/patches';
import { curvatureOf, type MeshCurvature } from './nurbs-curvature';
import { patchesOfFaces, patchTable } from './patch-map';

export interface CurvesStep {
  readonly board: CurvesBoard;
  /** The board is let go of. */
  readonly done: boolean;
  /** Still dragged, and the hand has stopped: built afresh and checked, so that what would be refused is said in time. */
  readonly check?: boolean;
  /** The look on screen paints by curvature, which is then worked out in a drag too. A board let go of always has it. */
  readonly curvature?: boolean;
}

export interface CurvesMesh {
  /** Board cm, tail at x = 0; three numbers a vertex, as the outward normals are. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly curvature: MeshCurvature | null;
  /** The part of the board of every vertex. */
  readonly patch: Uint8Array;
  readonly seams: PatchSeams | null;
}

export interface CurvesDrawn {
  /** Null for a board that cannot be built. */
  readonly mesh: CurvesMesh | null;
  readonly refused: string | null;
  /** cm³; null while the board is dragged. */
  readonly volume: number | null;
  readonly solveMs: number;
  readonly meshMs: number;
}

const PATCHES = patchTable(CLEAN_FACE);
let last: CurvesDraft | undefined;

export function draw({ board, done, check = false, curvature = false }: CurvesStep): CurvesDrawn {
  const t0 = performance.now();
  const built = done || check ? buildCurves(board) : null;
  const r = built ?? draftCurves(board, last);
  const t1 = performance.now();
  const solveMs = t1 - t0;
  if (!r.ok) return { mesh: null, refused: r.message, volume: null, solveMs, meshMs: 0 };
  const c = (last = r.value);
  const m = meshClean(c, {
    curvature: done || curvature,
    ...(done ? {} : { detail: DRAG_DISPLAY }),
  });
  const { positions, normals, indices, seams } = m;
  const patch = patchesOfFaces(m.face, PATCHES);
  const mesh = { positions, normals, indices, curvature: curvatureOf(m), patch, seams };
  // the volume takes longer than a step of a drag has
  const volume = built?.ok ? measureClean(built.value).volume : null;
  return { mesh, refused: null, volume, solveMs, meshMs: performance.now() - t1 };
}

/** The buffers of an answer, which go to the page without a copy. */
export function buffersOf({ mesh }: CurvesDrawn): ArrayBuffer[] {
  if (!mesh) return [];
  const { positions, normals, indices, patch, seams, curvature: c } = mesh;
  return [
    positions,
    normals,
    indices,
    patch,
    ...(seams ? [seams.positions] : []),
    ...(c ? [c.mean, c.gaussian, c.minRadius] : []),
  ].map((a) => a.buffer as ArrayBuffer);
}
