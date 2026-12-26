// SPDX-License-Identifier: GPL-3.0-or-later
/** Stored boards typed by hand, for the new engine's tests. */
import { CURVES } from '../../clean/budget';
import { planOf, planPoint } from '../outline';
import type { Plan } from '../outline';
import type { HalfRail } from '../ring';
import { sectionsOf } from '../section';
import type { RailSection, SectionSource } from '../section';
import { seenFromRight } from '../sides';
import type { CurvePoints, CurvesBoard, HardEdge, OutlineCurve } from '../types';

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
        [0, 0.04],
        [0.5, 0.06],
        [1, 0.03],
      ],
    },
    {
      share: 0.75,
      points: [
        [0, 0.09],
        [0.5, 0.16],
        [1, 0.07],
      ],
    },
    {
      share: 0.9,
      points: [
        [0, 0.14],
        [0.5, 0.27],
        [1, 0.12],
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
  edges: [],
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

// the arc in the middle has less to turn where only one side is cut, and so wants a larger radius
const deepest = { at: 4 / 188, out: 0, corner: 0.5 };

/** Half that swallow, and on the right half a round tail that ends where the cut is deepest, square to the stringer. */
export const halfSwallow = {
  ...swallow,
  outline: { ...swallow.outline, points: [deepest, ...swallow.outline.points.slice(1)] },
  right: {
    outline: {
      points: [
        deepest,
        { at: 0.045, out: 8 },
        { at: 0.11, out: 14.8 },
        ...shortboard.outline.points.slice(3),
      ],
      parts: ['rail'],
    },
  },
} as const satisfies CurvesBoard;

/** The squash with its tail edge at a slant, straight over the stringer: 3.8 cm further back on the left than on the right. */
export const slanted: CurvesBoard = (() => {
  const [left, right] = [0, 0.02].map((at): OutlineCurve => {
    const [middle, corner, ...rest] = shortboard.outline.points;
    return {
      ...shortboard.outline,
      points: [{ ...middle!, at: 0.01 }, { ...corner!, at }, ...rest],
    };
  });
  return { ...shortboard, outline: left!, right: { outline: right! } };
})();

/** A flat plank whose tail edge runs straight over the stringer, so many cm from the tail at its left corner, on the stringer, and at its right corner. */
export function plankAtSlant(left: number, middle: number, right: number): CurvesBoard {
  const [own, other] = [left, right].map((out): OutlineCurve => {
    const { points, ...rest } = box(24, 5);
    const [, corner, ...more] = points;
    return {
      ...rest,
      points: [{ at: middle / 180, out: 0 }, { ...corner!, at: out / 180 }, ...more],
    };
  });
  return { ...plank({ outline: own! }), ...(left !== right && { right: { outline: other! } }) };
}

/** The squash with that wing on its right side alone. */
export const oneWing = {
  ...shortboard,
  right: { outline: winger.outline },
} as const satisfies CurvesBoard;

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
  readonly edges: readonly HardEdge[];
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
    edges: [],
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
    edges: p.edges,
  };
};

/** The places of an outline whose rail has all the room it wants. */
export const roomy =
  (plan: Plan): SectionSource['place'] =>
  (s) => {
    const p = planPoint();
    plan.at(s * plan.length, p);
    return { ...p, room: Infinity };
  };

/** One rail all round. */
const evenRail: SectionSource['rail'] = () => ({
  band: 4,
  hardness: 0.6,
  tuck: 2,
  tuckShape: 0.5,
  apex: 0.4,
  share: CURVES.room.share,
  hard: { deck: 0, bottom: 0 },
});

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
  const section = sectionsOf({ place: roomy(plan), heights, rail: evenRail });
  return { plan, heights, section };
}

/**
 * A round plate whose middle lies beside the stringer: its deck and its bottom, turned about that middle. The left half
 * is 11/20 of the way round it, and the right one 9/20.
 */
const [radius, middle, slant] = [40, 100, Math.PI / 20];
const beside = radius * Math.sin(slant);
const turned: SectionSource['heights'] = {
  deck(x, y, out) {
    const [a, b] = [x - middle, y - beside];
    const cap = 2 * Math.exp(-(a * a + b * b) / 900);
    out.set([5 + cap, (-a * cap) / 450, (-b * cap) / 450]);
  },
  bottom(x, y, out) {
    const [a, b] = [x - middle, y - beside];
    out.set([0.0004 * (a * a + b * b), 0.0008 * a, 0.0008 * b]);
  },
};

/**
 * Both halves of that plate, neither the other's mirror, with one rail all round. With these `heights` in place of its own
 * deck and bottom it is only round in plan.
 */
export function lopsided(heights: SectionSource['heights'] = turned): {
  readonly halves: readonly [HalfRail, HalfRail];
  readonly heights: SectionSource['heights'];
} {
  const halves = [Math.PI + 2 * slant, 2 * slant - Math.PI].map((turn, i): HalfRail => {
    const out = i === 0 ? 1 : -1;
    return {
      plan: { length: radius * Math.abs(turn) },
      section: sectionsOf({
        place(s) {
          const [cos, sin] = [Math.cos(s * turn - slant), Math.sin(s * turn - slant)];
          const [x, y] = [middle + radius * cos, out * (beside + radius * sin)];
          return { x, y, tx: -out * sin, ty: cos, k: 1 / radius, room: Infinity };
        },
        heights:
          i === 0
            ? heights
            : { deck: seenFromRight(heights.deck), bottom: seenFromRight(heights.bottom) },
        rail: evenRail,
      }),
    };
  });
  return { halves: [halves[0]!, halves[1]!], heights };
}
