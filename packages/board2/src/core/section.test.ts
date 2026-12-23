// SPDX-License-Identifier: GPL-3.0-or-later
import { createScratch, curveEvalInto, makeCurve } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { RAIL_LIMITS } from '../defaults';
import type { HeightAt } from './heights';
import { planOf } from './outline';
import { Refused } from './refuse';
import { ACROSS, sectionsOf } from './section';
import type { RailSection, SectionSource } from './section';
import { box, oneRail } from './test-support/boards';

const flat =
  (z: number, slope = 0): HeightAt =>
  (_, y, out) => {
    out.set([z + slope * y, 0, slope]);
  };

interface Rail {
  readonly band: number;
  readonly tuck: number;
  readonly hardness: number;
  readonly tuckShape: number;
  readonly apex: number;
  /** The deck and the bottom: height at the stringer, and slope outward. */
  readonly deck: readonly [number, number];
  readonly bottom: readonly [number, number];
}
const PLAIN: Rail = {
  band: 4,
  tuck: 2.5,
  hardness: 0.5,
  tuckShape: 0.5,
  apex: 0.4,
  deck: [6, 0],
  bottom: [0, 0],
};
/** Rails of every kind: soft, boxy, tucked, on a domed deck over a rolled bottom, tight and hard. */
const RAILS: Partial<Rail>[] = [
  {},
  { hardness: 0.8, tuckShape: 0.3 },
  { band: 6, tuck: 0.4, apex: 0.15, hardness: 0.6 },
  { deck: [12, -0.3], bottom: [-3, 0.15] },
  { band: 1, tuck: 1, hardness: 0.9, tuckShape: 0.9 },
  { band: 0.5, tuck: 7, hardness: 0.1, tuckShape: 0.95, apex: 0.05 },
];

const HALF = 20;
/** The section on the long side of a plank 40 wide, with all the room it wants. */
function section(o: Partial<Rail> = {}, hard = { deck: 0, bottom: 0 }): RailSection {
  const r = { ...PLAIN, ...o };
  const src: SectionSource = {
    plan: planOf(box(HALF, 3), 100),
    room: () => Infinity,
    heights: { deck: flat(...r.deck), bottom: flat(...r.bottom) },
    rail: oneRail(r),
    hard: { deck: () => hard.deck, bottom: () => hard.bottom },
  };
  return sectionsOf(src)(0.5);
}
/** The same with its hard edges on it. */
const edged = (o: Partial<Rail>, hard: { deck: number; bottom: number }): RailSection => {
  const q = section(o, hard);
  return { ...q, controls: q.controls.map((c, i) => c + q.change![i]!) };
};

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 2 });
type Side = 'above' | 'below';
/** The section at v: place, first and second derivative, two numbers each. */
function at(q: RailSection, v: number, side: Side = 'below'): Float64Array {
  const d = new Float64Array(6);
  const c = makeCurve({ dim: 2, basis: ACROSS, points: q.controls });
  curveEvalInto(c, v, 2, d, 0, SCRATCH, side === 'above' ? 'left' : undefined);
  return d;
}
const curvature = (d: Float64Array): number =>
  (d[2]! * d[5]! - d[3]! * d[4]!) / Math.hypot(d[2]!, d[3]!) ** 3;

/** The conic today's boards are drawn by, at t from its panel's edge (0) to the widest line (1). */
function conic(o: Rail, half: 'deck' | 'bottom', t: number): [number, number] {
  const line = ([z, slope]: readonly [number, number], width: number) => ({
    width,
    edge: z + slope * (HALF - width),
    corner: z + slope * HALF,
  });
  const [d, b] = [line(o.deck, o.band), line(o.bottom, o.tuck)];
  const widest = b.corner + o.apex * (d.corner - b.corner);
  const [p, rho] = half === 'deck' ? [d, o.hardness] : [b, o.tuckShape];
  const w = rho / (1 - rho);
  const [i, j, k] = [(1 - t) ** 2, 2 * w * t * (1 - t), t * t];
  return [(i * p.width) / (i + j + k), (i * p.edge + j * p.corner + k * widest) / (i + j + k)];
}
/** How far a section is from the two conics, square to itself, cm. */
function off(o: Partial<Rail>): number {
  const r = { ...PLAIN, ...o };
  const q = section(o);
  const N = 1500;
  const lines = (['deck', 'bottom'] as const).map((half) =>
    Array.from({ length: N + 1 }, (_, i) => conic(r, half, i / N)),
  );
  let worst = 0;
  for (let i = 0; i <= 80; i++) {
    const v = 1 + i / 40;
    const d = at(q, v);
    let near = Infinity;
    for (const [x, z] of lines[v <= 2 ? 0 : 1]!)
      near = Math.min(near, Math.hypot(x - d[0]!, z - d[1]!));
    worst = Math.max(worst, near);
  }
  return worst;
}

