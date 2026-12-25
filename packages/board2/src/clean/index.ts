// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * `@openshaper/board2/clean`: the new geometry engine (docs/design/live-engine-plan.md). It takes a board's
 * own curves and gives one clean surface per element, and everything the app shows of a board is read off
 * those surfaces: the 3D mesh, the sections, the volume and the areas.
 */
export { buildClean } from './surface';
export type {
  BuildReport,
  CleanFace,
  CleanFaceKind,
  CleanRefusal,
  CleanResult,
  CleanSurface,
  SeamReading,
} from './surface';
export { CLEAN_FACE, meshClean } from './mesh';
export type { CleanMesh } from './mesh';
export { measureClean } from './measure';
export type { CleanMeasure } from './measure';
export { measuredNumbers, numbersAt, shapeNumbers } from './numbers';
export type { MeasuredNumbers, PlaceNumbers, ShapeNumbers } from './numbers';
export { areaClean, cutClean, probeClean, sectionClean, volumeAlong } from './section';
export type { CleanCut, SectionMark } from './section';
export { CLEAN_BUDGET, DRAG_DISPLAY } from './budget';
export type { Detail } from './budget';
export { drawBoard, heightAt } from './drawing';
export type { BoardDrawing, DrawnCut } from './drawing';
export { planBands } from './bands';
export type { BandPlace, BandPlan, BandsAsk, Flat, HandMarks } from './bands';
export { stepOf } from './step';
export { stlOf } from './stl';
