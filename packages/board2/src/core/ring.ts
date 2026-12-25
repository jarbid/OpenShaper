// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail ring: one smooth surface through exact sections of the rail (docs/design/core-design.md, 3.1). Along
 * it u is the share s of the half outline, from the nose to the tail; across it v is the section's (section.ts).
 *
 * Each of a section's controls is a cubic spline in s through its own values at the stations, which are the
 * averages of u's knots. So the ring is the exact section at every station, and between two of them nothing but
 * the smoothest cubic through them. At the nose and the tail x and z are level and y is straight: the
 * mirrored half carries on with continuous curvature. Two different halves are each made like that in their own
 * frame, and share their slope and their curvature there (meeting.ts).
 */
import {
  basisFunction,
  clampedBasis,
  createScratch,
  prepareInterpolation,
  surfaceEvalGridInto,
  surfaceFromHomogeneous,
} from '@openshaper/geom';
import type { ClampedBasis, InterpolationSite, NurbsSurface } from '@openshaper/geom';
import { CURVES_BUDGET, CURVES_LAYOUT } from '../clean/budget';
import { halve, innerOf, jointsOf, shareAt, spansOf } from './knots';
import type { Span } from './knots';
import { meeting } from './meeting';
import type { AtEnds, Half } from './meeting';
import { xAt } from './outline';
import type { Plan } from './outline';
import { onSide, placeOf, Refused } from './refuse';
import { ACROSS } from './section';
import type { RailSection } from './section';

/** The rail's exact section at s. */
export type SectionAt = (s: number) => RailSection;

/** Splines on one set of knots along the outline: control values from the values at `stations`. */
export interface AlongOutline {
  readonly stations: readonly number[];
  /** Level at an end on the stringer, or with this slope there: x and z, which the mirrored half carries on. */
  readonly level: (values: readonly number[], slopes?: AtEnds) => Float64Array;
  /** Straight at one: y. */
  readonly straight: (values: readonly number[]) => Float64Array;
}

/**
 * Splines on `U` through values at its stations. Both its ends are on the stringer but those that are `gone`: there
 * the spline has come to nothing, with its slope and its curvature, and there is no station.
 */
export function alongOutline(
  U: ClampedBasis,
  gone: readonly [boolean, boolean] = [false, false],
): AlongOutline {
  const mean = (i: number): number => (U.knots[i + 1]! + U.knots[i + 2]! + U.knots[i + 3]!) / 3;
  // the ends' own conditions stand in for the averages nearest them
  const [first, last] = gone.map((g) => (g ? 3 : 2)) as [number, number];
  const inner = Array.from({ length: U.count - first - last }, (_, i) => mean(i + first));
  const [a, b] = U.domain;
  const through = (order: 1 | 2) => {
    const ends = [a, b].map((t, i): InterpolationSite[] =>
      (gone[i] ? ([0, 1, 2] as const) : ([0, order] as const)).map((k) => ({ t, order: k })),
    );
    const it = prepareInterpolation(U, [
      ...ends[0]!,
      ...inner.map((t) => ({ t, order: 0 as const })),
      ...ends[1]!.reverse(),
    ]);
    return (v: readonly number[], [from, to]: AtEnds = [0, 0]): Float64Array =>
      it.solve([
        ...(gone[0] ? [0, 0, 0] : [v[0]!, from]),
        ...v.slice(gone[0] ? 0 : 1, gone[1] ? v.length : -1),
        ...(gone[1] ? [0, 0, 0] : [to, v[v.length - 1]!]),
      ]);
  };
  return {
    stations: [...(gone[0] ? [] : [a]), ...inner, ...(gone[1] ? [] : [b])],
    level: through(1),
    straight: through(2),
  };
}

const basisOn = (knots: readonly number[]): ClampedBasis =>
  clampedBasis(3, [0, 0, 0, 0, ...knots, 1, 1, 1, 1]);

