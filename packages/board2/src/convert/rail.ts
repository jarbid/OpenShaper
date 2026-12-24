// SPDX-License-Identifier: GPL-3.0-or-later
/** The old rail as the new board's five curves, and its hard edges. */
import { rangeOf } from '../core/curve';
import type { PanelName } from '../core/heights';
import { narrowed } from '../core/room';
import type { RailCurves } from '../core/types';
import { RAIL_LIMITS } from '../defaults';
import { pointsFor, usedUp } from './along';
import type { Along, Miss } from './along';
import type { OldSection } from './old-board';

type Numbers = OldSection['rail'];
const NAMES = ['band', 'hardness', 'tuck', 'tuckShape', 'apex'] as const;

/**
 * One side of a rail's section: a conic from its panel's edge to the widest line. Its corner is where the panel, carried
 * straight on, meets the outline. `width` and `height` are its two sides there, and `shape` its weight.
 */
interface Side {
  readonly width: number;
  readonly height: number;
  readonly shape: number;
}

/** How steep the ways out of the corner are that two sides are compared on: 1 goes through the middle of the first one. */
const WAYS = [4, 2, 1, 0.5, 0.25] as const;

/** How far `now` is from `was`, square to it, on each of the ways out of their corner. `slope`: the panel's. */
function apartOn(was: Side, now: Side, slope: number, corner: number): number[] {
  return WAYS.map((q) => {
    const over = (s: Side, p: number): number => p * p + 2 * s.shape * p + 1;
    // where the old one is on this way, in along the panel and up the outline, and which way it runs there
    const [a, b] = [(was.width * q * q) / over(was, q), was.height / over(was, q)];
    const [da, db] = [-was.width * (was.shape * q * q + q), was.height * (q + was.shape)];
    // and where the new one is on it
    const p = Math.sqrt(((a / b) * now.height) / now.width);
    const [a2, b2] = [(now.width * p * p) / over(now, p), now.height / over(now, p)];
    const [dx, dz] = [da, slope * da + db];
    const [ox, oz] = [a2 - a, corner + slope * (a2 - a) + b2 - b];
    return Math.abs(ox * dz - oz * dx) / Math.hypot(dx, dz);
  });
}

/** How far other numbers move the rail's section on either side of its widest line, square to it. */
function movedBy(s: OldSection, rail: Numbers): { off: (now: Numbers) => number[]; size: number } {
  const line = (which: PanelName) => {
    const corner = s.height(which, s.half);
    const width = narrowed(which === 'deck' ? rail.band : rail.tuck, s.half);
    return { corner, slope: (s.height(which, s.half - width) - corner) / width };
  };
  const [deck, bottom] = [line('deck'), line('bottom')];
  const between = deck.corner - bottom.corner;
  const sides = (n: Numbers): readonly [Side, Side] => [
    {
      width: narrowed(n.band, s.half),
      height: (n.apex - 1) * between,
      shape: n.hardness / (1 - n.hardness),
    },
    {
      width: narrowed(n.tuck, s.half),
      height: n.apex * between,
      shape: n.tuckShape / (1 - n.tuckShape),
    },
  ];
  const [upper, lower] = sides(rail);
  return {
    off: (now) => {
      const [u, l] = sides(now);
      return [...apartOn(upper, u, deck.slope, 0), ...apartOn(lower, l, bottom.slope, 0)];
    },
    size: upper.width + lower.width + between,
  };
}

export function railCurvesOf(
  along: Along,
  least: { readonly tuck: (i: number) => number },
): RailCurves {
  const wanted = NAMES.map((name) =>
    along.sections.map((s, i) =>
      Math.max(s.rail[name], RAIL_LIMITS[name][0], name === 'tuck' ? least.tuck(i) : 0),
    ),
  );
  const there = along.sections.flatMap((s, i) => {
    if (!(s.half > 0)) return [];
    const rail = Object.fromEntries(NAMES.map((n, k) => [n, wanted[k]![i]!])) as unknown as Numbers;
    return [{ i, ...movedBy(s, rail) }];
  });
  const area = there.flatMap(({ i, size }) =>
    Array<number>(2 * WAYS.length).fill(size * along.share[i]!),
  );
  const miss: Miss = (now, curves) => {
    // a number that leaves its range between two points is no rail
    const inside = curves.every((c, k) => {
      const [low, high] = RAIL_LIMITS[NAMES[k]!];
      const { least, most } = rangeOf(c);
      return least[1] >= low && most[1] <= high;
    });
    if (!inside) return Infinity;
    const [band, hardness, tuck, tuckShape, apex] = now;
    const off = there.flatMap(({ i, off }) =>
      off({
        band: band![i]!,
        hardness: hardness![i]!,
        tuck: tuck![i]!,
        tuckShape: tuckShape![i]!,
        apex: apex![i]!,
      }),
    );
    return usedUp(off, area);
  };
  const [band, hardness, tuck, tuckShape, apex] = pointsFor(along, wanted, miss, 1);
  return { band: band!, hardness: hardness!, tuck: tuck!, tuckShape: tuckShape!, apex: apex! };
}
