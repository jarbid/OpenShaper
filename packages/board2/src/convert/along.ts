// SPDX-License-Identifier: GPL-3.0-or-later
/** The old board read along its length once, and the points of the new curves chosen from that. */
import { makeCurve } from '@openshaper/geom';
import type { ClampedCurve } from '@openshaper/geom';
import { CONVERSION } from '../clean/budget';
import { curvesThrough, readerOf } from '../core/curve';
import type { CurvePoints } from '../core/types';
import type { OldBoard, OldSection } from './old-board';
import { fewest } from './places';

export interface Along {
  readonly length: number;
  /** The places it is read at, 0 at the tail to 1 at the nose, closer together near the ends. */
  readonly at: Float64Array;
  readonly sections: readonly OldSection[];
  /** How much of the length each place stands for. */
  readonly share: Float64Array;
}

export function readAlong(old: Pick<OldBoard, 'length' | 'at'>): Along {
  const n = CONVERSION.places;
  const at = Float64Array.from(
    { length: n + 1 },
    (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / n),
  );
  return {
    length: old.length,
    at,
    sections: Array.from(at, (t) => old.at(t * old.length)),
    share: at.map((_, i) => ((at[i + 1] ?? 1) - (at[i - 1] ?? 0)) / 2),
  };
}

/**
 * The deck and the bottom of a board with two sides, which share them: half way between the one's and the other's at every
 * distance from the stringer, so that neither is off by more than the other. Past the edge of the narrower side they go on as
 * the wider one's do.
 */
export function between(left: Along, right: Along): Along {
  const mean = (a: number, b: number): number => (a + b) / 2;
  const sections = left.sections.map((p, i): OldSection => {
    const q = right.sections[i]!;
    return {
      ...p,
      half: mean(p.half, q.half),
      edge: { deck: mean(p.edge.deck, q.edge.deck), bottom: mean(p.edge.bottom, q.edge.bottom) },
      height(which, y) {
        const [narrow, wide] = p.edge[which] < q.edge[which] ? [p, q] : [q, p];
        const both = Math.min(y, narrow.edge[which]);
        return wide.height(which, y) + (narrow.height(which, both) - wide.height(which, both)) / 2;
      },
    };
  });
  return { ...left, sections };
}

const round = (v: number): number => Number(v.toFixed(3));

/** `values` at the places `at`, read at `p`, straight between two of them. */
export function valueAt(at: ArrayLike<number>, values: ArrayLike<number>, p: number): number {
  let i = 1;
  while (i < at.length - 1 && at[i]! < p) i++;
  const f = (p - at[i - 1]!) / (at[i]! - at[i - 1]!);
  return values[i - 1]! + f * (values[i]! - values[i - 1]!);
}

/** A curve at each of the places it was chosen from. */
export function readAt(at: ArrayLike<number>, curve: ClampedCurve<1>): Float64Array {
  const read = readerOf(curve);
  const d = new Float64Array(3);
  return Float64Array.from(at, (t) => (read(t, d), d[0]!));
}

/** Curves that share their places: their values at the places of `along`, and themselves. Says how far off they are, cm. */
export type Miss = (now: readonly Float64Array[], curves: readonly ClampedCurve<1>[]) => number;

/** The points of curves that share their places, one curve for each list of `values` along the board. */
export function pointsFor(
  along: Pick<Along, 'at' | 'length'>,
  values: readonly ArrayLike<number>[],
  miss: Miss,
  kept: number = CONVERSION.kept,
): CurvePoints[] {
  const read = (v: ArrayLike<number>, p: number): number => round(valueAt(along.at, v, p));
  const places = fewest({
    miss: (places) => {
      const through = curvesThrough(places);
      const curves = values.map((v) =>
        makeCurve({
          dim: 1,
          basis: through.basis,
          points: through.solve(places.map((p) => read(v, p))),
        }),
      );
      return miss(
        curves.map((c) => readAt(along.at, c)),
        curves,
      );
    },
    kept,
    apart: CONVERSION.room / along.length,
    most: CONVERSION.most,
  });
  return values.map((v) => places.map((p) => [p, read(v, p)] as const));
}

/**
 * How much of what a surface may be off is used up, 1 being all of it: by the place that is farthest off, or by what 95% of it
 * is within. `area`: how much of the surface each place stands for.
 */
export function usedUp(off: readonly number[], area: readonly number[]): number {
  const { most, typical } = CONVERSION.surface;
  const order = off.map((_, i) => i).sort((a, b) => off[b]! - off[a]!);
  let rest = 0.05 * area.reduce((sum, a) => sum + a, 0);
  let k = 0;
  while (k < order.length - 1 && rest >= area[order[k]!]!) rest -= area[order[k++]!]!;
  return Math.max(off[order[0]!]! / most, off[order[k]!]! / typical);
}