/** x, y and z of each of the section's controls, at every station. */
const valuesOf = (
  at: readonly RailSection[],
): (readonly [x: number[], y: number[], z: number[]])[] =>
  Array.from({ length: ACROSS.count }, (_, j) => [
    at.map((q) => q.x + q.controls[2 * j]! * q.nx),
    at.map((q) => q.y + q.controls[2 * j]! * q.ny),
    at.map((q) => q.controls[2 * j + 1]!),
  ]);

/** The ring with these x, y and z for each of the section's controls. */
function bandOf(U: ClampedBasis, rows: readonly (readonly Float64Array[])[]): NurbsSurface {
  const nv = ACROSS.count;
  const cw = new Float64Array(4 * U.count * nv);
  rows.forEach(([x, y, z], j) => {
    for (let i = 0; i < U.count; i++) cw.set([x![i]!, y![i]!, z![i]!, 1], 4 * (i * nv + j));
  });
  return surfaceFromHomogeneous({ u: U, v: ACROSS, cw });
}

/** The ring whose u has these knots between 0 and 1. */
export function ringOn(knots: readonly number[], sectionAt: SectionAt): NurbsSurface {
  const U = basisOn(knots);
  const along = alongOutline(U);
  const rows = valuesOf(along.stations.map(sectionAt));
  return bandOf(
    U,
    rows.map(([x, y, z]) => [along.level(x), along.straight(y), along.level(z)]),
  );
}

/** One of two different halves of the rail. On the stringer both have the same section. */
export interface HalfRail {
  readonly plan: Pick<Plan, 'length'>;
  readonly section: SectionAt;
}

/** The rings of the left half and of the right one, each on knots of its own. */
export function ringsOn(
  [leftKnots, rightKnots]: readonly [readonly number[], readonly number[]],
  left: HalfRail,
  right: HalfRail,
): readonly [NurbsSurface, NurbsSurface] {
  const halfOf = (knots: readonly number[], { plan, section }: HalfRail) => {
    const U = basisOn(knots);
    const { stations, level } = alongOutline(U);
    const spline = { basis: U, places: stations.length, solve: level };
    const half: Half = { splines: [spline], cm: plan.length };
    return { U, half, rows: valuesOf(stations.map(section)) };
  };
  const [a, b] = [halfOf(leftKnots, left), halfOf(rightKnots, right)];
  const meet = meeting(a.half, b.half);
  /** x, y and z of each of the section's controls, on the left and on the right. */
  const solved = a.rows.map((row, j) =>
    ([0, 1, 2] as const).map((axis) => meet(axis, [row[axis]], [b.rows[j]![axis]])),
  );
  const controls = (side: 0 | 1): Float64Array[][] =>
    solved.map((row) => row.map((halves) => halves[side][0]!));
  return [bandOf(a.U, controls(0)), bandOf(b.U, controls(1))];
}

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 1 });
/** Where across the ring is compared with a section, and what each of the section's controls weighs there. */
const LINES = Float64Array.from(
  { length: 2 * CURVES_LAYOUT.section + 1 },
  (_, i) => 1 + i / CURVES_LAYOUT.section,
);
const WEIGHTS = Array.from(LINES, (v) =>
  Array.from({ length: ACROSS.count }, (_, j) => basisFunction(ACROSS, j, v)),
);

/** How far the ring is from the exact section at s, square to itself: the most over {@link LINES}, cm. */
export function ringMiss(band: NurbsSurface, s: number, q: RailSection): number {
  const d = new Float64Array(9 * LINES.length);
  surfaceEvalGridInto(band, Float64Array.of(s), LINES, 1, d, SCRATCH);
  let worst = 0;
  for (let i = 0; i < LINES.length; i++) {
    const o = 9 * i;
    const [ux, uy, uz] = [d[o + 3]!, d[o + 4]!, d[o + 5]!];
    const [vx, vy, vz] = [d[o + 6]!, d[o + 7]!, d[o + 8]!];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] as const;
    const sum = (a: 0 | 1): number =>
      WEIGHTS[i]!.reduce((total, w, j) => total + w * q.controls[2 * j + a]!, 0);
    const inward = sum(0);
    const off =
      (d[o]! - q.x - inward * q.nx) * n[0] +
      (d[o + 1]! - q.y - inward * q.ny) * n[1] +
      (d[o + 2]! - sum(1)) * n[2];
    worst = Math.max(worst, Math.abs(off) / Math.hypot(...n));
  }
  return worst;
}

