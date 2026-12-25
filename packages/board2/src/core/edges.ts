// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Hard edges (docs/design/core-design.md, section 4): how hard the rail's joins are along the board, and the rail
 * ring with that on it.
 *
 * The ring and the panels are built smooth first, and the panels never know of an edge. The rail's own surface is
 * that ring with a change added to four rows of its controls, those between the panel's edge and the widest line: the
 * exact hard section's less the smooth one's (section.ts). Along the outline the change is a spline through its own
 * values at the stations, on the ring's knots, one at each place where an edge comes in, is full, fades or ends, and
 * more where it is off between them. It comes to nothing with its slope and its curvature, so past an edge the rail
 * is the smooth rail.
 */
import {
  basisFunction,
  clampedBasis,
  createScratch,
  DEFAULT_TOLERANCES,
  refineKnotsSurface,
  surfaceEvalGridInto,
  surfaceFromHomogeneous,
} from '@openshaper/geom';
import type { ClampedBasis, NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, CURVES_BUDGET, CURVES_LAYOUT } from '../clean/budget';
import { breaksOf } from './curve';
import type { PanelName } from './heights';
import { addedOf, halve, placeAt, sameKnot, shareAt, spansOf } from './knots';
import type { EdgeKnots, Posts, Span } from './knots';
import type { Notch } from './notch';
import { planPoint, xAt } from './outline';
import type { Plan } from './outline';
import { placeOf, Refused } from './refuse';
import { alongOutline, BETWEEN } from './ring';
import type { SectionAt } from './ring';
import type { OutlineSamples } from './room';
import { amountAt, runOf } from './run';
import type { Run } from './run';
import { ACROSS } from './section';
import type { RailSection } from './section';
import type { HardEdge } from './types';

/** An edge along a board of a given length. */
export interface EdgeRun extends Run {
  readonly hard: number;
}

/** The edges of each join that are hard at all. */
export type EdgeRuns = Readonly<Record<PanelName, readonly EdgeRun[]>>;

export function edgeRuns(edges: readonly HardEdge[], length: number): EdgeRuns {
  const on = (seam: PanelName): EdgeRun[] =>
    edges
      .filter((e) => e.seam === seam && e.hard > 0)
      .map(({ hard, places }) => ({ hard, ...runOf(places, length) }));
  return { deck: on('deck'), bottom: on('bottom') };
}

/** How hard a join is at x (section 2.1, rule 8). Its edges do not overlap. */
export function hardAt(runs: readonly EdgeRun[], x: number): number {
  let most = 0;
  for (const run of runs) most = Math.max(most, run.hard * amountAt(run, x)[0]);
  return most;
}

const { constraint, newtonMaxIter, point } = DEFAULT_TOLERANCES;

/**
 * The places where the outline goes past x cm from the tail, as shares of its half. A stretch that runs along x itself,
 * as a straight tail edge does at 0, is no place of its own: only a stretch from one side to the other is.
 */
export function meets(x: number, plan: Plan, { l, x: xs }: OutlineSamples): number[] {
  const p = planPoint();
  const out: number[] = [];
  let from = 0;
  let side = 0;
  for (let i = 0; i < l.length; i++) {
    const off = xs[i]! - x;
    if (Math.abs(off) <= point) continue;
    const now = Math.sign(off);
    if (side !== 0 && now !== side) {
      let [a, b] = [from, l[i]!];
      let at = 0.5 * (a + b);
      for (let n = 0; n < 2 * newtonMaxIter; n++) {
        plan.at(at, p);
        if (Math.abs(p.x - x) <= constraint) break;
        if (Math.sign(p.x - x) === side) a = at;
        else b = at;
        const next = at - (p.x - x) / p.tx;
        at = next > a && next < b ? next : 0.5 * (a + b);
      }
      out.push(at / plan.length);
    }
    [from, side] = [l[i]!, now];
  }
  return out;
}

/** Where the edges of one join change the rail along the outline. */
interface Marks {
  /** Every place where one comes in, is full, fades or ends, and the outline's two ends. */
  readonly posts: Posts;
  /** The stretches that are not smooth, each from one post to another, by their numbers. */
  readonly stretches: readonly (readonly [from: number, to: number])[];
}

