// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * `@openshaper/store/curves`: the store of the new engine's board and its pure edits. Imports the types of
 * `@openshaper/board2` only, never engine code.
 */
export {
  createCurvesStore,
  type CurvesHistoryEntry,
  type CurvesState,
  type CurvesStore,
} from './curves-store';
export {
  addPoint,
  APART,
  middleThickness,
  moveDeckPoint,
  moveRockerPoint,
  placeForPoint,
  removePoint,
  rockerRise,
  setEndRocker,
  setPointRise,
  setThickness,
  type CurveReader,
  type ReadCurve,
} from './edits';
export {
  nearestRocker,
  ROCKER_CHOICES,
  SAME_HEIGHT,
  usualRocker,
  type BoardEnd,
  type RockerPresetId,
} from '../rocker-numbers';
