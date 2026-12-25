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
 *
 * Two different halves get theirs together, because a change that is there on the stringer goes on from the one to the
 * other (meeting.ts).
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
import { meeting } from './meeting';
import type { Half } from './meeting';
import type { Notch } from './notch';
import { planPoint, xAt } from './outline';
import type { Plan } from './outline';
import { onSide, placeOf, Refused } from './refuse';
import { alongOutline, BETWEEN } from './ring';
import type { AlongOutline, SectionAt } from './ring';
import type { OutlineSamples } from './room';
import { amountAt, runOf } from './run';
import type { Run } from './run';
import { ACROSS } from './section';
import type { RailSection } from './section';
import { goesOver } from './sides';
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

/** A half of the rail that is to get its hard edges. */
export interface EdgeHalf {
  readonly smooth: NurbsSurface;
  readonly edges: EdgeRuns;
  readonly plan: Plan;
  readonly samples: OutlineSamples;
  readonly section: SectionAt;
  readonly notch: Notch | null;
}

/** Where the edges of one join change the rail along the outline. */
interface Marks {
  /** Every place where one comes in, is full, fades or ends, and the outline's two ends. */
  readonly posts: Posts;
  /** The stretches that are not smooth, each from one post to another, by their numbers. */
  readonly stretches: readonly (readonly [from: number, to: number])[];
}

const ascending = (a: number, b: number): number => a - b;
/** Whether x is inside one of the runs, not at its very end. */
const covered = (runs: readonly EdgeRun[], x: number): boolean =>
  runs.some(({ rise, fall }) => (!rise || x > rise[0] + point) && (!fall || x < fall[1] - point));

/**
 * `knots`: the ring's. A post that would be one with a knot is that knot. The edge of a cut comes in over the arc of its
 * tip and is there from then on; an edge of the rail that runs into it goes over to that one. The edges of the `other`
 * side, where it differs, have a say on this one round the nose and the tail (sides.ts).
 */
