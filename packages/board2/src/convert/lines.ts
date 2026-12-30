// SPDX-License-Identifier: GPL-3.0-or-later
/** The lines beside the centre of the deck and the bottom, so that the new panel meets the old one across the board. */
import { makeCurve, minimaxFit, prepareInterpolation } from '@openshaper/geom';
import { CONVERSION, CURVES } from '../clean/budget';
import { curvesThrough, readerOf } from '../core/curve';
import type { Reader } from '../core/curve';
import type { PanelName } from '../core/heights';
import type { CrossLine, CurvePoints } from '../core/types';
import { pointsFor, usedUp } from './along';
import type { Along, Miss } from './along';

/** A panel at one place along the board, for its lines. */
export interface Panel {
  /** The new centre line, and how many cm the panel moves for each 1 that a line says. */
  readonly centre: number;
  readonly scale: number;
  /** What is on the panel besides its lines, at the share g of the line width: cm, and its slope in g. */
  readonly besides?: (g: number) => readonly [cm: number, slope: number];
}

/** The curves across a panel that lines at the shares `lines` give (core-design.md, 2.1, rule 5). */
interface Across {
  readonly lines: readonly number[];
  /** The shares of the half width where the panel meets the old one, one for each line. */
  readonly meets: readonly number[];
  /** What each line adds across the board for a value of 1. */
  readonly shapes: readonly Reader[];
  /** The one that is level at the stringer and goes through a value at each of the places it meets the old one. */
  through(values: readonly number[]): Reader;
}

function acrossAt(lines: readonly number[], meets: readonly number[]): Across {
  const { basis, solve } = curvesThrough([0, ...lines], ['level', 'free'], CURVES.reach);
  const curveOf = (points: Float64Array): Reader => readerOf(makeCurve({ dim: 1, basis, points }));
  const met = prepareInterpolation(basis, [
    { t: 0, order: 0 },
    { t: 0, order: 1 },
    ...meets.map((t) => ({ t, order: 0 as const })),
  ]);
  return {
    lines,
    meets,
    shapes: lines.map((_, k) => curveOf(solve([0, ...lines.map((_, j) => (j === k ? 1 : 0))]))),
    through: (values) => curveOf(met.solve([0, 0, ...values])),
  };
}

const USUAL = acrossAt(CONVERSION.lines, CONVERSION.meets);
const withOneAt = (share: number): Across =>
  acrossAt([share, ...CONVERSION.lines], [share, ...CONVERSION.meets]);
const ONE_MORE: Readonly<Record<PanelName, Across>> = {
  deck: withOneAt(CONVERSION.more.deck),
  bottom: withOneAt(CONVERSION.more.bottom),
};

/** A place across a panel where the new one is compared with the old one, in what its lines say. */
interface Spot {
  /** Which place along the board. */
  readonly i: number;
  /** What the lines have to add up to here, what each line adds for a value of 1, and how far off that may be. */
  readonly says: number;
  readonly adds: readonly number[];
  readonly limit: number;
  /** How many cm the surface is off for each 1 that the lines are, and how much of it that is. */
  readonly counts: number;
  readonly area: number;
}

/** The lines with which the panel is least off where it is farthest off, or null where these places cannot tell them apart. */
function leastOff(spots: readonly Spot[]): readonly number[] | null {
  const { near, passes } = CONVERSION.best;
  const r = minimaxFit(
    spots.flatMap(({ adds, limit }) => adds.map((a) => a / limit)),
    spots.map(({ says, limit }) => says / limit),
    { tolerance: near, maxPasses: passes },
  );
  return r.ok ? [...r.value.x] : null;
}

/** The places from the stringer to its edge at which a panel is compared, as shares of that way, even. */
const EVEN = Array.from({ length: 10 }, (_, k) => (k + 1) / 10);
/** And closer together towards the edge: an old bottom may curl up just before it, and what is least off grows between two. */
const CLOSER = Array.from({ length: 20 }, (_, k) => Math.sin(((k + 1) / 20) * (Math.PI / 2)));
/** How much of the way each place stands for: half of the way to the one on either side. */
const spanOf = (places: readonly number[], k: number): number =>
  ((places[k + 1] ?? 1) - (places[k - 1] ?? 0)) / 2;