/** The way from each control to the next. */
const legsOf = ({ controls }: RailSection): [number, number][] =>
  Array.from({ length: ACROSS.count - 1 }, (_, j) => [
    controls[2 * j + 2]! - controls[2 * j]!,
    controls[2 * j + 3]! - controls[2 * j + 1]!,
  ]);
/** The least its controls turn, 1 for a right angle; straight over the widest line is left out. Below 0 it goes hollow. */
function leastTurn(q: RailSection): number {
  const legs = legsOf(q);
  let least = Infinity;
  for (let j = 0; j + 1 < legs.length; j++) {
    if (j === 4) continue;
    const [a, b] = [legs[j]!, legs[j + 1]!];
    least = Math.min(least, (a[0] * b[1] - a[1] * b[0]) / (Math.hypot(...a) * Math.hypot(...b)));
  }
  return least;
}
const over = ([a, b]: readonly [number, number], n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
/** The usual rail's two widths, and the two most uneven pairs of them. */
const WIDTHS = [
  [4, 2.5],
  [RAIL_LIMITS.band[0], RAIL_LIMITS.tuck[1]],
  [RAIL_LIMITS.band[1], RAIL_LIMITS.tuck[0]],
] as const;

describe('the rail’s section', () => {
  it('stands square on the outline, and starts on the deck and ends on the bottom', () => {
    const q = section();
    expect(Math.hypot(q.y - HALF, q.nx, q.ny + 1)).toBeLessThan(1e-12);
    const ends = [at(q, 1), at(q, 2), at(q, 3)].map((d) => [d[0]!, d[1]!]);
    const want = [
      [4, 6],
      [0, 0.4 * 6],
      [2.5, 0],
    ];
    ends.flat().forEach((v, i) => expect(v).toBeCloseTo(want.flat()[i]!, 12));
  });

  it('is a parabola where a quarter is as wide as it is high and its shape number is a half', () => {
    // both quarters 3 by 3: the same curvature by themselves, so neither gives way
    const o = { band: 3, tuck: 3, apex: 0.5 };
    const q = section(o);
    for (let i = 0; i <= 30; i++) {
      const [x, z] = conic({ ...PLAIN, ...o }, 'deck', i / 30);
      const d = at(q, 1 + i / 30);
      expect(Math.hypot(d[0]! - x, d[1]! - z)).toBeLessThan(1e-12);
    }
  });

  it('leaves the deck and the bottom along their slopes, and is upright at the widest line', () => {
    for (const o of RAILS) {
      const r = { ...PLAIN, ...o };
      const q = section(o);
      const off = (v: number, x: number, z: number): number => {
        const d = at(q, v);
        return Math.abs(d[2]! * z - d[3]! * x) / (Math.hypot(d[2]!, d[3]!) * Math.hypot(x, z));
      };
      expect(off(1, -1, r.deck[1])).toBeLessThan(1e-12);
      expect(off(2, 0, 1)).toBeLessThan(1e-12);
      expect(off(3, -1, r.bottom[1])).toBeLessThan(1e-12);
    }
  });

  it('has one curvature at the widest line: the mean of the two conics’', () => {
    for (const o of RAILS) {
      const r = { ...PLAIN, ...o };
      const q = section(o);
      const [above, below] = [curvature(at(q, 2, 'above')), curvature(at(q, 2))];
      expect(Math.abs(above / below - 1)).toBeLessThan(1e-11);
      const top = r.deck[0] + r.deck[1] * HALF;
      const foot = r.bottom[0] + r.bottom[1] * HALF;
      const own = (rho: number, width: number, high: number): number =>
        (0.5 * ((1 - rho) / rho) ** 2 * width) / high ** 2;
      const mean =
        0.5 *
        (own(r.hardness, r.band, (1 - r.apex) * (top - foot)) +
          own(r.tuckShape, r.tuck, r.apex * (top - foot)));
      expect(Math.abs(Math.abs(below) / mean - 1)).toBeLessThan(1e-11);
    }
  });

  it('never goes hollow, whatever a rail’s numbers are', () => {
    // its controls turn one way only, which is enough for a cubic spline to do so
    for (const hardness of over(RAIL_LIMITS.hardness, 9))
      for (const tuckShape of over(RAIL_LIMITS.tuckShape, 9))
        for (const apex of over(RAIL_LIMITS.apex, 6))
          for (const [band, tuck] of WIDTHS)
            expect(leastTurn(section({ hardness, tuckShape, apex, band, tuck }))).toBeGreaterThan(
              0,
            );
  });

  it('keeps within half a millimetre of the conics today’s rails are drawn by', () => {
    // the middle of the board, 4 cm deep at the rail, with each rail the app offers
    const offered: Record<string, readonly [number, number, number, number, number]> = {
      '60/40': [2.2, 1.2, 0.5, 0.45, 0.4],
      '50/50': [2, 1.4, 0.5, 0.45, 0.5],
      'full 50/50': [2.6, 3.6, 0.5, 0.45, 0.5],
      down: [2.4, 0.8, 0.55, 0.5, 0.22],
      boxy: [1.2, 1, 0.7, 0.7, 0.5],
    };
    for (const [band, tuck, hardness, tuckShape, apex] of Object.values(offered))
      expect(
        off({ band, tuck, hardness, tuckShape, apex, deck: [6, -0.1], bottom: [0, 0] }),
      ).toBeLessThan(0.05);
  });

  it('has its widest line between the two slopes carried on to the outline', () => {
    // a deck falling 0.2 per cm outward and a bottom rising 0.1
    const q = section({ deck: [10, -0.2], bottom: [-2, 0.1] });
    const [top, foot] = [10 - 0.2 * HALF, -2 + 0.1 * HALF];
    expect(at(q, 2)[1]).toBeCloseTo(foot + 0.4 * (top - foot), 12);
    expect(at(q, 1)[1]).toBeCloseTo(10 - 0.2 * (HALF - 4), 12);
  });

  it('never goes hollow with a hard edge either, however hard, on the deck or the bottom', () => {
    for (const hardness of over(RAIL_LIMITS.hardness, 4))
      for (const tuckShape of over(RAIL_LIMITS.tuckShape, 4))
        for (const apex of over(RAIL_LIMITS.apex, 4))
          for (const [band, tuck] of WIDTHS)
            for (const h of [0.02, 0.3, 0.6, 1])
              for (const hard of [
                { deck: h, bottom: 0 },
                { deck: 0, bottom: h },
                { deck: h, bottom: h },
              ])
                expect(
                  leastTurn(edged({ hardness, tuckShape, apex, band, tuck }, hard)),
                ).toBeGreaterThan(0);
  });

  it('starts a hard edge at its share of the angle to two thirds of the way up', () => {
    const angleOf = ([inward, up]: readonly [number, number]): number => Math.atan2(up, -inward);
    for (const o of RAILS)
      for (const h of [0, 0.25, 0.5, 1]) {
        const r = { ...PLAIN, ...o };
        const legs = legsOf(edged(o, { deck: h, bottom: h || 1 }));
        const [top, foot] = [r.deck, r.bottom].map(([z, slope]) => z + slope * HALF);
        const widest = foot! + r.apex * (top! - foot!);
        // the panel's slope, and that of the line to the point up the outline, each going outward
        for (const [leg, width, [, slope], corner, hard] of [
          [legs[0]!, r.band, r.deck, top!, h],
          [legs[9]!.map((d) => -d) as [number, number], r.tuck, r.bottom, foot!, h || 1],
        ] as const) {
          const smooth = Math.atan(slope);
          const full = Math.atan(slope + ((2 / 3) * (widest - corner)) / width);
          expect(angleOf(leg)).toBeCloseTo(smooth + hard * (full - smooth), 12);
        }
      }
  });

  it('keeps its ends, its widest line and the curvature there with a hard edge', () => {
    for (const o of RAILS) {
      const [q, e] = [section(o), edged(o, { deck: 0.7, bottom: 1 })];
      for (const v of [1, 2, 3])
        for (const k of [0, 1]) expect(at(e, v)[k]).toBeCloseTo(at(q, v)[k]!, 12);
      expect(Math.abs(at(e, 2)[2]! / at(e, 2)[3]!)).toBeLessThan(1e-12);
      const smooth = curvature(at(q, 2));
      for (const side of ['above', 'below'] as const)
        expect(curvature(at(e, 2, side)) / smooth).toBeCloseTo(1, 10);
    }
  });

  it('is refused where the deck and the bottom meet', () => {
    expect(() => section({ deck: [6, -0.3], bottom: [1, 0] })).toThrow(Refused);
    expect(() => section({ deck: [6, -0.2], bottom: [1, 0] })).not.toThrow();
  });
});
