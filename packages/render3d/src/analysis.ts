// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The 3D view's surface-analysis modes, and what the exact ones are doing at any
 * moment — pure, so the state logic is testable without a WebGL context.
 *
 * Four kinds of mode:
 *
 * - **Screen-space** (`zebra`, `curvature`, `slope`): a shader over the viewport
 *   mesh's averaged normals. Instant, but `curvature` is `fwidth(N)` — the normal's
 *   change per pixel — so it depends on zoom and triangle size and cannot tell a
 *   smooth join from a break. The UI calls it "Normal change (approx.)"; its id
 *   stays `curvature` so saved settings still load.
 * - **Exact** (`mean-curvature`, `gaussian-curvature`, `rail-radius`): principal
 *   curvatures of the fitted B-spline hull, computed in the worker
 *   (`curvature-mesh.ts`).
 * - **Deviation** (`ghost-deviation`): the signed distance from the hull to a ghost
 *   (reference) board, computed in the worker (`deviation-mesh.ts`).
 * - **Deviation from classic** (`nurbs-deviation`): the same map, but of an
 *   {@link ExternalSurface} (the experimental NURBS engine's) against the classic
 *   surface of the same board; the app computes it and hands it in.
 * - `none`.
 *
 * With an external surface on screen the exact modes read its curvature, which the
 * app also computed, so they are ready at once instead of waiting for the hull fit.
 */
import type { BezierBoard, BoardMesh } from '@openshaper/kernel';
import {
  ANALYSIS_OFF,
  isExactAnalysis,
  rampFor,
  type AnalysisMode,
  type AnalysisStatus,
  type ExactAnalysisMode,
} from './analysis-modes';
import { DIVERGING_RAMP, NO_DATA_STRIPES } from './analysis-palette';
import { curvatureUnsupported, type CurvatureMesh } from './curvature-mesh';
import type { DeviationMesh } from './deviation-mesh';
import type { ExternalSurface } from './external-surface';
import { boardCenter } from './geometry';

export * from './analysis-modes';

/** What the worker last answered, and for which board. */
export type CurvatureResult =
  | { readonly board: BezierBoard; readonly mesh: CurvatureMesh }
  | { readonly board: BezierBoard; readonly error: string };

/** Which board, ghost and face size a deviation job measured. */
interface DeviationJob {
  readonly board: BezierBoard;
  readonly ghost: BezierBoard;
  /** The viewport face size (cm) the board was meshed at. */
  readonly faceSize: number;
}

/** What the deviation worker last answered, and for which job. */
export type DeviationResult =
  | (DeviationJob & { readonly mesh: DeviationMesh })
  | (DeviationJob & { readonly error: string });

/**
 * The status of `mode` for the board on screen, given the latest worker result.
 *
 * A result counts only if it is for this very board: after an edit the live board
 * is a new object, so an older result reads as `computing` and the view falls back
 * to the plain shaded hull rather than painting the old shape's curvature.
 */
export const analysisStatus = (
  mode: AnalysisMode,
  board: BezierBoard | null,
  result: CurvatureResult | null,
): AnalysisStatus => {
  if (!isExactAnalysis(mode) || !board) return ANALYSIS_OFF;
  if (curvatureUnsupported(board)) return { state: 'unavailable', mode, reason: 'concave-tail' };
  if (!result || result.board !== board) return { state: 'computing', mode };
  if ('error' in result) return { state: 'failed', mode, message: result.error };
  return { state: 'ready', mode, scale: result.mesh.scale, ramp: rampFor(mode) };
};

/**
 * The status of the deviation map for the board on screen, given the latest worker
 * result.
 *
 * Unlike the curvature, a result for an earlier board still counts while the next
 * is on its way, as long as it was measured against this ghost: the job takes a
 * fraction of a second, and the map stays up through an edit — on its own mesh, a
 * step behind — rather than dropping to the plain hull and back after every move.
 * Such a map is `stale`, so the legend can say its range is not this board's and
 * that the board is still being measured. A result against another ghost never
 * counts.
 */
export const deviationStatus = (
  board: BezierBoard | null,
  ghost: BezierBoard | null,
  result: DeviationResult | null,
  band: number,
  faceSize: number,
): AnalysisStatus => {
  const mode = 'ghost-deviation';
  if (!board) return ANALYSIS_OFF;
  if (!ghost) return { state: 'unavailable', mode, reason: 'no-ghost' };
  if (!result || result.ghost !== ghost) return { state: 'computing', mode };
  const current = result.board === board && result.faceSize === faceSize;
  if ('error' in result) {
    // An earlier job's failure: this board's own job is still to come.
    return current
      ? { state: 'failed', mode, message: result.error }
      : { state: 'computing', mode };
  }
  const { range } = result.mesh;
  return {
    state: 'ready',
    mode,
    band,
    range,
    stale: !current,
    ramp: DIVERGING_RAMP,
    stripes: NO_DATA_STRIPES,
  };
};

/**
 * The status of an exact mode when an external surface is on screen: its curvature
 * came with it, so there is nothing to wait for.
 */
export const surfaceCurvatureStatus = (
  mode: ExactAnalysisMode,
  surface: ExternalSurface,
): AnalysisStatus => ({
  state: 'ready',
  mode,
  scale: surface.curvature.scale,
  ramp: rampFor(mode),
});

/**
 * The status of "Deviation from classic": ready when an external surface with a
 * deviation is on screen, unavailable otherwise. It is never stale: the surface
 * and its deviation are one result.
 */
export const surfaceDeviationStatus = (
  surface: ExternalSurface | null,
  band: number,
): AnalysisStatus => {
  const mode = 'nurbs-deviation';
  if (!surface?.deviation) return { state: 'unavailable', mode, reason: 'no-surface' };
  return {
    state: 'ready',
    mode,
    band,
    range: surface.deviation.range,
    stale: false,
    ramp: DIVERGING_RAMP,
    stripes: NO_DATA_STRIPES,
  };
};

/**
 * The centre the exact-analysis surface is placed around (negated, as for the hull).
 *
 * The hull's own centre when the hull on screen is meshed from this board, so the
 * painted surface sits exactly where the hull, fins and guides do. Otherwise (the
 * fit landed before the mesh, or the board's tessellation failed and the previous
 * hull stays) the curvature mesh's own bounding-box centre: a `ready` status then
 * always paints the surface it reports, instead of a legend over a plain hull.
 */
export const curvatureCenter = (
  hull: { readonly board: BezierBoard; readonly center: readonly [number, number, number] } | null,
  board: BezierBoard,
  mesh: CurvatureMesh,
): readonly [number, number, number] =>
  hull && hull.board === board ? hull.center : boardCenter(mesh);

/**
 * The centre the deviation map is placed around (negated, as for the hull).
 *
 * The hull's centre whenever there is a hull, even one meshed from another board
 * than the map: the fins and guides are placed by that same mesh's centre
 * (`useBoardOffset` shares its job), so the map, possibly a step behind during an
 * edit, stays registered with them in board space. With no hull yet, the map's own
 * centre.
 */
export const deviationCenter = (
  hull: { readonly center: readonly [number, number, number] } | null,
  mesh: BoardMesh,
): readonly [number, number, number] => (hull ? hull.center : boardCenter(mesh));

const ownCenters = new WeakMap<object, readonly [number, number, number]>();

/** The bounding-box centre of an external surface's own mesh, one computation per surface object. */
export const ownSurfaceCenter = (surface: ExternalSurface): readonly [number, number, number] => {
  if (surface.centre) return surface.centre;
  let c = ownCenters.get(surface);
  if (!c) {
    c = boardCenter(surface.curvature);
    ownCenters.set(surface, c);
  }
  return c;
};

/**
 * The centre an external surface is placed around (negated, as for the hull).
 *
 * - **Live** (the app replaces it on every edit): its own. The classic hull is not even meshed
 *   while it applies, so a drag costs one mesh and one frame per edit instead of two; fins and guides
 *   are placed by the same centre (`useBoardOffset`), so they stay registered with it. The classic hull's
 *   centre differs by the classic and the NURBS surface's difference at the extremes (about a millimetre).
 * - **Tracking the hull**: the hull's, like the deviation map, so the surface stays registered with the
 *   fins and guides.
 * - **Standalone** (not the store's board): its own, as it is not on the hull at all.
 */
export const surfaceCenter = (
  hull: { readonly center: readonly [number, number, number] } | null,
  surface: ExternalSurface,
  mesh: BoardMesh,
): readonly [number, number, number] =>
  surface.tracking === 'standalone' || surface.tracking === 'live'
    ? ownSurfaceCenter(surface)
    : deviationCenter(hull, mesh);