const ascending = (a: number, b: number): number => a - b;

/**
 * `knots`: the ring's. A post that would be one with a knot is that knot. `tip`: the arc in which the edge of a cut comes
 * in, which is there from then on; an edge of the rail that runs into it goes over to that one.
 */
function marksOf(
  runs: readonly EdgeRun[],
  plan: Plan,
  samples: OutlineSamples,
  knots: readonly number[],
  tip: Notch['tip'] | undefined,
): Marks {
  const [from, to] = tip ?? [Infinity, Infinity];
  const known = [...knots];
  const at = (ends: 'outer' | 'inner'): number[] =>
    runs
      .flatMap(({ rise, fall }) => {
        const [a, b] = ends === 'outer' ? [rise?.[0], fall?.[1]] : [rise?.[1], fall?.[0]];
        return [a, b].filter((x) => x !== undefined);
      })
      .flatMap((x) => meets(x, plan, samples))
      .filter((s) => s < to)
      .map((s) => {
        const same = sameKnot(known, s);
        if (same === undefined) known.push(s);
        return same ?? s;
      });
  const inside = (s: number): boolean => {
    const x = xAt(plan, s);
    return runs.some(({ rise, fall }) => (!rise || x > rise[0]) && (!fall || x < fall[1]));
  };
  const ends = at('outer');
  const comesIn = tip && !inside(from) ? [from] : [];
  const outer = [...new Set([0, ...ends.filter((s) => s <= from), ...comesIn, 1])].sort(ascending);
  const posts = [...new Set([...outer, ...ends, ...at('inner'), ...(tip ?? [])])].sort(ascending);
  return {
    posts,
    stretches: outer.slice(1).flatMap((b, i) => {
      const a = outer[i]!;
      const middle = 0.5 * (a + b);
      return middle > from || inside(middle) ? [[posts.indexOf(a), posts.indexOf(b)] as const] : [];
    }),
  };
}

/** The rows of controls an edge changes: the strip's, from beside the panel's edge to beside the widest line. */
const ROWS: Readonly<Record<PanelName, readonly number[]>> = {
  deck: [1, 2, 3, 4],
  bottom: [9, 8, 7, 6],
};
/** With fewer knots inside a stretch there is next to nothing for a change that comes to nothing at both its ends. */
const LEAST = 3;

/**
 * `ring` with one join's edges on it, its knots their posts and `added` (places between those) beside its own.
 * `null` where a stretch has too few knots.
 */
function edged(
  ring: NurbsSurface,
  which: PanelName,
  { posts, stretches }: Marks,
  added: readonly number[],
  sectionAt: SectionAt,
): NurbsSurface | null {
  const knots = breaksOf(ring.u as ClampedBasis);
  const more: number[] = [];
  for (const s of [...posts, ...added.map((c) => shareAt(posts, c))])
    if (sameKnot(knots, s) === undefined && sameKnot(more, s) === undefined) more.push(s);
  const { u, v, cw } = more.length > 0 ? refineKnotsSurface(ring, 'u', more) : ring;
  const U = u as ClampedBasis;
  const out = Float64Array.from(cw);
  for (const [i, j] of stretches) {
    const [a, b] = [posts[i]!, posts[j]!];
    const inner = breaksOf(U).filter((k) => k > a && k < b);
    if (inner.length < LEAST) return null;
    const gone = [a > 0, b < 1] as const;
    const V = clampedBasis(3, [a, a, a, a, ...inner, b, b, b, b]);
    const along = alongOutline(V, gone);
    const at = along.stations.map(sectionAt);
    // where these splines are the ring's own: all but the three that end sharply at an end inside
    const first = U.knots.lastIndexOf(a) - 3;
    const [from, to] = [gone[0] ? 3 : 0, V.count - (gone[1] ? 3 : 0)];
    for (const row of ROWS[which]) {
      const [inward, up] = [0, 1].map((k) => at.map((q) => q.change?.[2 * row + k] ?? 0));
      const change = [
        along.level(inward!.map((d, k) => d * at[k]!.nx)),
        along.straight(inward!.map((d, k) => d * at[k]!.ny)),
        along.level(up!),
      ];
      for (let k = from; k < to; k++)
        change.forEach((c, axis) => {
          const to = 4 * ((first + k) * v.count + row) + axis;
          out[to] = out[to]! + c[k]!;
        });
    }
  }
  return surfaceFromHomogeneous({ u: U, v, cw: out });
}

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 1 });
/** Where across a strip it is compared with the exact one: v from the panel's edge to the widest line. */
const LINES: Readonly<Record<PanelName, Float64Array>> = {
  deck: Float64Array.from(
    { length: CURVES_LAYOUT.section },
    (_, i) => 1 + i / CURVES_LAYOUT.section,
  ),
  bottom: Float64Array.from(
    { length: CURVES_LAYOUT.section },
    (_, i) => 3 - i / CURVES_LAYOUT.section,
  ),
};
/** How fast the section runs over v at either end, in lengths of its first leg. */
const PACE = ACROSS.degree / (ACROSS.knots[ACROSS.degree + 1]! - ACROSS.knots[ACROSS.degree]!);

