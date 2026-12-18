// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only (stage S3 of docs/design/convert-decisions-1.md, B4): the notch edge's data-chosen W refinement. Both fills
 * (own corners, least-squares column) sit on ONE ring band. Each round reads the tail-edge seam of both fills; every K
 * span of the band that holds a seam sample over `NOTCH_TRIM_BUDGET.trimDegrees` and at least `cornerZone` from a corner
 * is bisected (exact knot insertion; the ring is unchanged); both fills are rebuilt on the new band. A span is never
 * bisected below `1 / 2^MAX_DEPTH` of its original width (the cap: at most 4x the tail stretch's spans). Nothing is tuned.
 */
import { refineKnotsSurface } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, NOTCH_TRIM_BUDGET } from './clean-budget';
import { seamOf } from './clean-gates';
import type { BoardRun } from './clean-run';
import { ownCorner } from './notch-own';
import { DEG, notchFill } from './notch-trim';
import type { NotchFill, Which } from './notch-trim';

/** The deepest bisection of an original span: 2 gives 4x the spans (the owner's cap, convert-decisions-1.md D6). */
export const MAX_DEPTH = 2;

const distinct = (b: NurbsSurface): number[] =>
  [...new Set(Array.from(b.u.knots))].sort((a, c) => a - c);

/** One round: the band's tail spans, W controls of each fill, and what the seam read. */
export interface BisectRound {
  readonly tailSpans: number;
  readonly wControls: number;
  /** Per fill, the largest seam angle (deg) at least `cornerZone` from a corner, and at which s. */
  readonly worst: Record<Which, { readonly deg: number; readonly s: number }>;
  /** Spans flagged this round (their s ranges), of which at the depth cap. */
  readonly flagged: number;
  readonly atCap: number;
}

export interface Bisected {
  readonly run: BoardRun;
  readonly deck: NotchFill;
  readonly bottom: NotchFill;
  readonly rounds: readonly BisectRound[];
  /** True when no span is over trimDegrees (outside cornerZone) on the final band. */
  readonly met: boolean;
  /** Spans over the budget that sit at the depth cap on the final band (the trip). */
  readonly capped: number;
  readonly tailSpans0: number;
  readonly tailSpansCap: number;
  /** W controls at x1 (the unrefined band), for `added`. */
  readonly wControls1: number;
}

export function bisectTail(run0: BoardRun, maxRounds = 8): Bisected {
  const own = { deck: ownCorner(run0, 'deck'), bottom: ownCorner(run0, 'bottom') };
  const sLow = Math.min(own.deck.s, own.bottom.s);
  const orig = distinct(run0.band);
  const tail0 = orig.filter((k, i) => i + 1 < orig.length && k >= sLow - 1e-12).length;
  const widthOrig = (s: number): number => {
    for (let i = 0; i + 1 < orig.length; i++)
      if (s >= orig[i]! && s < orig[i + 1]!) return orig[i + 1]! - orig[i]!;
    return orig[orig.length - 1]! - orig[orig.length - 2]!;
  };
  const build = (band: NurbsSurface): { run: BoardRun; deck: NotchFill; bottom: NotchFill } => {
    const run = { ...run0, band };
    return {
      run,
      deck: notchFill(run, 'deck', own.deck, 1, 'lsq'),
      bottom: notchFill(run, 'bottom', own.bottom, 1, 'lsq'),
    };
  };
  let band = run0.band;
  const base = build(band);
  const wControls1 = base.deck.wControls;
  let cur = base;
  const rounds: BisectRound[] = [];
  for (let r = 0; r <= maxRounds; r++) {
    const knots = distinct(band);
    const flag = new Map<number, number>(); // span index -> its depth
    const worst = {
      deck: { deg: 0, s: NaN },
      bottom: { deg: 0, s: NaN },
    };
    for (const which of ['deck', 'bottom'] as Which[]) {
      const F = (which === 'deck' ? cur.deck : cur.bottom).F;
      const S = seamOf(F, 'u=sT / tail', 'u1', F.tail);
      const aT = 1 - F.sT;
      for (let i = 0; i < S.profile.t.length; i++) {
        if (S.dist[i]! < CLEAN_BUDGET.cornerZone) continue;
        const w = S.profile.t[i]!;
        const s = F.sT + 2 * aT * Math.min(w, 1 - w);
        const deg = S.profile.normalAngle[i]! * DEG;
        if (deg > worst[which].deg) worst[which] = { deg, s };
        if (deg <= NOTCH_TRIM_BUDGET.trimDegrees) continue;
        let k = knots.findIndex((x, q) => s >= x && (q + 1 >= knots.length || s < knots[q + 1]!));
        if (k < 0 || k + 1 >= knots.length) k = knots.length - 2;
        const wd = knots[k + 1]! - knots[k]!;
        const depth = Math.round(Math.log2(widthOrig(knots[k]!) / wd));
        flag.set(k, depth);
      }
    }
    const atCap = [...flag.values()].filter((d) => d >= MAX_DEPTH).length;
    rounds.push({
      tailSpans: knots.filter((k, i) => i + 1 < knots.length && k >= sLow - 1e-12).length,
      wControls: cur.deck.wControls,
      worst,
      flagged: flag.size,
      atCap,
    });
    const todo = [...flag]
      .filter(([, d]) => d < MAX_DEPTH)
      .map(([k]) => 0.5 * (knots[k]! + knots[k + 1]!));
    if (flag.size === 0 || todo.length === 0 || r === maxRounds)
      return {
        ...cur,
        rounds,
        met: flag.size === 0,
        capped: atCap,
        tailSpans0: tail0,
        tailSpansCap: MAX_DEPTH === 2 ? 4 * tail0 : tail0 * 2 ** MAX_DEPTH,
        wControls1,
      };
    band = refineKnotsSurface(band, 'u', todo);
    cur = build(band);
  }
  throw new Error('unreachable');
}
