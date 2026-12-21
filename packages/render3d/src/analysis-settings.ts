// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Surface-analysis settings: types and defaults only. No three.js and no React, so the
 * web app can import them (view-state sanitising) without pulling in the 3D chunk.
 */
/** Surface-analysis overlay. */
export type AnalysisMode = 'none' | 'zebra' | 'curvature' | 'slope' | 'concave';
export type CurvatureChannel = 'mean' | 'max';
export type ZebraDirection = 'horizontal' | 'vertical' | 'diagonal';
export type ZebraFrame = 'board' | 'view';
/** The scalar a mode reads; zebra has none. */
export type AnalysisField = 'curvature' | 'slope' | 'concave';

export interface AnalysisSettings {
  mode: AnalysisMode;
  /** 0–100: how much the analysis covers the lit surface. */
  opacity: number;
  curvatureChannel: CurvatureChannel;
  /** true = scale to the data. */
  rangeAuto: boolean;
  /** Manual scale extent: radius cm (curvature), degrees (slope), depth cm (concave). */
  range: Record<AnalysisField, number>;
  /** Contour spacing, same units as `range` but for curvature 1/cm; 0 = off. */
  contour: Record<AnalysisField, number>;
  zebra: { direction: ZebraDirection; periodDeg: number; frame: ZebraFrame };
  /** Draw the mesh-validity overlay. */
  validity: boolean;
}

export const DEFAULT_ANALYSIS: AnalysisSettings = {
  mode: 'none',
  opacity: 100,
  curvatureChannel: 'mean',
  rangeAuto: true,
  range: { curvature: 30, slope: 45, concave: 0.5 },
  contour: { curvature: 0, slope: 0, concave: 0 },
  zebra: { direction: 'horizontal', periodDeg: 12, frame: 'board' },
  validity: false,
};

export const fieldOf = (mode: AnalysisMode): AnalysisField | null =>
  mode === 'curvature' || mode === 'slope' || mode === 'concave' ? mode : null;

/** Whether any mode needs the worker's fields. */
export const needsFields = (mode: AnalysisMode): boolean => fieldOf(mode) !== null;

/** The shaping lines drawn over (or, in skeleton view, instead of) the hull. */
export interface ShapingLinesSettings {
  apex: boolean;
  deckEdge: boolean;
  tuck: boolean;
  /** Plan insets (cm) of user-added lines from the outline, both rails. */
  inset: number[];
  rails: 'both' | 'left' | 'right';
}

export const DEFAULT_SHAPING_LINES: ShapingLinesSettings = {
  apex: false,
  deckEdge: false,
  tuck: false,
  inset: [],
  rails: 'both',
};

/** Distinct hues, none shared with the stringer (amber), sections (red) or active ring (cyan). */
export const SHAPING_LINE_COLORS = {
  apex: '#a3e635',
  deckEdge: '#f472b6',
  tuck: '#38bdf8',
  inset: '#c084fc',
} as const;
