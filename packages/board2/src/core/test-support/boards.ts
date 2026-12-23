// SPDX-License-Identifier: GPL-3.0-or-later
/** Stored boards typed by hand, for the new engine's tests. */
import { createScratch, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { planOf } from '../outline';
import type { Plan } from '../outline';
import { sectionsOf } from '../section';
import type { RailSection, SectionSource } from '../section';
import type { CurvePoints, CurvesBoard, OutlineCurve, RailCurves } from '../types';

const all = (value: number): CurvePoints => [
  [0, value],
  [1, value],
];

/** A 6'2 squash: 47 cm wide, 6 cm thick, a domed deck and a little vee in the tail. */
export const shortboard: CurvesBoard = {
  model: 'curves',
  length: 188,
  outline: {
    points: [
      { at: 0, out: 0 },
      { at: 0, out: 7, corner: 2.5 },
      { at: 0.08, out: 14 },
      { at: 0.25, out: 20.8 },
      { at: 0.47, out: 23.4 },
      { at: 0.7, out: 20.2 },
      { at: 0.88, out: 11.6 },
      { at: 1, out: 0, corner: 0.8 },
    ],
    parts: ['tail', 'rail'],
  },
  rocker: [
    [0, 5.6],
    [0.15, 2.2],
    [0.45, 0],
    [0.75, 2.6],
    [1, 11.9],
  ],
  deck: [
    [0, 7.8],
    [0.15, 6.6],
    [0.45, 6.1],
    [0.75, 7.7],
    [1, 13.6],
  ],
  deckLines: [
    {
      share: 0.5,
      points: [
        [0, 0.08],
        [0.5, 0.35],
        [1, 0.05],
      ],
    },
    {
      share: 0.75,
      points: [
        [0, 0.2],
        [0.5, 0.95],
        [1, 0.12],
      ],
    },
    {
      share: 0.9,
      points: [
        [0, 0.3],
        [0.5, 1.6],
        [1, 0.2],
      ],
    },
  ],
  bottomLines: [
    {
      share: 0.5,
      points: [
        [0, 0.1],
        [0.3, 0.02],
        [1, 0],
      ],
    },
    { share: 0.75, points: all(0.05) },
    { share: 0.9, points: all(0.1) },
  ],
  rail: {
    band: [
      [0, 2.4],
      [0.5, 4.5],
      [1, 2.2],
    ],
    hardness: [
      [0, 0.6],
      [0.5, 0.5],
      [1, 0.5],
    ],
    tuck: [
      [0, 0.7],
      [0.5, 2],
      [1, 1.4],
    ],
    tuckShape: all(0.5),
    apex: [
      [0, 0.3],
      [0.5, 0.35],
      [1, 0.4],
    ],
  },
};

/** The same with a swallow tail: tips 16 cm apart, 4 cm deep. */
export const swallow: CurvesBoard = {
  ...shortboard,
  outline: {
    points: [
      { at: 4 / 188, out: 0, corner: 0.3 },
      { at: 0, out: 8, corner: 0.7 },
      ...shortboard.outline.points.slice(2),
    ],
    parts: ['tail', 'rail'],
  },
};

/** The same with a round tail: one smooth curve from the stringer to the nose. */
export const roundTail: CurvesBoard = {
  ...shortboard,
  outline: {
    points: [
      { at: 0, out: 0 },
      { at: 0.025, out: 8 },
      { at: 0.1, out: 14.8 },
      ...shortboard.outline.points.slice(3),
    ],
    parts: ['rail'],
  },
};

/** The same with a wing 1.5 cm deep, 30 cm from the tail. */
export const winger: CurvesBoard = {
  ...shortboard,
  outline: {
    points: [
      { at: 0, out: 0 },
      { at: 0, out: 7, corner: 2.5 },
      { at: 0.07, out: 12.6 },
      { at: 0.155, out: 17, corner: 1.2 },
      { at: 0.165, out: 18.5, corner: 0.8 },
      { at: 0.28, out: 21.5 },
      ...shortboard.outline.points.slice(4),
    ],
    parts: ['tail', 'rail', 'rail', 'rail'],
  },
};

/** An outline of straight sides `half` from the stringer, its corners rounded to `tail` and `nose`. */
export const box = (half: number, tail: number, nose = tail): OutlineCurve => ({
  points: [
    { at: 0, out: 0 },
    { at: 0, out: half, corner: tail },
    { at: 1, out: half, corner: nose },
    { at: 1, out: 0 },
  ],
  parts: ['tail', 'rail', 'nose'],
});

export interface Plank {
  readonly length: number;
  readonly outline: OutlineCurve;
  readonly thick: number;
  readonly band: number;
  readonly tuck: number;
  readonly hardness: number;
  readonly tuckShape: number;
  readonly apex: number;
}

/** A board with a flat deck and a flat bottom and one rail all round. */
export const plank = (o: Partial<Plank> = {}): CurvesBoard => {
  const p: Plank = {
    length: 180,
    outline: box(24, 14),
    thick: 6,
    band: 4,
    tuck: 2.5,
    hardness: 0.5,
    tuckShape: 0.5,
    apex: 0.4,
    ...o,
  };
  return {
    model: 'curves',
    length: p.length,
    outline: p.outline,
    rocker: all(0),
    deck: all(p.thick),
    deckLines: [0.5, 0.75, 0.9].map((share) => ({ share, points: all(0) })),
    bottomLines: [0.5, 0.75, 0.9].map((share) => ({ share, points: all(0) })),
    rail: {
      band: all(p.band),
      hardness: all(p.hardness),
      tuck: all(p.tuck),
      tuckShape: all(p.tuckShape),
      apex: all(p.apex),
    },
  };
};

/** The same rail at every place. */
export const oneRail = (
  rail: Readonly<Record<keyof RailCurves, number>>,
): SectionSource['rail'] => {
  const is =
    (value: number) =>
    (_: number, out: Float64Array): void => {
      out.set([value, 0, 0]);
    };
  return {
    band: is(rail.band),
    hardness: is(rail.hardness),
    tuck: is(rail.tuck),
    tuckShape: is(rail.tuckShape),
    apex: is(rail.apex),
  };
};

/**
 * A nearly round plate 60 across. Its deck and bottom are formulas and its rail is one all round, with all the
 * room it wants, so nothing about it changes in less than several cm: on it a spline's error falls as the fourth
 * power of its spans.
 */
export function plate(): {
  readonly plan: Plan;
  readonly section: (s: number) => RailSection;
  readonly heights: SectionSource['heights'];
} {
  const plan = planOf(
    {
      points: [
        { at: 0, out: 0 },
        { at: 0.5, out: 30 },
        { at: 1, out: 0 },
      ],
      parts: ['rail'],
    },
    60,
  );
  const heights: SectionSource['heights'] = {
    deck: (x, y, out) => {
      const [t, c] = [(x - 30) / 20, Math.cos(y / 25)];
      out.set([5 + 2 * c * Math.exp(-t * t), -0.2 * t * c * Math.exp(-t * t), 0]);
      out[2] = (-2 / 25) * Math.sin(y / 25) * Math.exp(-t * t);
    },
    bottom: (x, _, out) => {
      out.set([0.0004 * (x - 30) ** 2, 0.0008 * (x - 30), 0]);
    },
  };
  const rail = oneRail({ band: 4, hardness: 0.6, tuck: 2, tuckShape: 0.5, apex: 0.4 });
  return { plan, heights, section: sectionsOf({ plan, room: () => Infinity, heights, rail }) };
}

/**
 * The rail's widest line, read at `places` even places round a ring: how far it leans at worst, as a slope, and
 * by how much its curvature differs above and below, as a share. Square to the outline in plan.
 */
export function widestLine(ring: NurbsSurface, places = 601): { lean: number; jump: number } {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  let [lean, jump] = [0, 0];
  for (let i = 0; i < places; i++) {
    const [above, below] = (['left', 'right'] as const).map((v) => {
      const d = new Float64Array(18);
      surfaceEvalInto(ring, i / (places - 1), 2, 2, d, 0, sc, { v });
      const l = Math.hypot(d[3]!, d[4]!);
      lean = Math.max(lean, Math.hypot(d[6]!, d[7]!) / Math.abs(d[8]!));
      return (d[15]! * d[4]! - d[16]! * d[3]!) / l / d[8]! ** 2;
    });
    jump = Math.max(jump, Math.abs(above! / below! - 1));
  }
  return { lean, jump };
}