/** Where a span is compared with the exact section, as shares of it. */
export const BETWEEN = [0.25, 0.5, 0.75] as const;

export interface ChosenRing {
  /** Its knots, places on the outline (knots.ts). */
  readonly knots: readonly number[];
  readonly band: NurbsSurface;
  /** The most it is off the exact sections between its stations, cm. */
  readonly miss: number;
}

/** Half an outline that is to get its ring. */
export interface RingAsked {
  readonly plan: Plan;
  readonly section: SectionAt;
  /**
   * Whether its cut has an edge of its own. The top of a wide slope runs twenty times as far round the small arc in the
   * middle of the cut as the outline does, so a span beside that arc that is off is off because of the arc's.
   */
  readonly notch: boolean;
}

/** The knots of one half's ring while they are being chosen. */
function choosing({ plan, section, notch }: RingAsked) {
  const start = plan.segments.flatMap((q, i) => {
    const n = Math.max(1, Math.ceil((q.l1 - q.l0) / CURVES_LAYOUT.span));
    return Array.from({ length: n }, (_, k) => i + k / n);
  });
  let spans = spansOf([...start, plan.segments.length]);
  const joints = jointsOf(plan);
  const inArc = (q: Span | undefined): boolean =>
    q !== undefined && plan.segments[Math.floor(q.from)]!.kind === 'crotch';
  const stuck = (place: number): Refused => {
    const x = xAt(plan, shareAt(joints, place));
    return new Refused(
      'detail',
      `The rail changes too suddenly ${placeOf(x)}. Spread the change over a longer stretch.`,
      x,
    );
  };
  return {
    /** The knots as they are now: places on the outline, and the shares of it that those are. */
    now() {
      const knots = innerOf(spans);
      return { knots, shares: knots.map((c) => shareAt(joints, c)) };
    },
    /** The most `band` is off the exact sections. `null` where that is too much: then the spans it is in are halved. */
    check(band: NurbsSurface): number | null {
      const miss = spans.map(({ from, to }) =>
        Math.max(
          ...BETWEEN.map((f) => {
            const s = shareAt(joints, from + f * (to - from));
            return ringMiss(band, s, section(s));
          }),
        ),
      );
      const bad = new Set(miss.flatMap((m, i) => (m > CURVES_BUDGET.ring ? [i] : [])));
      if (bad.size === 0) return Math.max(...miss);
      if (notch)
        for (const i of [...bad].filter((i) => !inArc(spans[i])))
          for (const beside of [i - 1, i + 1]) if (inArc(spans[beside])) bad.add(beside);
      spans = halve(spans, bad, stuck);
      return null;
    },
  };
}

/** The ring with knots at the outline's joints and wherever else the exact sections ask for one. */
export function chooseRing(plan: Plan, section: SectionAt, notch = false): ChosenRing {
  const spans = choosing({ plan, section, notch });
  for (;;) {
    const { knots, shares } = spans.now();
    const band = ringOn(shares, section);
    const miss = spans.check(band);
    if (miss !== null) return { knots, band, miss };
  }
}

/** The rings of two different halves: the slopes they share on the stringer hang on the knots of both. */
export function chooseRings(left: RingAsked, right: RingAsked): readonly [ChosenRing, ChosenRing] {
  const [a, b] = [choosing(left), choosing(right)];
  for (;;) {
    const [p, q] = [a.now(), b.now()];
    const [f, g] = ringsOn([p.shares, q.shares], left, right);
    const miss = [onSide('left', () => a.check(f)), onSide('right', () => b.check(g))] as const;
    if (miss[0] !== null && miss[1] !== null)
      return [
        { knots: p.knots, band: f, miss: miss[0] },
        { knots: q.knots, band: g, miss: miss[1] },
      ];
  }
}
