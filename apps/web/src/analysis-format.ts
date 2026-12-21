// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Display strings for the surface-analysis legend and readout. Values arrive in the
 * kernel's units (curvature 1/cm, slope degrees, depth cm) and leave in the app's
 * length unit: curvature as a radius, depth as a length, slope in degrees.
 */
import type { AnalysisField, CurvatureChannel } from '@openshaper/render3d/analysis-settings';
import { fmtLen, type LengthUnit } from './format';

/** Curvature below this (1/cm, radius ≈ 100 m) reads as flat. */
const FLAT_CURVATURE = 1e-4;

export const DIVERGING_GRADIENT = 'linear-gradient(to right, #3b6fb6, #f6f6f6, #d95f02)';
export const SEQUENTIAL_GRADIENT =
  'linear-gradient(to right, #440154, #3b528b, #21918c, #5eca62, #fde725)';

/** A curvature as the radius it bends with. */
export const fmtRadius = (kappa: number, u: LengthUnit): string =>
  Math.abs(kappa) < FLAT_CURVATURE ? 'flat' : `r ${fmtLen(1 / Math.abs(kappa), u)}`;

export const fmtDepth = (cm: number, u: LengthUnit): string =>
  `${cm < 0 ? '−' : '+'}${fmtLen(Math.abs(cm), u)}`;

/** One value of the active field, with its unit. NaN (a masked vertex) reads as a dash. */
export function formatAnalysisValue(
  field: AnalysisField,
  value: number,
  channel: CurvatureChannel,
  u: LengthUnit,
): string {
  if (!Number.isFinite(value)) return '—';
  if (field === 'slope') return `${value.toFixed(1)}°`;
  if (field === 'concave') return Math.abs(value) < 5e-4 ? '0' : fmtDepth(value, u);
  if (channel === 'max' || Math.abs(value) < FLAT_CURVATURE) return fmtRadius(value, u);
  return `${value > 0 ? 'convex' : 'concave'} ${fmtRadius(value, u)}`;
}

export interface LegendSpec {
  gradient: string;
  min: string;
  mid?: string;
  max: string;
  /** What the sign means, when the scale is signed. */
  hint?: string;
}

/** The legend's text and bar for a resolved scale. */
export function legendFor(
  field: AnalysisField,
  extent: number,
  diverging: boolean,
  u: LengthUnit,
): LegendSpec {
  if (field === 'slope') {
    return { gradient: SEQUENTIAL_GRADIENT, min: '0°', max: `${Number(extent.toFixed(1))}°` };
  }
  if (field === 'concave') {
    return {
      gradient: DIVERGING_GRADIENT,
      min: fmtDepth(-extent, u),
      mid: '0',
      max: fmtDepth(extent, u),
      hint: '+ hollow (concave bottom) · − belly',
    };
  }
  if (diverging) {
    return {
      gradient: DIVERGING_GRADIENT,
      min: `concave ${fmtRadius(extent, u)}`,
      mid: 'flat',
      max: `convex ${fmtRadius(extent, u)}`,
    };
  }
  return { gradient: SEQUENTIAL_GRADIENT, min: 'flat', max: fmtRadius(extent, u) };
}

/** True when the analysed mesh is too coarse to trust tight radii. */
export const UNDER_RESOLVED_EDGE_CM = 1.5;
export const isUnderResolved = (medianEdge: number): boolean => medianEdge > UNDER_RESOLVED_EDGE_CM;
