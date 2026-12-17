// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the notch as the fills' own untrimmed edge, each fill on its own corner (docs/design/convert-decisions-1.md,
 * section B4 and D; stages S1 to S4). Study code, no default path reads it. It reuses notch-trim.ts's fill
 * (`notchFill`: the no-trim notch plan map, the least-squares column, exact W refinement) and changes two things:
 * the corner is the point of each fill's OWN foot that heads -135 degrees (`footCorner`, as clean-ends 12.2 and 13.6),
 * and the closure of the solid is read by plan point (the two fills no longer share (u, w)).
 */
import { surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import { stretchesOf } from './clean-ends';
import { uGrid } from './clean-gates';
import { heightOver } from './clean-gates-authored';
import type { Heights } from './clean-heights';
import { footCorner, wingCorner } from './clean-notch';
import type { BoardRun } from './clean-run';
import { DEG } from './notch-trim';
import type { Which } from './notch-trim';

export const FOOT = { deck: 1, bottom: 3 } as const;

/** One fill's own corner: s on K, the notch depth it gives (cm in x) and the foot's heading there (deg), in notchFill's `corner` shape. */
export interface OwnCorner {
  readonly s: number;
  readonly depth: Record<Which, number>;
  readonly heading: number;
}

/** The point of `which`'s own foot that heads -135 degrees, inside the wing-tip fillet. */
export function ownCorner(run: BoardRun, which: Which): OwnCorner {
  const wc = wingCorner(run.rr.pb.O, run.rr.half);
  const v = FOOT[which];
  const s = footCorner(run.band, v, wc.s0, wc.s1, (-3 * Math.PI) / 4);
  const d = (t: number): { x: number; y: number } => {
    const q = surfaceDerivatives(run.band, t, v, 1);
    return { x: q.S.x, y: Math.atan2(q.Su.y, q.Su.x) * DEG };
  };
  const depth = d(1).x - d(s).x;
  return { s, depth: { deck: depth, bottom: depth }, heading: d(s).y };
}

/** The two fills' plan-point closure: deck less bottom at the plan points of each fill that lie over the other (module comment). */
export interface Closure {
  /** Least deck - bottom (cm) over the samples that lie over both fills, and where (x, y). */
  readonly least: number;
  readonly at: string;
  /** Samples over both fills / samples over only one (the sliver between the two corners, read as the ring's height). */
  readonly both: number;
  readonly one: number;
}

/**
 * Deck less bottom at plan points, in two passes: points of the deck fill read on the bottom fill, and the reverse
 * (`heightOver`: Newton on the plan map from the nearest seed). Points over only one fill are counted, not read
 * (the ring is there, `ringHeights`). The tail window (the last `tailCm` of outline) is sampled finely, the body coarsely.
 */
export function closureByPlan(
  deck: Heights,
  bottom: Heights,
  half: number,
  tailCm = 20,
  nTail = 80,
  nBody = 40,
): Closure {
  const sMax = Math.max(deck.sT, bottom.sT);
  const lo = sMax - tailCm / half;
  const win = (F: Heights): ReturnType<typeof heightOver> =>
    heightOver(F.surface, [Math.max(F.sN, lo), F.sT, 0, 0.5], 500, 200);
  const body = (F: Heights): ReturnType<typeof heightOver> =>
    heightOver(F.surface, [F.sN, lo, 0, 0.5], 600, 60);
  const [dW, bW, dB, bB] = [win(deck), win(bottom), body(deck), body(bottom)];
  let [least, at, both, one] = [Infinity, '', 0, 0];
  const pass = (
    from: Heights,
    other: { win: ReturnType<typeof heightOver>; body: ReturnType<typeof heightOver> },
    sign: 1 | -1,
  ): void => {
    const us = new Set<number>();
    for (let k = 0; k <= nTail; k++) us.add(from.sT - ((from.sT - lo) * k) / nTail);
    for (const u of uGrid(from.sN, lo, nBody)) us.add(u);
    for (const u of us) {
      for (let j = 1; j < 40; j++) {
        const p = surfacePoint(from.surface, u, (0.5 * j) / 40);
        const z = (u >= lo ? other.win : other.body)(p.x, p.y);
        if (z === null) {
          one++;
          continue;
        }
        both++;
        const t = sign * (p.z - z);
        if (t < least) [least, at] = [t, `x ${p.x.toFixed(2)} y ${p.y.toFixed(2)}`];
      }
    }
  };
  pass(deck, { win: bW, body: bB }, 1);
  pass(bottom, { win: dW, body: dB }, -1);
  return { least, at, both, one };
}

/** The stretch of the ring a fill's tail edge is on at w (as notch-trim.ts's), for reports. */
export function stretchAt(run: BoardRun, F: Heights, w: number): string {
  const st = stretchesOf(run.rr.half);
  const s = F.sT + 2 * (1 - F.sT) * Math.min(w, 1 - w);
  return st.find((x) => s >= x.s0 && s <= x.s1)?.kind ?? 'rail';
}
