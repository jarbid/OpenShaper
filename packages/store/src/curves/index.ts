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
  totalWidth,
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
export {
  addWing,
  chooseWings,
  readWingChoice,
  readWings,
  removeWing,
  setWing,
  setWings,
  usualWings,
  withoutWings,
  type FoundWing,
  type Wing,
  type WingRead,
} from './wing-edits';
export { WING_CHOICES, WING_RANGE, type WingPresetId } from './wing-numbers';
export { readTail, setTail, spoiltTails, type TailRead } from './tail-edits';
export { TAIL_CHOICES, type TailPresetId } from './tail-choices';
export { readNotch, setNotch, type NotchEnd, type NotchRead, type NotchShape } from './notch-edits';
export { NOTCH_CHOICES, usualNotch, type NotchPresetId } from './notch-numbers';
export { DECK_FALL, readDeck, setDeck, type DeckRead } from './deck-edits';
export {
  finsOf,
  FIRST_SYSTEM,
  joinFin,
  outlineOn,
  partnerOf,
  readFins,
  splitFin,
  setFins,
  type FinNumber,
  type FinSystem,
  type LongBox,
} from './fin-edits';
export { FIN_CHOICES, type FinPresetId } from './fin-numbers';
export { DECK_CHOICES, type DeckPresetId } from '../deck-choices';
export {
  addEdge,
  edgeOr,
  moreEdges,
  moveEdge,
  moveMoreEdge,
  pullMoreEdge,
  removeMoreEdge,
  roomForEdge,
  roundEnd,
  setEdgeHard,
  setMoreEdgeHard,
  tailEdge,
  type EdgeEnd,
} from './edge-edits';
export { type PlaceName, type PlacesEnd } from './places';
export { readRails, setRails, type RailRead } from './rail-edits';
export { RAIL_CHOICES, RAIL_PLACES, USUAL_RAILS, type RailRow } from './rail-numbers';
export { type RailPresetId } from '../rail-choices';
export {
  addPlace,
  placesOf,
  RAIL_NUMBERS,
  RAIL_RANGE,
  removePlace,
  sectionValue,
  setSectionValue,
  type RailNumber,
  type SectionCurve,
  type SectionPart,
} from './section-edits';
export {
  CHANNEL_CHOICES,
  channelPoints,
  channelsIn,
  channelWidths,
  readChannels,
  readSet,
  type ChannelProfile,
  type ChannelSet,
} from './channel-edits';
export type { ChannelPresetId } from './bottom-numbers';
export { SAME_HEIGHT, type BoardEnd } from '../rocker-numbers';
export { nearestRocker, ROCKER_CHOICES, usualRocker, type RockerPresetId } from './rocker-list';
export { BOTTOM_CHOICES, type BottomPresetId } from '../bottom-choices';
export { USUAL_BOTTOMS, type ContourKind } from './bottom-numbers';
export {
  addContour,
  CONTOUR_PLACES,
  contourAt,
  contourDepth,
  contourName,
  contoursIn,
  moveContour,
  moveContourEnd,
  readBottom,
  removeContour,
  runsOff,
  setBottom,
  setContourDepth,
  setContourSize,
  setRunsOff,
  type BottomRead,
  type ContourEnd,
  type ContourPlace,
  type ContourSize,
} from './bottom-edits';
export { readSideTail, sideAlone, type Sided, type SidedPart } from './side-edits';
export { RESIZE_RANGE, resizeBoard, type Resize } from './resize-edits';
