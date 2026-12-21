// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The three.js-free half of the graphics layer: painting a design to a 2D canvas, the
 * plan-view mapping and the image decoder cache. A separate entry (`@openshaper/render3d/graphics`)
 * so the flat designer canvas can use it without pulling the 3D stack into the main bundle.
 */
export {
  apexLinesOf,
  graphicsPlanRect,
  graphicsTexturePx,
  paintGraphicsSide,
  GRAPHICS_TEXTURE_PX,
  GRAPHICS_TEXTURE_PX_COMPACT,
} from './graphics-paint';
export {
  decalImageAspect,
  getDecalImage,
  importImageFile,
  onDecalImageLoaded,
  IMPORT_MAX_PX,
} from './graphics-images';
export {
  fitImage,
  outlineLoop,
  planMap,
  smoothPolyline,
  type PlanMap,
  type Rect as PlanRect,
} from './graphics-geometry';
