// SPDX-License-Identifier: GPL-3.0-or-later
/** The old rail as the new board's five curves. */
import { CONVERSION } from '../clean/budget';
import { alongBoard, rangeOf } from '../core/curve';
import { edgeRuns, hardAt } from '../core/edges';
import type { PanelName } from '../core/heights';
import { narrowed } from '../core/room';
import { hardened } from '../core/section';
import type { Quarter } from '../core/section';
import type { HardEdge, RailCurves } from '../core/types';
import { RAIL_LIMITS } from '../defaults';
import { pointsFor, readAt, usedUp } from './along';
import type { Along, Miss } from './along';
import type { OldSection, XY } from './old-board';

type Numbers = OldSection['rail'];
/** More than any rail is off, in what it may be. */
const FAR = 1000;
const NAMES = ['band', 'hardness', 'tuck', 'tuckShape', 'apex'] as const;
const SIDES = ['deck', 'bottom'] as const;

/** The quarters the new engine draws a section's rail from, for other numbers of it and with no hard edge. */
export function quartersOf(s: OldSection): (which: PanelName, n: Numbers) => Quarter {
  const panel = (which: PanelName) => {
    const corner = s.height(which, s.half);
    return { corner, slope: (s.height(which, s.edge[which]) - corner) / (s.half - s.edge[which]) };
  };
  const panels = { deck: panel('deck'), bottom: panel('bottom') };
  return (which, n) => {
    const [upper, low] = [which === 'deck', panels.bottom.corner];
    const { corner, slope } = panels[which];
    const width = narrowed(upper ? n.band : n.tuck, s.half);
    return {
      width,
      edge: corner + slope * width,
      corner,
      widest: low + n.apex * (panels.deck.corner - low),
      rho: upper ? n.hardness : n.tuckShape,
    };
  };
}

/** Where on a quarter two sections are compared, from near the widest line to near the panel's edge. */
const WAYS = [0.25, 0.5, 1, 2, 4] as const;

/** Such a place of a quarter: how far in from the outline it is, and its height. */
function placeOn({ width, edge, corner, widest, rho }: Quarter, q: number): XY {
  const middle = (2 * rho * q) / (1 - rho);
  const all = q * q + middle + 1;
  return [(q * q * width) / all, (q * q * edge + middle * corner + widest) / all];
}

/** How far a place is from a quarter, square to it: to first order, from the equation of its conic. */
function farFrom({ width, edge, corner, widest, rho }: Quarter, [x, z]: XY): number {
  const w = (2 * rho) / (1 - rho);
  // the place as shares of the two ways out of the corner
  const [in_, up] = [edge - corner, widest - corner];
  const a = x / width;
  const b = (z - corner - a * in_) / up;
  const c = 1 - a - b;
  const byZ = (-2 * c - w * w * a) / up;
  const byX = (-2 * c - w * w * b - byZ * in_) / width;
  return Math.abs(c * c - w * w * a * b) / Math.hypot(byX, byZ);
}

/** `other`: the other side's, which this side has as well if they are near enough here. */
export function railCurvesOf(
  along: Along,
  edges: readonly HardEdge[],
  other?: RailCurves,
): RailCurves {
  const wanted = NAMES.map((name) => {
    // kept just clear of what a rail can be, or its curve would run past that between two points
    const [low, high] = RAIL_LIMITS[name];
    const least =
      name === 'band' || name === 'tuck' ? CONVERSION.edge.thin : low + CONVERSION.clear;
    const most = high - CONVERSION.clear;
    return along.sections.map((s) => Math.min(most, Math.max(least, s.rail[name])));
  });
  const runs = edgeRuns(edges, 1);
  const there = along.sections.flatMap((s, i) => {
    const between = s.height('deck', s.half) - s.height('bottom', s.half);
    if (!(s.half > 0 && between > 0)) return [];
    const quarter = quartersOf(s);
    return SIDES.map((which) => {
      const was = { ...quarter(which, s.rail), corner: s.corner[which] };
      return {
        i,
        which,
        quarter,
        hard: hardAt(runs[which], along.at[i]!),
        places: WAYS.map((q) => placeOn(was, q)),
        area: (was.width + between / 2) * along.share[i]!,
      };
    });
  });
  const area = there.flatMap((p) => p.places.map(() => p.area));
  const miss: Miss = (now, curves) => {
    // a number that leaves its range between two points is no rail: worse than any that does not, and the farther the worse
    const past = curves.map((c, k) => {
      const [low, high] = RAIL_LIMITS[NAMES[k]!];
      const { least, most } = rangeOf(c);
      return Math.max(low - least[1], most[1] - high);
    });
    if (Math.max(...past) > 0) return FAR * (1 + Math.max(...past));
    const [band, hardness, tuck, tuckShape, apex] = now;
    const off = there.flatMap(({ i, which, quarter, hard, places }) => {
      const smooth = quarter(which, {
        band: band![i]!,
        hardness: hardness![i]!,
        tuck: tuck![i]!,
        tuckShape: tuckShape![i]!,
        apex: apex![i]!,
      });
      const is = hard > 0 ? hardened(smooth, hard) : smooth;
      return places.map((p) => farFrom(is, p));
    });
    return usedUp(off, area);
  };
  if (other) {
    const curves = NAMES.map((name) => alongBoard(other[name], 1));
    if (miss(curves.map((c) => readAt(along.at, c)), curves) <= 1) return other; // prettier-ignore
  }
  const [band, hardness, tuck, tuckShape, apex] = pointsFor(along, wanted, miss, 1);
  return { band: band!, hardness: hardness!, tuck: tuck!, tuckShape: tuckShape!, apex: apex! };
}
