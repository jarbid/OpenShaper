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
  type AnalysisInfo,
  type AnalysisProbe,
  type CameraPose,
  type NavCommand,
  type NavMode,
  type NavState,
  type NavView,
} from './Board3DView';
export type { Insets } from './navigation';
export {
  DEFAULT_ANALYSIS,
  fieldOf,
  type AnalysisField,
  type AnalysisSettings,
  type CurvatureChannel,
  type FieldRange,
  type ZebraDirection,
  type ZebraFrame,
} from './analysis';
export { VALIDITY_COLORS } from './ValidityOverlay';
export { SHAPING_LINE_COLORS } from './ShapingLines3D';
export { DEFAULT_SHAPING_LINES, type ShapingLinesSettings } from './analysis-settings';
export { Guides3D } from './Guides3D';
export { RefPoints3D, refPointMarks, type RefPointMark } from './RefPoints3D';
export { guideLines, type GuideLine, type GuideLines } from './guide-lines';
export { useBoardOffset, type BoardPlacement } from './use-board-offset';
export { STUDIO_RIGS } from './studio-presets';
export { renderBoardImage, type ImageView, type RenderImageOptions } from './render-image';
export {
  DEFAULT_GRAPHICS,
  GRAPHICS_PRESETS,
  MAX_DECALS,
  MAX_STRIPES,
  sanitizeGraphics,
  type Decal,
  type DecalShape,
  type GraphicsSettings,
  type GraphicsSide,
  type Stripe,
  type StripeRails,
  type Zone,
} from './graphics-settings';