/**
 * `kept`: how near the whole panel has to be, cm, where its lines can do that at all. Without it, and where they cannot, it
 * is as near as any part of the surface. `more`: with one more line than usual, which a bottom then has as near as it can.
 */
export function linesFor(
  along: Along,
  which: PanelName,
  width: ArrayLike<number>,
  panel: readonly Panel[],
  { kept = Infinity, more = false }: { readonly kept?: number; readonly more?: boolean } = {},
): CrossLine[] {
  const { lines, meets, shapes, through } = more ? ONE_MORE[which] : USUAL;
  const { sections, length, at: places, share } = along;
  const d = new Float64Array(3);
  // nearer to an end than two points can be to each other, a panel is narrower than any curve can follow
  const inside = Math.min(CONVERSION.room / length, 0.5);
  const first = places.findIndex((t) => t >= inside);
  const last = places.length - 1 - first;
  const fits = which === 'bottom' && more;
  const compared = fits ? CLOSER : EVEN;
  const { cm, share: thin } = CONVERSION.bottom.outline;
  const cuts = sections.slice(first, last + 1).map(({ half, edge, height }, n): Spot[] => {
    const i = first + n;
    const { centre, scale, besides } = panel[i]!;
    const W = width[i]!;
    /** `out` from the stringer, and from there straight on to the outline or not at all. */
    const spot = (out: number, on: number, limit: number, counts: number, area: number): Spot => {
      const [more, slope] = besides?.(out / W) ?? [0, 0];
      return {
        i,
        says: (height(which, out + on) - centre - more - (slope * on) / W) / scale,
        adds: shapes.map((shape) => (shape(out / W, d), d[0]! + (d[1]! * on) / W)),
        limit: limit / Math.abs(scale),
        counts: counts * Math.abs(scale),
        area: area * share[i]!,
      };
    };
    const e = edge[which];
    const rail = height('deck', half) - height('bottom', half);
    return [
      ...compared.map((q, k) => spot(q * e, 0, kept, 1, spanOf(compared, k) * e)),
      // where the rail turns: half of what this is off is what the middle of the rail is off
      spot(e, half - e, fits ? Math.min(cm, thin * rail) : Infinity, 0.5, half - e),
    ];
  });
  // the half width stands for the line width here: near a tip the two part, and the panel's shape goes with its own width
  const read = sections.slice(first, last + 1).map(({ half, height }, n) => {
    if (fits) return leastOff(cuts[n]!);
    const { centre, scale, besides } = panel[first + n]!;
    const curve = through(
      meets.map((g) => (height(which, g * half) - centre - (besides?.(g)[0] ?? 0)) / scale),
    );
    return lines.map((g) => (curve(g, d), d[0]!));
  });
  if (read.includes(null)) return linesFor(along, which, width, panel, { kept });
  const held = Array.from(places, (_, i) => read[Math.min(last, Math.max(first, i)) - first]!);
  const wanted = lines.map((_, k) => held.map((r) => r[k]!));

  const seen = cuts.flat();
  const area = seen.map((p) => p.area);
  /** `most`: how many times its limit a place may be off. */
  const missBy =
    (most: number): Miss =>
    (now) => {
      const off = seen.map(({ i, adds, says }) =>
        Math.abs(adds.reduce((sum, a, k) => sum + a * now[k]![i]!, 0) - says),
      );
      const near = Math.max(...off.map((o, k) => o / seen[k]!.limit)) / most;
      const moved = off.map((o, k) => o * seen[k]!.counts);
      return Math.max(usedUp(moved, area), near);
    };
  const exact = wanted.map((w) => Float64Array.from(w));
  const reached = missBy(1)(exact, []);
  const most = fits ? Math.max(1, CONVERSION.best.over * reached) : reached <= 1 ? 1 : Infinity;
  const miss = missBy(most);
  const flat = exact.map((w) => w.map(() => 0));
  const points =
    miss(flat, []) <= 1
      ? lines.map(
          (): CurvePoints => [
            [0, 0],
            [1, 0],
          ],
        )
      : pointsFor(along, wanted, miss, 1);
  return points.map((p, k) => ({ share: lines[k]!, points: p }));
}
