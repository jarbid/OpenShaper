// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * 3D view settings: the type, its defaults, and the option lists the controls
 * render from.
 *
 * Deliberately free of React, so `view-state.ts` can sanitise a persisted blob
 * against these values without pulling the component tree into its tests.
 */
import { hasTailCutout, type BezierBoard } from '@openshaper/kernel';
import type { Board3DMode } from '@openshaper/render3d';
import {
  BOARD_COLOR,
  EXACT_ANALYSIS_CONCAVE_TAIL,
  GHOST_DEVIATION_NO_GHOST,
  type AnalysisBlock,
  type LookSettings,
} from './look-settings';

export * from './look-settings';

/** Viewport mesh density. Maps to a kernel target face size (cm) — smaller = finer. */
export type MeshQuality = 'draft' | 'standard' | 'fine';

export const MODE_3D: { value: Board3DMode; label: string }[] = [
  { value: 'shaded', label: 'Shaded' },
  { value: 'shaded-wire', label: '+Wire' },
  { value: 'wireframe', label: 'Wire' },
  { value: 'normals', label: 'Normals' },
];

export const QUALITY_3D: { value: MeshQuality; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'standard', label: 'Standard' },
  { value: 'fine', label: 'Fine' },
];

const FACE_SIZE: Record<MeshQuality, number> = {
  draft: 1.5,
  standard: 0.9,
  fine: 0.5,
};

/** Resolve a mesh-quality setting to a kernel target face size in cm. */
export const faceSizeFor = (q: MeshQuality): number => FACE_SIZE[q];

/** All 3D-view appearance + analysis settings, lifted so quad + full views share them. */
export interface View3DSettings extends LookSettings {
  mode: Board3DMode;
  meshQuality: MeshQuality;
  /** Draw the stringer plane's silhouette on the hull. */
  showStringer: boolean;
  /** Draw a ring at every real cross-section, the active one highlighted. */
  showSections: boolean;
  /** Draw the rail apex line — each station's widest point — on both rails. */
  showApex: boolean;
  /**
   * Half-width (cm) of the "Deviation from ghost" colour band: full colour at ± this
   * much, saturated beyond. Within {@link DEVIATION_BAND}.
   */
  deviationBand: number;
  /** Draw the fins. */
  showFins: boolean;
}

/**
 * The deviation band's range and step (cm): 1 mm to 2 cm in half-millimetre steps,
 * 5 mm by default — wide enough that a deliberate change reads as a strong colour,
 * narrow enough that a sanding-sized one still shows.
 */
export const DEVIATION_BAND = { min: 0.1, max: 2, step: 0.05, initial: 0.5 } as const;

export const DEFAULT_VIEW_3D: View3DSettings = {
  mode: 'shaded',
  lighting: 'studio',
  material: 'gloss',
  color: BOARD_COLOR,
  analysis: 'none',
  meshQuality: 'standard',
  showStringer: false,
  showSections: false,
  showApex: false,
  deviationBand: DEVIATION_BAND.initial,
  showFins: true,
};

/**
 * Why the exact analysis modes are unavailable for `board`, or null when they are
 * available. The same rule as the STEP export, for the same reason: both read the
 * fitted surface (`fitBoardSurface`).
 */
export const exactAnalysisUnavailable = (board: BezierBoard | null): AnalysisBlock | null =>
  board && hasTailCutout(board.outline)
    ? { reason: EXACT_ANALYSIS_CONCAVE_TAIL, short: 'not for concave tails' }
    : null;

/**
 * The analysis mode actually in force: "Deviation from classic" exists only with the
 * NURBS engine on, and "Patches" only for a surface that has them (`patches`, the
 * rails engine), so a saved choice of either is ignored (not erased) while it is not offered.
 */
export const effectiveAnalysis = (
  analysis: View3DSettings['analysis'],
  nurbsEngine: boolean,
  patches = false,
): View3DSettings['analysis'] =>
  (analysis === 'nurbs-deviation' && !nurbsEngine) || (analysis === 'patches' && !patches)
    ? 'none'
    : analysis;

/** Why the deviation map is unavailable — there is no ghost to measure against — or null. */
export const ghostDeviationUnavailable = (ghost: BezierBoard | null): AnalysisBlock | null =>
  ghost ? null : { reason: GHOST_DEVIATION_NO_GHOST, short: 'load a ghost first' };
