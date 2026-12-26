// SPDX-License-Identifier: GPL-3.0-or-later
/** The looks that say something about the surface, and where a computed one stands. Pure. */
import { DIVERGING_RAMP, SEQUENTIAL_RAMP } from './analysis-palette';
import type { CurvatureScale } from './curvature-scale';

export type ExactAnalysisMode = 'mean-curvature' | 'gaussian-curvature' | 'rail-radius';

/** The deviation maps: a board against a ghost, or an external surface against the classic one. */
export type DeviationAnalysisMode = 'ghost-deviation' | 'nurbs-deviation';

/** The modes computed in a worker, which report where they stand (`AnalysisStatus`). */
export type ComputedAnalysisMode = ExactAnalysisMode | DeviationAnalysisMode;

/**
 * Surface-analysis overlay (replaces the shaded material). `patches` colours the board by its
 * parts (`patches.ts`); it is a lit look, not an analysis, and needs a surface that has patches
 * (the rails engine's): on any other it draws as `none`. `levels` draws lines at equal steps of height over a surface
 * that says how high it is over its board's centre line (`BoardSurface.heights`).
 */
export type AnalysisMode =
  | 'none'
  | 'zebra'
  | 'curvature'
  | 'slope'
  | 'patches'
  | 'levels'
  | ComputedAnalysisMode;

export const isExactAnalysis = (mode: AnalysisMode): mode is ExactAnalysisMode =>
  mode === 'mean-curvature' || mode === 'gaussian-curvature' || mode === 'rail-radius';

export const isDeviationAnalysis = (mode: AnalysisMode): mode is DeviationAnalysisMode =>
  mode === 'ghost-deviation' || mode === 'nurbs-deviation';

/**
 * Default half-width (cm) of the deviation map's colour band: full colour at ±5 mm.
 * The app passes the user's own setting; this is only the view's fallback.
 */
export const DEFAULT_DEVIATION_BAND = 0.5;

/**
 * Where a computed analysis stands, for the view (which surface to draw) and for the
 * app (the legend and the "Computing…" indicator).
 */
export type AnalysisStatus =
  | { readonly state: 'off' }
  /**
   * Waiting for the worker. An exact mode: on first selection, and after every edit
   * until the fit lands. The deviation: until there is a result for this ghost.
   */
  | { readonly state: 'computing'; readonly mode: ComputedAnalysisMode }
  /** The board has a concave (swallow / fish) tail, which the fit does not model. */
  | {
      readonly state: 'unavailable';
      readonly mode: ExactAnalysisMode;
      readonly reason: 'concave-tail';
    }
  /** No ghost board is loaded, so there is nothing to measure against. */
  | {
      readonly state: 'unavailable';
      readonly mode: 'ghost-deviation';
      readonly reason: 'no-ghost';
    }
  /** There is no external surface on screen (not converted yet, or the classic one is shown). */
  | {
      readonly state: 'unavailable';
      readonly mode: 'nurbs-deviation';
      readonly reason: 'no-surface';
    }
  | { readonly state: 'failed'; readonly mode: ComputedAnalysisMode; readonly message: string }
  | {
      readonly state: 'ready';
      readonly mode: ExactAnalysisMode;
      readonly scale: CurvatureScale;
      /** The colours the hull is painted with, low to high. */
      readonly ramp: readonly string[];
    }
  | ReadyDeviation<'ghost-deviation'>
  | ReadyDeviation<'nurbs-deviation'>;

/** A deviation map that is ready to show. */
interface ReadyDeviation<M extends DeviationAnalysisMode> {
  readonly state: 'ready';
  readonly mode: M;
  /** Full colour at ± this many cm; beyond it the colour saturates. */
  readonly band: number;
  /** The smallest and largest deviation on the board shown (cm); null with no data. */
  readonly range: readonly [number, number] | null;
  /**
   * The map (and `range`) is an earlier board's, or the same board's at another
   * mesh quality: the board on screen is still being measured.
   */
  readonly stale: boolean;
  /** The colours the hull is painted with, less foam to more. */
  readonly ramp: readonly string[];
  /** The two greys striped where there is no data (past the ghost's ends, the tips). */
  readonly stripes: readonly [string, string];
}

export const ANALYSIS_OFF: AnalysisStatus = { state: 'off' };

/** The colour ramp a mode is painted with. */
export const rampFor = (mode: ExactAnalysisMode): readonly string[] =>
  mode === 'rail-radius' ? SEQUENTIAL_RAMP : DIVERGING_RAMP;

/** Whether two statuses would show the same thing (so a report can be skipped). */
export const sameStatus = (a: AnalysisStatus, b: AnalysisStatus): boolean => {
  if (a.state !== b.state) return false;
  if (a.state === 'off' || b.state === 'off') return true;
  if (a.mode !== b.mode) return false;
  if (a.state === 'failed' && b.state === 'failed') return a.message === b.message;
  if (a.state === 'ready' && b.state === 'ready') {
    if ('band' in a && 'band' in b) {
      return a.band === b.band && a.range === b.range && a.stale === b.stale;
    }
    if ('scale' in a && 'scale' in b) return a.scale === b.scale;
  }
  return true;
};
