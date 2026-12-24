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
  addOutlinePoint,
  boardWidth,
  canRemoveOutlinePoint,
  endWidth,
  moveOutlinePoint,
  placeForOutlinePoint,
  removeOutlinePoint,
  setCorner,
  setEndWidth,
  setLength,
  setWidth,
  spoiltWidths,
} from './outline-edits';
export {
  END_WIDTH,
  FROM_END,
  nearestWidth,
  SAME_WIDTH,
  WIDTH_CHOICES,
  type WidthPresetId,
} from './outline-numbers';
export { railBends, SOFT_BUMP } from './rail-bends';
export { readTail, setTail, spoiltTails, type TailRead } from './tail-edits';
export { TAIL_CHOICES, type TailPresetId } from '../tail-choices';
export { SAME_HEIGHT, type BoardEnd } from '../rocker-numbers';
export { nearestRocker, ROCKER_CHOICES, usualRocker, type RockerPresetId } from './rocker-list';
