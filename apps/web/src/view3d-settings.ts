// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * 3D view settings: the type, its defaults, and the option lists the controls
 * render from.
 *
 * Deliberately free of React, so `view-state.ts` can sanitise a persisted blob
 * against these values without pulling the component tree into its tests.
 */
import {
  DEFAULT_ANALYSIS,
  DEFAULT_SHAPING_LINES,
  type AnalysisMode,
  type AnalysisSettings,
  type ShapingLinesSettings,
} from '@openshaper/render3d/analysis-settings';
import type {
  Board3DMode,
  LightingPreset,
  MaterialPreset,
  NavMode,
  NavView,
} from '@openshaper/render3d';

/** Viewport mesh density. Maps to a kernel target face size (cm) — smaller = finer. */
export type MeshQuality = 'draft' | 'standard' | 'fine';

export const MODE_3D: { value: Board3DMode; label: string }[] = [
  { value: 'shaded', label: 'Shaded' },
  { value: 'shaded-wire', label: '+Wire' },
  { value: 'wireframe', label: 'Wire' },
  { value: 'normals', label: 'Normals' },
];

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

export const ANALYSIS_3D: { value: AnalysisMode; label: string }[] = [
  { value: 'none', label: 'No analysis' },
  { value: 'zebra', label: 'Zebra' },
  { value: 'curvature', label: 'Curvature' },
  { value: 'slope', label: 'Slope' },
  { value: 'concave', label: 'Concave depth' },
];

export const ZEBRA_DIRECTIONS: { value: AnalysisSettings['zebra']['direction']; label: string }[] =
  [
    { value: 'horizontal', label: 'Horizontal' },
    { value: 'vertical', label: 'Vertical' },
    { value: 'diagonal', label: 'Diagonal' },
  ];

export const ZEBRA_FRAMES: { value: AnalysisSettings['zebra']['frame']; label: string }[] = [
  { value: 'board', label: 'Fixed to board' },
  { value: 'view', label: 'Follows view' },
];

export const CURVATURE_CHANNELS: { value: AnalysisSettings['curvatureChannel']; label: string }[] =
  [
    { value: 'mean', label: 'Signed (convex / concave)' },
    { value: 'max', label: 'Maximum magnitude' },
  ];

export const RAIL_SIDES: { value: ShapingLinesSettings['rails']; label: string }[] = [
  { value: 'both', label: 'Both rails' },
  { value: 'left', label: 'Left rail' },
  { value: 'right', label: 'Right rail' },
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
export interface View3DSettings {
  mode: Board3DMode;
  lighting: LightingPreset;
  material: MaterialPreset;
  color: string;
  analysis: AnalysisSettings;
  meshQuality: MeshQuality;
  /** Draw the stringer plane's silhouette on the hull. */
  showStringer: boolean;
  /** Draw a ring at every real cross-section, the active one highlighted. */
  showSections: boolean;
  /** Draw the fins. */
  showFins: boolean;
  /** Skeleton view: hull hidden; sections, key lines and fin outlines stand in for it. */
  skeleton: boolean;
  /** Shaping lines drawn on the hull (or the skeleton). */
  shapingLines: ShapingLinesSettings;
  /** Orbit mode: board-up never rolls; free turns any way. */
  navMode: NavMode;
  /** Keep turning after a flick (never under reduced motion). */
  inertia: boolean;
  /** Named camera views, newest last. */
  savedViews: SavedView[];
}

/** A named camera view the user can return to. */
export interface SavedView {
  name: string;
  view: NavView;
}

export const DEFAULT_VIEW_3D: View3DSettings = {
  mode: 'shaded',
  lighting: 'studio',
  material: 'gloss',
  color: '#E8EEF5',
  analysis: DEFAULT_ANALYSIS,
  meshQuality: 'standard',
  showStringer: false,
  showSections: false,
  showFins: true,
  skeleton: false,
  shapingLines: DEFAULT_SHAPING_LINES,
  navMode: 'boardUp',
  inertia: true,
  savedViews: [],
};
