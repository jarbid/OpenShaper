// SPDX-License-Identifier: GPL-3.0-or-later
import { ROUNDING } from '../clean/budget';

/**
 * Where a number comes to nothing between two places where its signs differ, to rounding. Each step reads it once: by the
 * parabola through the last three values, laid on its side, where that is safe, and by halving where it is not
 * (T. R. Chandrupatla, 1997). It takes about ten steps where halving alone takes fifty.
 */
export function rootOf(f: (t: number) => number, from: number, to: number): number {
  let [b, a] = [from, to];
  let [fb, fa] = [f(b), f(a)];
  if (fb === 0) return b;
  if (fa !== 0 && fa > 0 === fb > 0) throw new Error('rootOf: its signs do not differ');
  let [c, fc] = [a, fa];
  let t = 0.5;
  while (fa !== 0) {
    const x = a + t * (b - a);
    const fx = f(x);
    if (fx > 0 === fa > 0) [c, fc] = [a, fa];
    else [c, fc, b, fb] = [b, fb, a, fa];
    [a, fa] = [x, fx];
    const least = (2 * ROUNDING * Math.max(Math.abs(a), Math.abs(b))) / Math.abs(b - a);
    if (!(least < 0.5)) return Math.abs(fa) < Math.abs(fb) ? a : b;
    const across = (a - b) / (c - b);
    const up = (fa - fb) / (fc - fb);
    t =
      up * up < across && (1 - up) ** 2 < 1 - across
        ? (fa / (fb - fa)) * (fc / (fb - fc)) +
          ((c - a) / (b - a)) * (fa / (fc - fa)) * (fb / (fc - fb))
        : 0.5;
    t = Math.min(1 - least, Math.max(least, t));
  }
  return a;
}
