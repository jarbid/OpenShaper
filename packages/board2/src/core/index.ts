// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * `@openshaper/board2/core`: the engine of the stored curves (docs/design/core-design.md). A board is a short list
 * of curves; {@link buildCurves} gives its one surface, and the mesh, the sections and the measures of
 * `@openshaper/board2/clean` are read off that. {@link draftCurves} gives the same surface unchecked, to be drawn
 * while the board is dragged.
 */
export { buildCurves, draftCurves } from './build';
export type { CurvesDraft, CurvesReport, CurvesResult, CurvesSurface } from './build';
export { lineWidthAt, notchSlope, railAt } from './reading';
export type { NotchHold, NotchSlope, RailThere } from './reading';
export type { CurvesKnots, EdgeKnots, PanelKnots } from './knots';
export type { CurvesRefusal } from './refuse';
export type { Foam, Thinnest } from './foam';
export type {
  Contour,
  CrossLine,
  CurvePoint,
  CurvePoints,
  CurvesBoard,
  Fin,
  FinSet,
  HardEdge,
  NotchEdge,
  OtherSide,
  OutlineCurve,
  OutlinePart,
  OutlinePoint,
  Places,
  RailCurves,
  Side,
} from './types';
export { differs, sideOf } from './sides';
export type { FinPlan } from './fin-plan';
export { standFins } from './fins';
export type { FinBody, FinWarning } from './fins';
export type { Figure, Layer, Piece } from './fin-boxes';
export { figurePieces } from './fin-boxes';
export { boxOutline, planFins } from './fin-plan';
