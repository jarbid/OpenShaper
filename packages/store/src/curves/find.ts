// SPDX-License-Identifier: GPL-3.0-or-later
/** A number found by trying: what an edit that is asked for a result turns into an amount. */

/** A result is found to this: a thousandth of a millimetre where it is in cm. */
export const FOUND = 1e-4;
const TRIES = 8;

/**
 * The number at which `off`, how much a result is short of the one asked for, is nothing. From `start` the first guess
 * goes `step` further for every one it is off; each after that along the line through the two before it.
 */
export function findValue(off: (value: number) => number, start: number, step: number): number {
  let [a, short] = [start, off(start)];
  let value = start + step * short;
  for (let k = 0; k < TRIES && Math.abs(short) > FOUND; k++) {
    const now = off(value);
    if (now === short) break;
    const next = value - (now * (value - a)) / (now - short);
    [a, short, value] = [value, now, next];
  }
  // the last place looked at, which is within the limit
  return a;
}
