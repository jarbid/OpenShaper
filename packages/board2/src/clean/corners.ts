// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A panel's four corners (docs/design/clean-speed.md, section 5).
 *
 * A panel's boundary is one closed loop, the ring's own foot, and it is smooth: where the panel's side ends
 * and its nose or tail edge starts is a choice. Each panel ends its side where **its own foot** heads
 * `CORNER_HEADING` in plan, half way from straight across to straight along the board: the first such point
 * from the nose, and the last before the tail.
 *
 * It has to be the foot's heading and not the outline's. At a corner the side runs on from the end edge in a
 * straight line, so the panel's sides there make a straight angle, and just inside it the plan map's Jacobian is
 * the sine of the angle the side has turned since the corner. At a pointed nose the foot has all but finished
 * turning where the outline is half way round, so a corner placed by the outline left no turn: the side soon
 * turned back past the corner's heading and the panel folded, or missed folding by so little that it creased.
 */
import { createScratch, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CORNER_HEADING } from './budget';

/** Samples per span of the ring's knots when a corner is looked for. */
const CORNER_SAMPLES = 8;
/** Halvings of the bracket: past rounding. */
const BISECTIONS = 60;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The s of the corners of the panel on the ring's foot `vFoot`: its nose corner and its tail corner. The foot
 * heads straight across at the nose and the tail (or at a notch's crotch) and along the board on the rail, and
 * turns continuously between, so there are two. A corner is only one where the foot, from there on, keeps to the heading
 * along the board for `keeps` of s: a tip can turn back sooner.
 */
export function panelCorners(
  band: NurbsSurface,
  vFoot: number,
  keeps = 0,
): readonly [number, number] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(9);
  // positive where the foot, on the way from the corner to its end, has turned past the corner's heading
  const past = (s: number, nose: boolean): number => {
    surfaceEvalInto(band, s, vFoot, 1, d, 0, sc);
    const a = Math.atan2(d[4]!, d[3]!);
    return nose ? wrap(CORNER_HEADING - a) : wrap(a + CORNER_HEADING);
  };
  const ks = [...new Set(band.u.knots)];
  const at: number[] = [];
  for (let k = 0; k + 1 < ks.length; k++)
    for (let q = 0; q < CORNER_SAMPLES; q++)
      at.push(ks[k]! + ((ks[k + 1]! - ks[k]!) * q) / CORNER_SAMPLES);
  at.push(ks.at(-1)!);
  const from = (nose: boolean): number => {
    const order = nose ? at : [...at].reverse();
    const along = (k: number): boolean => !(past(order[k]!, nose) > 0);
    const i = order.findIndex((s, k) => {
      if (k === 0 || !along(k)) return false;
      for (let j = k + 1; j < order.length && Math.abs(order[j]! - s) <= keeps; j++)
        if (!along(j)) return false;
      return true;
    });
    if (i < 0) throw new Error(`the ${nose ? 'nose' : 'tail'} has no corner`);
    let [out, inside] = [order[i - 1]!, order[i]!];
    for (let n = 0; n < BISECTIONS; n++) {
      const m = 0.5 * (out + inside);
      if (past(m, nose) > 0) out = m;
      else inside = m;
    }
    return 0.5 * (out + inside);
  };
  return [from(true), from(false)];
}
