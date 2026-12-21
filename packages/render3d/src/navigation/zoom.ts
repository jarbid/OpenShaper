// SPDX-License-Identifier: GPL-3.0-or-later
import { add, scale, type V3 } from './vec';
import { rightOf, translate, trueUpOf, type Pose } from './pose';

/** Zoom limits as a multiple of the fit-board scale (pixels per cm). */
export interface ZoomLimits {
  min: number;
  max: number;
}
export const DEFAULT_ZOOM_LIMITS: ZoomLimits = { min: 0.25, max: 40 };

/** An orthographic view: pose plus `scale` in pixels per world cm. */
export interface OrthoView {
  pose: Pose;
  scale: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/**
 * Zoom by `factor` keeping the world point under the cursor fixed on screen.
 * `cursor` is in pixels from the viewport's top-left. The scale is clamped to
 * `[min, max] × referenceScale`; a clamped zoom still keeps the cursor point fixed.
 */
export function zoomAbout(
  view: OrthoView,
  viewport: Viewport,
  cursor: { x: number; y: number },
  factor: number,
  referenceScale: number,
  limits: ZoomLimits = DEFAULT_ZOOM_LIMITS,
): OrthoView {
  const next = Math.max(
    limits.min * referenceScale,
    Math.min(limits.max * referenceScale, view.scale * factor),
  );
  if (next === view.scale) return view;
  const dx = cursor.x - viewport.width / 2;
  const dy = viewport.height / 2 - cursor.y;
  // World offset of the cursor from the view centre, before and after; shift by the difference.
  const k = 1 / view.scale - 1 / next;
  const shift: V3 = add(scale(rightOf(view.pose), dx * k), scale(trueUpOf(view.pose), dy * k));
  return { pose: translate(view.pose, shift), scale: next };
}

/** The scale as a percentage of the fit-board scale (the on-screen readout). */
export const zoomPercent = (view: OrthoView, referenceScale: number): number =>
  Math.round((view.scale / referenceScale) * 100);
