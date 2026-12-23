// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * `@openshaper/board2/core`: the engine of the stored curves (docs/design/core-design.md). A board is a short list
 * of curves; {@link buildCurves} gives its one surface, and the mesh, the sections and the measures of
 * `@openshaper/board2/clean` are read off that.
 */
export { buildCurves } from './build';
export type { CurvesReport, CurvesResult, CurvesSurface } from './build';
export type { CurvesKnots, EdgeKnots, PanelKnots } from './knots';
export type { CurvesRefusal } from './refuse';
export type {
  CrossLine,
  CurvePoint,
  CurvePoints,
  CurvesBoard,
  HardEdge,
  OutlineCurve,
  OutlinePart,
  OutlinePoint,
  RailCurves,
} from './types';
