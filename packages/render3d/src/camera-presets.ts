// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Camera presets for the 3D viewport, as data and pure maths.
 *
 * Directions point from the orbit target towards the camera, in board axes
 * (X tail→nose, Y rail→rail, Z up). The two sightlines look along the stringer the way
 * a shaper sights down a blank, a few degrees above the surface so the longitudinal
 * reflection strips run straight down the concaves.
 */
import { upForViewDirection } from './view-framing';

export type CameraPresetId =
  | 'hero'
  | 'sight-nose'
  | 'sight-tail'
  | 'top'
  | 'bottom'
  | 'side'
  | 'station';

type Vec3 = [number, number, number];

const normalize = (v: Vec3): Vec3 => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};

/** The unit direction (target → camera) a preset looks from. `station` keeps the 3/4 angle. */
export const PRESET_DIRECTION: Record<CameraPresetId, Vec3> = {
  hero: normalize([0, -1, 0.45]),
  // Eye at the nose, looking tail-ward: sights down the bottom and the rail line.
  'sight-nose': normalize([1, -0.06, 0.12]),
  // Eye at the tail, looking nose-ward: the classic blank-sighting view.
  'sight-tail': normalize([-1, -0.06, 0.12]),
  top: [0, 0, 1],
  bottom: [0, 0, -1],
  side: [0, -1, 0],
  station: normalize([0.55, -1, 0.35]),
};

export interface CameraGoal {
  direction: Vec3;
  up: Vec3;
  /** Orbit target in the centred hull's frame; null keeps the current target. */
  target: Vec3 | null;
}

/**
 * Where a preset sends the camera.
 *
 * `station` needs `stationX` (board cm) and `centerX`, the hull's bounding-box centre
 * on X (the hull is centred, so a station sits at `stationX - centerX`); it targets that
 * slice. Every other preset recentres on the hull so a sightline always runs down the
 * middle of the board.
 */
export function cameraGoal(
  id: CameraPresetId,
  opts: { stationX?: number | null; centerX?: number } = {},
): CameraGoal {
  const direction = PRESET_DIRECTION[id];
  const up = upForViewDirection({ z: direction[2] });
  if (id === 'station' && opts.stationX != null && Number.isFinite(opts.stationX)) {
    return { direction, up, target: [opts.stationX - (opts.centerX ?? 0), 0, 0] };
  }
  return { direction, up, target: [0, 0, 0] };
}

/** Smooth start and finish: the "damped" feel without a per-frame spring. */
export const easeInOutCubic = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
};

/** Seconds a preset flight takes. Short: it is a reframe, not a cutscene. */
export const FLIGHT_SECONDS = 0.45;
