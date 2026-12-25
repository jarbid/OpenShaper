// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The vee and the hollows that are drawn into an old board's sections, taken out of them as records of their own
 * (docs/design/old-boards.md, 3). What they leave is for the lines of the bottom.
 */
import { makeCurve } from '@openshaper/geom';
import { CONVERSION, CONVERSION_BUDGET } from '../clean/budget';
import { curvesThrough } from '../core/curve';
import { contoursOf } from '../core/heights';
import { amountAt, runOf } from '../core/run';
import type { Contour, CurvePoints, Places } from '../core/types';
import { readAt, valueAt } from './along';
import type { Along } from './along';
import { fewest } from './places';

const { kept, spare, keels, outs, double, runs, levels, comes, most } = CONVERSION.bottom;

/** The bottom is compared at tenths of the way from the stringer to its edge. A double is read at these two of them. */
const COMPARED = 10;
const [INNER, OUTER] = [3, 8] as const;

export type Shape =
  | { readonly kind: 'vee'; readonly keel: number }
  | { readonly kind: 'concave'; readonly out: number }
  | { readonly kind: 'double'; readonly from: number; readonly to: number };

/** How far a shape of depth 1 rises over its own height at the stringer. */
function riseOf(shape: Shape): (g: number) => number {
  const even = { depth: [[0, 1] as const, [1, 1] as const], places: [0, 0, 1, 1] as const };
  const read = contoursOf([{ ...shape, ...even }], 1);
  const d = new Float64Array(3);
  const at = (g: number): number => (read(0, g, d), d[0]!);
  const middle = at(0);
  return (g) => at(g) - middle;
}

/** The bottom at a place along the board: the shares of the line width it is read at, and how far it is over its stringer. */
interface Rise {
  readonly g: readonly number[];
  readonly cm: readonly number[];
  /** How much of the bottom each of them stands for. */
  readonly area: number;
}

/** A depth, cm, how far it may be off to either side, and how far off the bottom is with it. */
interface Depth {
  readonly deep: number;
  readonly near: number;
  readonly off: number;
}
/** Where a shape is not, it is next to nothing. */
const NONE: Depth = { deep: 0, near: spare, off: 0 };

/** The depth of a shape that rises by `across` for each 1 of it: the middle of all those that keep a bottom that rises by `cm`. */
function depthFor(cm: readonly number[], across: readonly number[]): Depth {
  const says = cm.map((r, k) => r / across[k]!);
  const loose = across.map((p) => 1 / Math.abs(p));
  // two places that ask for different depths are both off by at least this
  const off = Math.max(
    ...says.flatMap((a, j) => says.map((b, k) => (a - b) / (loose[j]! + loose[k]!))),
  );
  const within = Math.max(kept, off + spare);
  const least = Math.max(...says.map((d, k) => d - within * loose[k]!));
  const greatest = Math.min(...says.map((d, k) => d + within * loose[k]!));
  return { deep: (least + greatest) / 2, near: (greatest - least) / 2, off };
}

/**
 * How deep the shapes of a bottom are along the board: where it rises to the rail a vee, where it falls to it a concave, and
 * two hollows in either, or none.
 */
interface Reading {
  readonly shapes: readonly [vee: Shape, concave: Shape, double: Shape | null];
  readonly depth: readonly [vee: Depth[], concave: Depth[], double: Depth[]];
  readonly most: number;
  /** What 95% of the bottom is within. */
  readonly typical: number;
}

function readingOf(shapes: Reading['shapes'], bottom: readonly Rise[]): Reading {
  const [vee, concave, two] = shapes.map((s) => (s ? riseOf(s) : () => 0));
  const depth: [Depth[], Depth[], Depth[]] = [[], [], []];
  const off = bottom.flatMap(({ g, cm, area }) => {
    const main = cm[OUTER]! > 0 ? vee! : concave!;
    const [a, b, c, d] = [main(g[OUTER]!), two!(g[OUTER]!), main(g[INNER]!), two!(g[INNER]!)];
    const both = (a * cm[INNER]! - c * cm[OUTER]!) / (a * d - b * c);
    const hollows = shapes[2] && both > 0 && (cm[OUTER]! - b * both) / a >= 0 ? both : 0;
    const left = cm.map((r, k) => r - hollows * two!(g[k]!));
    const it = depthFor(left, g.map(main));
    depth[0].push(main === vee ? it : NONE);
    depth[1].push(main === vee ? NONE : it);
    depth[2].push({ deep: hollows, near: Math.max(spare, kept - it.off), off: 0 });
    return left.map((r, k) => ({ cm: Math.abs(r - it.deep * main(g[k]!)), area }));
  });
  off.sort((p, q) => q.cm - p.cm);
  let rest = 0.05 * off.reduce((sum, p) => sum + p.area, 0);
  return {
    shapes,
    depth,
    most: off[0]!.cm,
    typical: off.find((p) => (rest -= p.area) < 0)!.cm,
  };
}

/**
 * Where a shape this deep along the board may come in, from the end `at` starts from: so that it is half as deep in the
 * middle of that as where it is full, or not at all, because it runs off that end.
 */
function comesIn(
  deep: readonly number[],
  at: readonly number[],
  length: number,
): (readonly [start: number, full: number])[] {
  const peak = Math.max(...deep);
  const first = (cm: number): number => {
    const i = deep.findIndex((d) => d >= cm);
    if (i === 0) return at[0]!;
    return at[i]! - ((at[i]! - at[i - 1]!) * (deep[i]! - cm)) / (deep[i]! - deep[i - 1]!);
  };
  const inside = levels.flatMap((level) => {
    const full = first(level * peak);
    const start = full - Math.max(comes / length, 2 * (full - first((level * peak) / 2)));
    return start >= 0 ? [[start, full] as const] : [];
  });
  return deep[0]! > runs * peak || inside.length === 0 ? [[0, 0], ...inside] : inside;
}

