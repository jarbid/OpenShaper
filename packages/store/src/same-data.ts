// SPDX-License-Identifier: GPL-3.0-or-later
/** Two numbers (cm, degrees) that differ by less are the same number written twice. */
const SAME_NUMBER = 1e-9;

/**
 * Whether two pieces of a board hold the same data: numbers to rounding, everything else exactly. An edit computed afresh
 * uses it to hand back the board it was given when it changes nothing, so that it is no undo step.
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= SAME_NUMBER;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a) as (keyof typeof a)[];
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && sameData(a[k], b[k]))
  );
}
