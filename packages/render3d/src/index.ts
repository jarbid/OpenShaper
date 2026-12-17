/** @openshaper/render3d — Three.js board mesh + 3D scene. */
export { boardCenter, boardGeometry, boardSpan, tessellateAsync, meshToGeometry } from './geometry';
export {
  Board3DView,
  type Board3DViewProps,
  type Board3DMode,
  type LightingPreset,
  type MaterialPreset,
  type CameraCommand,
  type CameraPresetId,
  type AnalysisMode,
  type CameraPose,
} from './Board3DView';
export { Guides3D } from './Guides3D';
export { RefPoints3D, refPointMarks, type RefPointMark } from './RefPoints3D';
export { guideLines, type GuideLine, type GuideLines } from './guide-lines';
export { useBoardOffset, type BoardPlacement } from './use-board-offset';
export { STUDIO_RIGS } from './studio-presets';
export { createReelRenderer, type ReelRenderer, type ReelRendererOptions } from './reel-renderer';
