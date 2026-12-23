// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck and the bottom of a notched tail: a swallow, a fish, a crescent (docs/design/clean-notch.md).
 *
 * The ring runs round the notch, and a panel's tail edge is the ring's own foot from one tip round the
 * walls and the crotch to the other. Nothing is trimmed, and its corners are found as every panel's are
 * (corners.ts). One thing differs from a plain tail: the panel's lines ease into the notch over `NOTCH.blend`
 * notch depths, never less than a plain tail's `FILL_BLEND`.
 */
import { surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { NOTCH } from './budget';
import { FILL_BLEND } from './fills';
import type { Stretch } from './faces';

/** Whether a half outline ends in a notch: a crotch on the stringer, or a wall that does not cross it. */
export const isNotched = (stretches: readonly Stretch[]): boolean =>
  stretches.some((s) => s.kind === 'crotch' || (s.kind === 'wall' && s.s1 < 1));

/** How far a notched panel's lines ease into the notch (module comment), from the panel's tail corner `sT` on the foot `vFoot`. */
export function notchBlend(band: NurbsSurface, vFoot: number, sT: number): number {
  const depth = surfacePoint(band, 1, vFoot).x - surfacePoint(band, sT, vFoot).x;
  return Math.max(FILL_BLEND, NOTCH.blend * depth);
}
