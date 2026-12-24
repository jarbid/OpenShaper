// SPDX-License-Identifier: GPL-3.0-or-later
/** How the 3D board is painted, as settings, and the tables the controls and the legend read. No React. */
import type { AnalysisMode, LightingPreset, MaterialPreset } from '@openshaper/render3d/looks';

export interface LookSettings {
  readonly analysis: AnalysisMode;
  readonly material: MaterialPreset;
  readonly lighting: LightingPreset;
  readonly color: string;
}

export const BOARD_COLOR = '#E8EEF5';

export const LIGHTING_3D: { value: LightingPreset; label: string }[] = [
  { value: 'studio', label: 'Studio' },
  { value: 'shaping-bay', label: 'Shaping bay' },
  { value: 'neutral', label: 'Studio soft' },
  { value: 'outdoor', label: 'Sunset' },
];

export const MATERIAL_3D: { value: MaterialPreset; label: string }[] = [
  { value: 'gloss', label: 'Gloss polish' },
  { value: 'matte', label: 'Sanded PU' },
  { value: 'foam', label: 'Raw foam' },
  { value: 'timber', label: 'Timber (HWS)' },
  { value: 'clay', label: 'Clay' },
  { value: 'matcap', label: 'Matcap' },
];

/**
 * Surface-analysis modes, in menu order. `exact` marks the ones computed from the
 * fitted B-spline hull, which a concave tail does not have; `ghost` the one that
 * measures against a loaded ghost board.
 *
 * `curvature` is the old screen-space mode, kept under its id so saved settings
 * still load, and labelled for what it measures: how fast the mesh normal turns
 * per pixel, which changes with zoom and triangle size.
 */
export const ANALYSIS_3D: {
  value: AnalysisMode;
  label: string;
  exact?: true;
  ghost?: true;
  /** Only offered while the NURBS engine is on. */
  nurbs?: true;
  /** Only offered for a surface that has patches (the rails engine's). */
  patches?: true;
}[] = [
  { value: 'none', label: 'No analysis' },
  { value: 'patches', label: 'Patches', patches: true },
  { value: 'zebra', label: 'Zebra' },
  { value: 'mean-curvature', label: 'Mean curvature', exact: true },
  { value: 'gaussian-curvature', label: 'Gaussian curvature', exact: true },
  { value: 'rail-radius', label: 'Rail radius', exact: true },
  { value: 'curvature', label: 'Normal change (approx.)' },
  { value: 'slope', label: 'Slope' },
  { value: 'ghost-deviation', label: 'Deviation from ghost', ghost: true },
  { value: 'nurbs-deviation', label: 'Deviation from classic', nurbs: true },
];

/** The menu label of an analysis mode. */
export const analysisLabel = (mode: AnalysisMode): string =>
  ANALYSIS_3D.find((o) => o.value === mode)?.label ?? mode;

/** Shown wherever an exact mode is offered or chosen for a board with a concave tail. */
export const EXACT_ANALYSIS_CONCAVE_TAIL =
  'Mean curvature, Gaussian curvature and rail radius need the fitted surface, which does not yet model concave (swallow / fish) tails. Normal change (approx.) still works on this board.';

/** Why analysis modes are off: in full, and short enough for a menu entry. */
export interface AnalysisBlock {
  readonly reason: string;
  readonly short: string;
}

/** Shown wherever the deviation map is offered or chosen with no ghost loaded. */
export const GHOST_DEVIATION_NO_GHOST =
  'Deviation from ghost compares this board with a reference board. Load one with Board ▸ Open ghost… first.';

/** Shown in the legend when "Deviation from classic" is chosen with no NURBS surface on screen. */
export const NURBS_DEVIATION_NO_SURFACE =
  'Deviation from classic compares the NURBS surface with the classic one. It shows once the conversion has finished and the 3D view is set to NURBS.';