/** One contour as deep as `depth` says along the board, from the fewest points. */
export function contourOn(
  shape: Shape,
  depth: readonly Depth[],
  at: readonly number[],
  length: number,
): Contour {
  const deep = depth.map((d) => Math.max(0, d.deep));
  const goes = comesIn([...deep].reverse(), at.map((t) => 1 - t).reverse(), length);
  const tries = comesIn(deep, at, length).flatMap(([start, full]) =>
    goes.flatMap(([end, fade]): Places[] =>
      full <= 1 - fade ? [[start, full, 1 - fade, 1 - end]] : [],
    ),
  );
  let best: { contour: Contour; rank: number } | undefined;
  for (const places of tries) {
    const run = runOf(places, 1);
    const there = at.map((t) => amountAt(run, t)[0]);
    // what its depth has to be where at least half of it is there, and beyond that the same as at the end of that
    const half = at.flatMap((_, i) => (there[i]! >= 0.5 ? [i] : []));
    const [first, last] = [half[0]!, half.at(-1)!];
    const wanted = at.map((_, i) => {
      const k = Math.min(last, Math.max(first, i));
      return deep[k]! / there[k]!;
    });
    const miss = (now: ArrayLike<number>): number =>
      Math.max(...deep.map((d, i) => Math.abs(there[i]! * now[i]! - d) / depth[i]!.near));
    const add = (points: CurvePoints, count: number, off: number): void => {
      const rank = off <= 1 ? count + off / 2 : most + off;
      if (!best || rank < best.rank) best = { contour: { ...shape, places, depth: points }, rank };
    };
    const full = wanted.slice(first, last + 1);
    const even = Number(((Math.min(...full) + Math.max(...full)) / 2).toFixed(3));
    add(
      [
        [0, even],
        [1, even],
      ],
      1,
      miss(wanted.map(() => even)),
    );
    // past the first and the last place it is read straight on, and no hollow is less than none
    const read = (p: number): number => Number(Math.max(0, valueAt(at, wanted, p)).toFixed(3));
    const missAt = (p: readonly number[]): number => {
      const { basis, solve } = curvesThrough(p);
      return miss(readAt(at, makeCurve({ dim: 1, basis, points: solve(p.map(read)) })));
    };
    const count = Math.min(most, Math.floor(best!.rank));
    if (count < 2) continue;
    const p = fewest({ miss: missAt, kept: 1, apart: comes / length, most: count });
    add(
      p.map((q) => [q, read(q)] as const),
      p.length,
      missAt(p),
    );
  }
  return best!.contour;
}

/**
 * The contours drawn into the sections of an old board, besides those it has as `records`. `width`: the new board's line width
 * at the places of `along`.
 */
export function contoursIn(
  { sections, share, at: all, length }: Along,
  width: ArrayLike<number>,
  records: readonly Contour[],
): Contour[] {
  // in a tip there is no bottom to speak of
  const inside = Array.from(all, (_, i) => i).filter(
    (i) =>
      sections[i]!.edge.bottom >= width[i]! / 2 &&
      Math.min(all[i]!, 1 - all[i]!) * length >= CONVERSION.room,
  );
  const at = inside.map((i) => all[i]!);
  const known = contoursOf(records, length);
  const d = new Float64Array(3);
  const bottom = inside.map((i): Rise => {
    const { edge, height } = sections[i]!;
    const out = Array.from({ length: COMPARED }, (_, k) => ((k + 1) / COMPARED) * edge.bottom);
    const drawn = (y: number): number => (
      known(all[i]! * length, y / width[i]!, d),
      height('bottom', y) - d[0]!
    );
    const middle = drawn(0);
    return {
      g: out.map((y) => y / width[i]!),
      cm: out.map((y) => drawn(y) - middle),
      area: share[i]! * edge.bottom,
    };
  });
  if (bottom.every((b) => b.cm.every((r) => Math.abs(r) <= kept))) return [];
  const best = (doubles: readonly (Shape | null)[]): Reading =>
    doubles
      .flatMap((two) =>
        keels.flatMap((keel) =>
          outs.map((out) =>
            readingOf([{ kind: 'vee', keel }, { kind: 'concave', out }, two], bottom),
          ),
        ),
      )
      .reduce((a, b) => (b.most + b.typical < a.most + a.typical ? b : a));
  const one = best([null]);
  const two =
    one.most > kept
      ? best(double.to.map((to) => ({ kind: 'double', from: double.from, to })))
      : one;
  const it = two.most + two.typical < double.earned * (one.most + one.typical) ? two : one;
  // a belly that rolls up to the rail is none of these: it is the bottom's own shape
  if (it.typical > CONVERSION_BUDGET.typicalDeviation) return [];
  const contours: Contour[] = [];
  for (const [k, shape] of it.shapes.entries()) {
    const depth = it.depth[k]!;
    for (let a = 0; shape && a < depth.length; a++) {
      if (!(depth[a]!.deep > 0)) continue;
      const end = depth.findIndex((d, i) => i > a && !(d.deep > 0));
      const b = end < 0 ? depth.length : end;
      if (Math.max(...depth.slice(a, b).map((d) => d.deep)) >= kept)
        contours.push(
          contourOn(
            shape,
            depth.map((d, i) => (i >= a && i < b ? d : NONE)),
            at,
            length,
          ),
        );
      a = b;
    }
  }
  return contours;
}
