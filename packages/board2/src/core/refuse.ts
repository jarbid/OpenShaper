// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Why a stored board has no surface. A board is refused, never patched up: the reason names the place in the
 * shaper's words, and the caller keeps the last good surface.
 */
import { DEFAULT_TOLERANCES } from '@openshaper/geom';
import type { Side } from './types';

export type CurvesRefusal =
  /** A curve's points are missing, out of order or not numbers. */
  | 'points'
  /** The outline: a radius that does not fit its corner, or a line that leaves the board's half. */
  | 'outline'
  /** A rail number runs outside its range. */
  | 'rail'
  /** A hard edge: its places are out of order or too close together, or it lies over another. */
  | 'edges'
  /** The edge of a notch: a number runs outside its range, or the tail is not cut inward. */
  | 'notch'
  /** A contour of the bottom: its places are out of order or too close together, or it is too narrow. */
  | 'contours'
  /** A fin with no size, or off the board. */
  | 'fins'
  /** The deck and the bottom: they meet, or a line is asked for past its reach. */
  | 'heights'
  /** Something turns too sharply for the surface to follow it within the budget. */
  | 'detail'
  | 'folded'
  | 'failed';

/** Thrown inside the build and turned into its result (build.ts). */
export class Refused extends Error {
  constructor(
    readonly code: CurvesRefusal,
    message: string,
    /** Where, cm from the tail. */
    readonly at?: number,
  ) {
    super(message);
    this.name = 'Refused';
  }
}

/** Runs what is worked out for one of two different sides. A refusal in it names the side. */
export function onSide<T>(side: Side, f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    const { code, message, at } = e;
    throw new Refused(
      code,
      `On the ${side} side, ${message[0]!.toLowerCase()}${message.slice(1)}`,
      at,
    );
  }
}

/** A value resting on its limit keeps to it: what is stored are shares, and turning them into cm rounds. */
export const atLeast = (value: number, limit: number): boolean =>
  value >= limit - DEFAULT_TOLERANCES.point;

export const placeOf = (x: number): string => `${x.toFixed(1)} cm from the tail`;
export const mm = (cm: number): string => `${(10 * cm).toFixed(0)} mm`;
