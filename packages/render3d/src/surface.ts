// SPDX-License-Identifier: GPL-3.0-or-later
/** The board as the 3D view is given it: one closed surface, in board coordinates (cm, tail at x = 0, z up). */
import {
  ANALYSIS_OFF,
  isExactAnalysis,
  rampFor,
  type AnalysisMode,
  type AnalysisStatus,
} from './analysis-modes';
import type { CurvatureMesh } from './curvature-scale';
import type { PatchSeams } from './patches';

export interface BoardSurface {
  /** The surface, with its own normals and its curvature. */
  readonly mesh: CurvatureMesh;
  /** The part of the board each vertex belongs to (`PATCH` of `patches.ts`). */
  readonly patch: Uint8Array;
  readonly seams: PatchSeams | null;
  /** How high each vertex is over the centre line of its side at its place along the board, cm: for level lines. */
  readonly heights?: Float32Array;
  /** What the view turns the board about. One for as long as a board is edited, so only what is dragged moves. */
  readonly centre: readonly [number, number, number];
}

/** The looks a surface alone can have: all but the two that compare it with another board. */
export type SurfaceAnalysis = Exclude<AnalysisMode, 'ghost-deviation' | 'nurbs-deviation'>;

/** What a look has to say of itself: its scale, for a look by curvature. */
export const surfaceStatus = (
  analysis: SurfaceAnalysis,
  surface: BoardSurface | null,
): AnalysisStatus =>
  surface && isExactAnalysis(analysis)
    ? { state: 'ready', mode: analysis, scale: surface.mesh.scale, ramp: rampFor(analysis) }
    : ANALYSIS_OFF;
