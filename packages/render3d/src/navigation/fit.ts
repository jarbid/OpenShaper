// SPDX-License-Identifier: GPL-3.0-or-later
import { add, dot, scale, type V3 } from './vec';
import { rightOf, translate, trueUpOf, type Pose } from './pose';
import type { Viewport } from './zoom';

export interface Box {
  min: V3;
  max: V3;
}

/** Pixels covered by UI (panels, toolbars) that the fit must keep clear. */
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

/** Fraction of the free area left around the subject. */
export const FIT_MARGIN = 0.05;

const corners = (b: Box): V3[] => {
  const out: V3[] = [];
  for (const x of [b.min[0], b.max[0]])
    for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) out.push([x, y, z]);
  return out;
};

/**
 * Pose and scale that frame `box` in the part of the viewport left after `insets`, with
 * `margin` of that area left free. The view direction is kept; only pan and scale change.
 */
export function fitBox(
  pose: Pose,
  box: Box,
  viewport: Viewport,
  insets: Insets = NO_INSETS,
  margin = FIT_MARGIN,
): { pose: Pose; scale: number } {
  const right = rightOf(pose);
  const up = trueUpOf(pose);
  let minR = Infinity;
  let maxR = -Infinity;
  let minU = Infinity;
  let maxU = -Infinity;
  for (const c of corners(box)) {
    const r = dot(c, right);
    const u = dot(c, up);
    minR = Math.min(minR, r);
    maxR = Math.max(maxR, r);
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
  }
  const freeW = Math.max(1, viewport.width - insets.left - insets.right);
  const freeH = Math.max(1, viewport.height - insets.top - insets.bottom);
  const spanR = Math.max(1e-9, maxR - minR);
  const spanU = Math.max(1e-9, maxU - minU);
  const s = Math.min((freeW * (1 - margin)) / spanR, (freeH * (1 - margin)) / spanU);
  // Where the subject's centre should land: the centre of the free area, in pixels from the
  // viewport centre. The view centre must sit at the subject centre minus that, in world units.
  const offsetX = (insets.left - insets.right) / 2;
  const offsetY = (insets.bottom - insets.top) / 2;
  const centreR = (minR + maxR) / 2;
  const centreU = (minU + maxU) / 2;
  const curR = dot(pose.target, right);
  const curU = dot(pose.target, up);
  const shift = add(
    scale(right, centreR - offsetX / s - curR),
    scale(up, centreU - offsetY / s - curU),
  );
  return { pose: translate(pose, shift), scale: s };
}
