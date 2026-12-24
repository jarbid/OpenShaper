// SPDX-License-Identifier: GPL-3.0-or-later
/** A number found by trying: what an edit that is asked for a result turns into an amount. */

/** A result is found to this: a thousandth of a millimetre where it is in cm. */
export const FOUND = 1e-4;
const TRIES = 8;

/**
 * The number at which `off`, how much a result is short of the one asked for, is nothing. From `start` the first guess
 * goes `step` further for every one it is off; each after that along the line through the two before it, and none goes
 * more than `reach` from the start. Where no such number is, it is the last one tried.
 */
export function findValue(
  off: (value: number) => number,
  start: number,
  step: number,
  reach = Infinity,
): number {
  const near = (v: number): number => Math.min(start + reach, Math.max(start - reach, v));
  let [a, short] = [start, off(start)];
  let value = near(start + step * short);
  for (let k = 0; k < TRIES && Math.abs(short) > FOUND; k++) {
    const now = off(value);
    if (now === short) break;
    const next = near(value - (now * (value - a)) / (now - short));
    [a, short, value] = [value, now, next];
  }
  // the last place looked at, which is within the limit
  return a;
}

/** The least two results asked for together are found to, cm; and how far a guess is moved to see which way they go. */
const PAIR_FOUND = 1e-6;
const NUDGE = 1e-4;
const PAIR_TRIES = 30;

/**
 * The two numbers at which both of `off` are nothing, by Newton's method from `start`, whose numbers are about 1 in size.
 * Null where it finds none.
 */
export function findPair(
  off: (a: number, b: number) => readonly [number, number],
  [a, b]: readonly [number, number],
): readonly [number, number] | null {
  for (let k = 0; k < PAIR_TRIES; k++) {
    const [u, v] = off(a, b);
    if (Math.hypot(u, v) < PAIR_FOUND) return [a, b];
    const [ua, va] = off(a + NUDGE, b).map((w, i) => (w - [u, v][i]!) / NUDGE) as [number, number];
    const [ub, vb] = off(a, b + NUDGE).map((w, i) => (w - [u, v][i]!) / NUDGE) as [number, number];
    const det = ua * vb - ub * va;
    a -= (u * vb - ub * v) / det;
    b -= (ua * v - u * va) / det;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  }
  return null;
}
