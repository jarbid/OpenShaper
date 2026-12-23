// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail ring: one smooth surface through exact sections of the rail (docs/design/core-design.md, 3.1). Along
 * it u is the share s of the half outline, from the nose to the tail; across it v is the section's (section.ts).
 *
 * Each of a section's controls is a cubic spline in s through its own values at the stations, which are the
 * averages of u's knots. So the ring is the exact section at every station, and between two of them nothing but
 * the smoothest cubic through them. At the nose and the tail x and z are level and y is straight: the
 * mirrored half carries on with continuous curvature.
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
import { halve, innerOf, shareAt, spansOf } from './knots';
import { planPoint } from './outline';
import type { Plan } from './outline';
import { placeOf, Refused } from './refuse';
import { ACROSS } from './section';
import type { RailSection } from './section';

/** The rail's exact section at s. */
export type SectionAt = (s: number) => RailSection;

/** The same, each worked out once. */
export function kept(sectionAt: SectionAt): SectionAt {
  const all = new Map<number, RailSection>();
  return (s) => {
    const have = all.get(s) ?? sectionAt(s);
    all.set(s, have);
    return have;
  };
}

/** Splines on `U` through values at its stations, `level` or `straight` at both ends. */
function alongOutline(U: ClampedBasis): {
  readonly stations: readonly number[];
  readonly level: (values: readonly number[]) => Float64Array;
  readonly straight: (values: readonly number[]) => Float64Array;
} {
  const mean = (i: number): number => (U.knots[i + 1]! + U.knots[i + 2]! + U.knots[i + 3]!) / 3;
  // the ends' own conditions stand in for the first and the last average inside
  const inner = Array.from({ length: U.count - 4 }, (_, i) => mean(i + 2));
  const [a, b] = U.domain;
  const through = (order: 1 | 2) => {
    const sites: InterpolationSite[] = [
      { t: a, order: 0 },
      { t: a, order },
      ...inner.map((t) => ({ t, order: 0 as const })),
      { t: b, order },
      { t: b, order: 0 },
    ];
    const it = prepareInterpolation(U, sites);
    return (v: readonly number[]): Float64Array =>
      it.solve([v[0]!, 0, ...v.slice(1, -1), 0, v[v.length - 1]!]);
  };
  return { stations: [a, ...inner, b], level: through(1), straight: through(2) };
}

/** The ring whose u has these knots between 0 and 1. */
export function ringOn(knots: readonly number[], sectionAt: SectionAt): NurbsSurface {
  const U = clampedBasis(3, [0, 0, 0, 0, ...knots, 1, 1, 1, 1]);
  const along = alongOutline(U);
  const at = along.stations.map(sectionAt);
  const nv = ACROSS.count;
  const cw = new Float64Array(4 * U.count * nv);
  for (let j = 0; j < nv; j++) {
    const x = along.level(at.map((q) => q.x + q.controls[2 * j]! * q.nx));
    const y = along.straight(at.map((q) => q.y + q.controls[2 * j]! * q.ny));
    const z = along.level(at.map((q) => q.controls[2 * j + 1]!));
    for (let i = 0; i < U.count; i++) cw.set([x[i]!, y[i]!, z[i]!, 1], 4 * (i * nv + j));
  }
  return surfaceFromHomogeneous({ u: U, v: ACROSS, cw });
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
const BETWEEN = [0.25, 0.5, 0.75] as const;

export interface ChosenRing {
  /** Its knots, places on the outline (knots.ts). */
  readonly knots: readonly number[];
  readonly band: NurbsSurface;
  /** The most it is off the exact sections between its stations, cm. */
  readonly miss: number;
}

/** The ring with knots at the outline's joints and wherever else the exact sections ask for one. */
export function chooseRing(plan: Plan, sectionAt: SectionAt): ChosenRing {
  const start = plan.segments.flatMap((q, i) => {
    const n = Math.max(1, Math.ceil((q.l1 - q.l0) / CURVES_LAYOUT.span));
    return Array.from({ length: n }, (_, k) => i + k / n);
  });
  let spans = spansOf([...start, plan.segments.length]);
  const stuck = (place: number): Refused => {
    const p = planPoint();
    plan.at(shareAt(plan, place) * plan.length, p);
    return new Refused(
      'detail',
      `The rail changes too suddenly ${placeOf(p.x)}. Spread the change over a longer stretch.`,
      p.x,
    );
  };
  for (;;) {
    const knots = innerOf(spans);
    const band = ringOn(
      knots.map((c) => shareAt(plan, c)),
      sectionAt,
    );
    const miss = spans.map(({ from, to }) =>
      Math.max(
        ...BETWEEN.map((f) => {
          const s = shareAt(plan, from + f * (to - from));
          return ringMiss(band, s, sectionAt(s));
        }),
      ),
    );
    const bad = new Set(miss.flatMap((m, i) => (m > CURVES_BUDGET.ring ? [i] : [])));
    if (bad.size === 0) return { knots, band, miss: Math.max(...miss) };
    spans = halve(spans, bad, stuck);
  }
}
