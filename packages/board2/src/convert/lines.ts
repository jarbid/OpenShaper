// SPDX-License-Identifier: GPL-3.0-or-later
/** The lines beside the centre of the deck and the bottom, so that the new panel meets the old one across the board. */
import { makeCurve, prepareInterpolation } from '@openshaper/geom';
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

const { lines: LINES, meets: MEETS, more: MORE } = CONVERSION;
const USUAL = acrossAt(LINES, MEETS);
const ONE_MORE = acrossAt([MORE, ...LINES], [MORE, ...MEETS]);

/** In how many places from the stringer to its edge a panel is compared. */
const COMPARED = 10;

/**
 * `kept`: how near the whole panel has to be, cm, where its lines can do that at all. Without it, and where they cannot, it
 * is as near as any part of the surface. `more`: with one more line than usual.
 */
export function linesFor(
  along: Along,
  which: PanelName,
  width: ArrayLike<number>,
  panel: readonly Panel[],
  { kept = Infinity, more = false }: { readonly kept?: number; readonly more?: boolean } = {},
): CrossLine[] {
  const { lines, meets, shapes, through } = more ? ONE_MORE : USUAL;
  const { sections, length, at: places, share } = along;
  const d = new Float64Array(3);
  // the half width stands for the line width here: near a tip the two part, and the panel's shape goes with its own width
  const read = sections.map(({ half, height }, i): number[] => {
    const { centre, scale, besides } = panel[i]!;
    const says = meets.map(
      (g) => (height(which, g * half) - centre - (besides?.(g)[0] ?? 0)) / scale,
    );
    const curve = through(says);
    return lines.map((g) => (curve(g, d), d[0]!));
  });
  // nearer to an end than two points can be to each other, a panel is narrower than any curve can follow
  const inside = Math.min(CONVERSION.room / length, 0.5);
  const first = places.findIndex((t) => t >= inside);
  const last = places.length - 1 - first;
  const held = read.map((_, i) => read[Math.min(last, Math.max(first, i))]!);
  const wanted = lines.map((_, k) => held.map((r) => r[k]!));

  const seen = sections.slice(first, last + 1).flatMap(({ half, edge, height }, n) => {
    const i = first + n;
    const { centre, scale, besides } = panel[i]!;
    const W = width[i]!;
    /** `out` from the stringer, and from there straight on to the outline or not at all. */
    const spot = (out: number, on: number, counts: number, area: number) => {
      const [more, slope] = besides?.(out / W) ?? [0, 0];
      return {
        i,
        says: (height(which, out + on) - centre - more - (slope * on) / W) / scale,
        adds: shapes.map((shape) => (shape(out / W, d), d[0]! + (d[1]! * on) / W)),
        counts: counts * scale,
        area: area * share[i]!,
        within: on === 0 ? kept : Infinity,
      };
    };
    const e = edge[which];
    return [
      ...Array.from({ length: COMPARED }, (_, k) =>
        spot(((k + 1) / COMPARED) * e, 0, 1, (k + 1 < COMPARED ? 1 : 0.5) * (e / COMPARED)),
      ),
      // where the rail turns: half of what this is off is what the middle of the rail is off
      spot(e, half - e, 0.5, half - e),
    ];
  });
  const area = seen.map((p) => p.area);
  const missWith =
    (strict: boolean): Miss =>
    (now) => {
      const off = seen.map(({ i, adds, says, counts }) => {
        const by = adds.reduce((sum, a, k) => sum + a * now[k]![i]!, 0);
        return Math.abs((by - says) * counts);
      });
      const near = strict ? Math.max(...off.map((o, k) => o / seen[k]!.within)) : 0;
      return Math.max(usedUp(off, area), near);
    };
  const exact = wanted.map((w) => Float64Array.from(w));
  const miss = missWith(missWith(true)(exact, []) <= 1);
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