/** How far an edge's strip is off the exact one. */
interface Off {
  /** Its angle at the edge, degrees. */
  readonly degrees: number;
  /** The most of its places, square to itself, cm. */
  readonly cm: number;
}

/** `band` at s against `ring` with the exact change of the section there on it. */
function offAt(
  ring: NurbsSurface,
  band: NurbsSurface,
  which: PanelName,
  s: number,
  q: RailSection,
): Off {
  const lines = LINES[which];
  const [is, was] = [band, ring].map((surface) => {
    const d = new Float64Array(9 * lines.length);
    surfaceEvalGridInto(surface, Float64Array.of(s), lines, 1, d, SCRATCH);
    return d;
  }) as [Float64Array, Float64Array];
  /** What the exact change does to a sum of the strip's controls with these weights. */
  const sum = (weight: (row: number) => number): readonly [number, number, number] => {
    let [inward, up] = [0, 0];
    for (const row of ROWS[which]) {
      inward += weight(row) * (q.change?.[2 * row] ?? 0);
      up += weight(row) * (q.change?.[2 * row + 1] ?? 0);
    }
    return [inward * q.nx, inward * q.ny, up];
  };
  const normal = (o: number): [number, number, number] => {
    const [ux, uy, uz, vx, vy, vz] = is.subarray(o + 3, o + 9) as unknown as number[];
    const n = [uy! * vz! - uz! * vy!, uz! * vx! - ux! * vz!, ux! * vy! - uy! * vx!] as const;
    const l = Math.hypot(...n);
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  const beside = ROWS[which][0]!;
  const sign = which === 'deck' ? 1 : -1;
  const leg = sum((row) => (row === beside ? sign * PACE : 0)).map((d, k) => was[6 + k]! + d);
  const n = normal(0);
  const out = Math.abs(n[0] * leg[0]! + n[1] * leg[1]! + n[2] * leg[2]!) / Math.hypot(...leg);
  let cm = 0;
  for (let i = 1; i < lines.length; i++) {
    const [o, m] = [9 * i, normal(9 * i)];
    const d = sum((row) => basisFunction(ACROSS, row, lines[i]!));
    cm = Math.max(
      cm,
      Math.abs([0, 1, 2].reduce((t, k) => t + (is[o + k]! - was[o + k]! - d[k]!) * m[k]!, 0)),
    );
  }
  return { degrees: (Math.asin(Math.min(1, out)) * 180) / Math.PI, cm };
}

/** One join's edges on `ring`, with more knots wherever the strip is off by more than the budget. */
function chooseEdges(
  ring: NurbsSurface,
  which: PanelName,
  marks: Marks,
  plan: Plan,
  sectionAt: SectionAt,
): { readonly band: NurbsSurface; readonly added: readonly number[]; readonly off: Off } {
  const { posts, stretches } = marks;
  const knots = breaksOf(ring.u as ClampedBasis).filter((k) => !posts.includes(k));
  const stuck = (place: number): Refused => {
    const x = xAt(plan, shareAt(posts, place));
    return new Refused(
      'detail',
      `The hard edge changes too suddenly ${placeOf(x)}. Bring it in, or fade it out, over a longer stretch.`,
      x,
    );
  };
  const size = (q: Span): number => shareAt(posts, q.to) - shareAt(posts, q.from);
  let spans = stretches.flatMap(([i, j]) => {
    const own = knots.filter((k) => k > posts[i]! && k < posts[j]!).map((k) => placeAt(posts, k));
    const breaks = [...Array.from({ length: j - i + 1 }, (_, k) => i + k), ...own].sort(ascending);
    let run = spansOf(breaks);
    while (run.length <= LEAST) {
      const longest = run.reduce((m, q, k) => (size(q) > size(run[m]!) ? k : m), 0);
      run = halve(run, new Set([longest]), stuck);
    }
    return run;
  });
  for (;;) {
    const added = addedOf(spans);
    const band = edged(ring, which, marks, added, sectionAt)!;
    const off = spans.map(({ from, to }): Off => {
      const all = BETWEEN.map((f) => {
        const s = shareAt(posts, from + f * (to - from));
        return offAt(ring, band, which, s, sectionAt(s));
      });
      return {
        degrees: Math.max(...all.map((q) => q.degrees)),
        cm: Math.max(...all.map((q) => q.cm)),
      };
    });
    const bad = new Set(
      off.flatMap(({ degrees, cm }, i) =>
        degrees > CLEAN_BUDGET.g1Degrees || cm > CURVES_BUDGET.ring ? [i] : [],
      ),
    );
    if (bad.size === 0)
      return {
        band,
        added,
        off: {
          degrees: Math.max(...off.map((q) => q.degrees)),
          cm: Math.max(...off.map((q) => q.cm)),
        },
      };
    spans = halve(spans, bad, stuck);
  }
}

export interface EdgedRing {
  /** The ring with every hard edge on it: the smooth one itself where there is none. */
  readonly band: NurbsSurface;
  readonly knots: Readonly<Record<PanelName, EdgeKnots>>;
  /** The most a strip is off between its stations; `null` where its knots were given. */
  readonly miss: Off | null;
}

/** The two joins in the order their edges go on. The bottom's is the usual one, so a deck edge leaves it alone. */
const JOINS = ['bottom', 'deck'] as const;

/**
 * The hard edges on a smooth ring. `held`: the knots of an earlier build of nearly the same board, kept for a join
 * whose edges still have as many posts.
 */
export function ringWithEdges(
  smooth: NurbsSurface,
  runs: EdgeRuns,
  {
    plan,
    samples,
    section,
    notch,
  }: { plan: Plan; samples: OutlineSamples; section: SectionAt; notch: Notch | null },
  held?: Readonly<Record<PanelName, EdgeKnots>>,
): EdgedRing {
  let band = smooth;
  const knots: Record<PanelName, EdgeKnots> = {
    deck: { posts: 0, added: [] },
    bottom: { posts: 0, added: [] },
  };
  let miss: Off | null = held ? null : { degrees: 0, cm: 0 };
  for (const which of JOINS) {
    if (runs[which].length === 0 && !notch?.hard[which]) continue;
    const own = breaksOf(band.u as ClampedBasis);
    const marks = marksOf(runs[which], plan, samples, own, notch?.tip);
    const posts = marks.posts.length;
    const kept = held?.[which].posts === posts ? held[which] : null;
    const again = kept && edged(band, which, marks, kept.added, section);
    if (kept && again) {
      band = again;
      knots[which] = kept;
      continue;
    }
    const chosen = chooseEdges(band, which, marks, plan, section);
    band = chosen.band;
    knots[which] = { posts, added: chosen.added };
    if (miss)
      miss = {
        degrees: Math.max(miss.degrees, chosen.off.degrees),
        cm: Math.max(miss.cm, chosen.off.cm),
      };
  }
  return { band, knots, miss };
}