function marksOf(
  { edges, plan, samples, notch }: EdgeHalf,
  which: PanelName,
  knots: readonly number[],
  other: EdgeHalf | undefined,
): Marks {
  const [from, to] = notch?.tip ?? [Infinity, Infinity];
  const [nose, tail] = other ? goesOver(plan.length) : [0, 1];
  const [here, there] = [edges[which], other?.edges[which] ?? []];
  /** Whether the other side has an edge at x, as this one goes over to it: round its tail that is its cut's, if it has one. */
  const beyond = (x: number, round: 'nose' | 'tail'): boolean =>
    round === 'tail' && other?.notch ? other.notch.hard[which] > 0 : covered(there, x);
  const inside = (s: number): boolean => {
    const x = xAt(plan, s);
    return (
      s > from ||
      covered(here, x) ||
      (s < nose && beyond(x, 'nose')) ||
      (s > tail && beyond(x, 'tail'))
    );
  };
  const known = [...knots];
  const asKnot = (s: number): number => {
    const same = sameKnot(known, s);
    if (same === undefined) known.push(s);
    return same ?? s;
  };
  const at = (ends: 'outer' | 'inner'): number[] => {
    const met = (runs: readonly EdgeRun[]): number[] =>
      runs
        .flatMap(({ rise, fall }) => {
          const [a, b] = ends === 'outer' ? [rise?.[0], fall?.[1]] : [rise?.[1], fall?.[0]];
          return [a, b].filter((x) => x !== undefined);
        })
        .flatMap((x) => meets(x, plan, samples));
    return [
      ...met(here).filter((s) => s < to),
      ...met(there).filter((s) => s < nose || (s > tail && !other?.notch)),
    ].map(asKnot);
  };
  const ends = at('outer');
  if (other)
    for (const [s, round] of [
      [nose, 'nose'],
      [tail, 'tail'],
    ] as const)
      if (!inside(s) && beyond(xAt(plan, s), round)) ends.push(asKnot(s));
  if (notch) ends.push(from);
  const outer = [...new Set([0, ...ends.filter((s) => !inside(s)), 1])].sort(ascending);
  const posts = [...new Set([...outer, ...ends, ...at('inner'), ...(notch?.tip ?? [])])];
  posts.sort(ascending);
  return {
    posts,
    stretches: outer.slice(1).flatMap((b, i) => {
      const a = outer[i]!;
      return inside(0.5 * (a + b)) ? [[posts.indexOf(a), posts.indexOf(b)] as const] : [];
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

/** The splines along the outline of what an edge adds to the ring on one stretch. */
interface Strip {
  readonly basis: ClampedBasis;
  readonly along: AlongOutline;
  /** The exact sections at their stations. */
  readonly at: readonly RailSection[];
  /** Which of them are the ring's own: all but the three that end sharply at an end inside. */
  readonly own: readonly [from: number, to: number];
  /** The number on the ring of the first of them. */
  readonly first: number;
}

/**
 * `ring` with the posts and `added` (places between those) as knots beside its own, and the splines on each stretch.
 * `null` where one has too few knots.
 */
function stripsOn(
  ring: NurbsSurface,
  { posts, stretches }: Marks,
  added: readonly number[],
  section: SectionAt,
): { readonly refined: NurbsSurface; readonly strips: readonly Strip[] } | null {
  const knots = breaksOf(ring.u as ClampedBasis);
  const more: number[] = [];
  for (const s of [...posts, ...added.map((c) => shareAt(posts, c))])
    if (sameKnot(knots, s) === undefined && sameKnot(more, s) === undefined) more.push(s);
  const refined = more.length > 0 ? refineKnotsSurface(ring, 'u', more) : ring;
  const U = refined.u as ClampedBasis;
  const strips: Strip[] = [];
  for (const [i, j] of stretches) {
    const [a, b] = [posts[i]!, posts[j]!];
    const inner = breaksOf(U).filter((k) => k > a && k < b);
    if (inner.length < LEAST) return null;
    const gone = [a > 0, b < 1] as const;
    const basis = clampedBasis(3, [a, a, a, a, ...inner, b, b, b, b]);
    const along = alongOutline(basis, gone);
    const own = [gone[0] ? 3 : 0, basis.count - (gone[1] ? 3 : 0)] as const;
    const at = along.stations.map(section);
    strips.push({ basis, along, at, own, first: U.knots.lastIndexOf(a) - 3 });
  }
  return { refined, strips };
}

/** What an edge adds to one row of the ring's controls, at each station of a strip: in x, y and z. */
function changeOf({ at }: Strip, row: number): readonly [x: number[], y: number[], z: number[]] {
  const [inward, up] = [0, 1].map((k) => at.map((q) => q.change?.[2 * row + k] ?? 0));
  return [inward!.map((d, k) => d * at[k]!.nx), inward!.map((d, k) => d * at[k]!.ny), up!];
}

/** The controls of a change in x, y and z on each strip of each half, from its values there. */
type Solve = (change: readonly (readonly ReturnType<typeof changeOf>[])[]) => Float64Array[][][];

/** On equal sides the mirrored half carries on; two different ones meet on the stringer where the change is there on both. */
function solverOf(halves: readonly (readonly Strip[])[], lengths: readonly number[]): Solve {
  const [left, right] = halves;
  if (!left || !right)
    return ([one]) => [
      one!.map(([x, y, z], k) => {
        const { along } = left![k]!;
        return [along.level(x), along.straight(y), along.level(z)];
      }),
    ];
  const [f, g] = [left, right].map(
    (strips, i): Half => ({
      cm: lengths[i]!,
      splines: strips.map(({ basis, along }) => ({
        basis,
        places: along.stations.length,
        solve: along.level,
      })),
    }),
  );
  const touches = (strips: readonly Strip[], end: 0 | 1): boolean =>
    strips.some(({ basis }) => basis.domain[end] === end);
  const meet = meeting(f!, g!, [
    touches(left, 0) && touches(right, 0),
    touches(left, 1) && touches(right, 1),
  ]);
  return ([p, q]) => {
    const axes = ([0, 1, 2] as const).map((axis) =>
      meet(
        axis,
        p!.map((v) => v[axis]),
        q!.map((v) => v[axis]),
      ),
    );
    return [left, right].map((strips, side) =>
      strips.map((_, k) => axes.map((halves) => halves[side]![k]!)),
    );
  };
}

/** `bands` with one join's edges on them. `null` where a stretch has too few knots. */
function edged(
  bands: readonly NurbsSurface[],
  halves: readonly EdgeHalf[],
  which: PanelName,
  marks: readonly Marks[],
  added: readonly (readonly number[])[],
): NurbsSurface[] | null {
  const on = halves.flatMap(
    ({ section }, i) => stripsOn(bands[i]!, marks[i]!, added[i]!, section) ?? [],
  );
  if (on.length < halves.length) return null;
  const solve = solverOf(
    on.map((q) => q.strips),
    halves.map((q) => q.plan.length),
  );
  const out = on.map((q) => Float64Array.from(q.refined.cw));
  for (const row of ROWS[which])
    solve(on.map(({ strips }) => strips.map((q) => changeOf(q, row)))).forEach((strips, i) =>
      strips.forEach((change, k) => {
        const { refined, strips } = on[i]!;
        const { own, first } = strips[k]!;
        for (let j = own[0]; j < own[1]; j++)
          change.forEach((c, axis) => {
            const to = 4 * ((first + j) * refined.v.count + row) + axis;
            out[i]![to] = out[i]![to]! + c[j]!;
          });
      }),
    );
  return on.map(({ refined: { u, v } }, i) => surfaceFromHomogeneous({ u, v, cw: out[i]! }));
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

/** The knots of one half's strips while they are being chosen. */
function choosing(
  ring: NurbsSurface,
  { plan, section }: EdgeHalf,
  which: PanelName,
  { posts, stretches }: Marks,
) {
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
  return {
    added: (): number[] => addedOf(spans),
    /** How far `band` is off the exact strip. `null` where that is too much: then the spans it is in are halved. */
    check(band: NurbsSurface): Off | null {
      const off = spans.map(({ from, to }): Off => {
        const all = BETWEEN.map((f) => {
          const s = shareAt(posts, from + f * (to - from));
          return offAt(ring, band, which, s, section(s));
        });
        return worstOf(all);
      });
      const bad = new Set(
        off.flatMap(({ degrees, cm }, i) =>
          degrees > CLEAN_BUDGET.g1Degrees || cm > CURVES_BUDGET.ring ? [i] : [],
        ),
      );
      if (bad.size === 0) return worstOf(off);
      spans = halve(spans, bad, stuck);
      return null;
    },
  };
}

const worstOf = (off: readonly Off[]): Off => ({
  degrees: Math.max(0, ...off.map((q) => q.degrees)),
  cm: Math.max(0, ...off.map((q) => q.cm)),
});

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
 * The hard edges on the smooth ring of a board, or on both of them where its sides differ: the left one and the right
 * one. `held`: the knots of an earlier build of nearly the same board, kept for a join whose edges still have as many
 * posts.
 */
export function ringsWithEdges(
  halves: readonly EdgeHalf[],
  held?: readonly Readonly<Record<PanelName, EdgeKnots>>[],
): EdgedRing[] {
  /** Runs what is worked out for one half. Where there are two, a refusal names the side. */
  const each = <T>(f: (half: EdgeHalf, i: number) => T): T[] =>
    halves.map((half, i) =>
      halves.length > 1 ? onSide(i === 0 ? 'left' : 'right', () => f(half, i)) : f(half, i),
    );
  let bands = halves.map((q) => q.smooth);
  const knots = halves.map(() => ({
    deck: { posts: 0, added: [] as readonly number[] },
    bottom: { posts: 0, added: [] as readonly number[] },
  }));
  let miss = held ? null : halves.map((): Off => ({ degrees: 0, cm: 0 }));
  for (const which of JOINS) {
    if (halves.every(({ edges, notch }) => edges[which].length === 0 && !notch?.hard[which]))
      continue;
    const marks = halves.map((half, i) =>
      marksOf(half, which, breaksOf(bands[i]!.u as ClampedBasis), halves[1 - i]),
    );
    const posts = marks.map((q) => q.posts.length);
    const kept = held?.every((q, i) => q[which].posts === posts[i])
      ? held.map((q) => q[which].added)
      : null;
    const again = kept && edged(bands, halves, which, marks, kept);
    if (kept && again) {
      bands = again;
      kept.forEach((added, i) => (knots[i]![which] = { posts: posts[i]!, added }));
      continue;
    }
    const spans = each((half, i) => choosing(bands[i]!, half, which, marks[i]!));
    for (;;) {
      const added = spans.map((q) => q.added());
      const now = edged(bands, halves, which, marks, added)!;
      const off = each((_, i) => spans[i]!.check(now[i]!));
      if (off.includes(null)) continue;
      bands = now;
      added.forEach((c, i) => (knots[i]![which] = { posts: posts[i]!, added: c }));
      miss = miss && miss.map((was, i) => worstOf([was, off[i]!]));
      break;
    }
  }
  return bands.map((band, i) => ({ band, knots: knots[i]!, miss: miss && miss[i]! }));
}

/** The same on the one ring of a board with equal sides. */
export const ringWithEdges = (
  smooth: NurbsSurface,
  edges: EdgeRuns,
  shape: Omit<EdgeHalf, 'smooth' | 'edges'>,
  held?: Readonly<Record<PanelName, EdgeKnots>>,
): EdgedRing => ringsWithEdges([{ ...shape, smooth, edges }], held && [held])[0]!;
