// SPDX-License-Identifier: GPL-3.0-or-later
/** Orbit inertia: a release velocity that decays exponentially until it is imperceptible. */
export interface Inertia {
  /** Angular velocity, radians per second, azimuth and elevation. */
  vx: number;
  vy: number;
}

/** Time for the velocity to halve (seconds). */
export const INERTIA_HALF_LIFE = 0.12;
/** Below this speed (rad/s) the motion stops. */
export const INERTIA_STOP_SPEED = 0.02;

/**
 * Advance by `dt` seconds: the rotation to apply this step and the decayed velocity.
 * Closed-form, so the result does not depend on the frame rate.
 */
export function stepInertia(
  v: Inertia,
  dt: number,
  halfLife = INERTIA_HALF_LIFE,
): { dAzimuth: number; dElevation: number; next: Inertia; settled: boolean } {
  const lambda = Math.LN2 / halfLife;
  const decay = Math.exp(-lambda * dt);
  // Integral of v·e^(−λt) over the step.
  const dist = (1 - decay) / lambda;
  const next = { vx: v.vx * decay, vy: v.vy * decay };
  return {
    dAzimuth: v.vx * dist,
    dElevation: v.vy * dist,
    next,
    settled: Math.hypot(next.vx, next.vy) < INERTIA_STOP_SPEED,
  };
}
