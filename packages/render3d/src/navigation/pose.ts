// SPDX-License-Identifier: GPL-3.0-or-later
import { add, cross, dot, normalize, rotate, rotateAbout, sub, type V3 } from './vec';

/** An orthographic camera: where it sits, what it looks at, and which way is up. */
export interface Pose {
  position: V3;
  target: V3;
  up: V3;
}

/** The board's up: +z in kernel coordinates (deck side). */
export const WORLD_UP: V3 = [0, 0, 1];

/** Elevation limit for board-up orbit, so the view never reaches the pole (radians). */
export const MAX_ELEVATION = (89 * Math.PI) / 180;

export const viewDirection = (p: Pose): V3 => normalize(sub(p.target, p.position));
export const rightOf = (p: Pose): V3 => normalize(cross(viewDirection(p), p.up));
export const trueUpOf = (p: Pose): V3 => normalize(cross(rightOf(p), viewDirection(p)));

/** Angle of the view direction above (+) or below (−) the horizontal plane. */
export const elevationOf = (p: Pose, worldUp: V3 = WORLD_UP): number =>
  Math.asin(Math.max(-1, Math.min(1, -dot(viewDirection(p), worldUp))));

/**
 * Board-up orbit about `pivot`: azimuth turns about the world up axis, elevation about the
 * camera's right axis, clamped short of the poles. The up vector is reset to the world up,
 * so the horizon never rolls — whatever the sequence of drags.
 */
export function orbitBoardUp(
  pose: Pose,
  pivot: V3,
  dAzimuth: number,
  dElevation: number,
  worldUp: V3 = WORLD_UP,
): Pose {
  let { position, target } = pose;
  // Azimuth about the world up axis through the pivot.
  position = rotateAbout(position, pivot, worldUp, dAzimuth);
  target = rotateAbout(target, pivot, worldUp, dAzimuth);
  let next: Pose = { position, target, up: worldUp };
  // Elevation about the (new) right axis, clamped.
  const e = elevationOf(next, worldUp);
  const clamped = Math.max(-MAX_ELEVATION, Math.min(MAX_ELEVATION, e + dElevation)) - e;
  const right = rightOf(next);
  position = rotateAbout(position, pivot, right, -clamped);
  target = rotateAbout(target, pivot, right, -clamped);
  next = { position, target, up: worldUp };
  return next;
}

/**
 * Free orbit about `pivot`: a rigid rotation of the whole camera (position, target and up),
 * `dYaw` about the camera's up and `dPitch` about its right axis. No horizon is kept.
 */
export function orbitFree(pose: Pose, pivot: V3, dYaw: number, dPitch: number): Pose {
  const upAxis = trueUpOf(pose);
  const rightAxis = rightOf(pose);
  const turn = (p: V3): V3 =>
    rotateAbout(
      rotateAbout(p, pivot, upAxis, dYaw),
      pivot,
      rotate(rightAxis, upAxis, dYaw),
      dPitch,
    );
  return {
    position: turn(pose.position),
    target: turn(pose.target),
    up: sub(turn(add(pose.position, pose.up)), turn(pose.position)),
  };
}

/** Level view: remove roll, keeping the view direction (Free orbit → board-up). */
export function levelUp(pose: Pose, worldUp: V3 = WORLD_UP): Pose {
  const d = viewDirection(pose);
  // A view straight along the up axis has no horizon; keep the current up there.
  if (Math.abs(dot(d, worldUp)) > 1 - 1e-9) return pose;
  return { ...pose, up: worldUp };
}

/** Distance from the camera to its target, preserved by every operation here. */
export const eyeDistance = (p: Pose): number => Math.hypot(...sub(p.target, p.position));

/** Translate a pose by `delta`. */
export const translate = (p: Pose, delta: V3): Pose => ({
  ...p,
  position: add(p.position, delta),
  target: add(p.target, delta),
});
