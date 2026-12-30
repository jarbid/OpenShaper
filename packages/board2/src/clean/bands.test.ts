// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { box, halfSwallow, plank } from '../core/test-support/boards';
import { STARTERS } from '../starters';
import {
  blankOf,
  flatsAt,
  leastFoam,
  planBands,
  type BandPlace,
  type BandsAsk,
  type Flat,
} from './bands';
import { BANDS } from './budget';
import { traceClean } from './section';
import { built } from './test-support/boards';

const RADIANS = Math.PI / 180;
const ask: BandsAsk = { bands: 3, by: 'least', tuck: 30, ends: 30 };

/** Half an ellipse of `a` across and `b` up each way, round a centre at (cy, b), with flat deck and bottom in to y = 0. */
function oval(cy: number, a: number, b: number): number[] {
  const line = [0, 0];
  for (let i = 0; i <= 20000; i++) {
    const t = -Math.PI / 2 + (Math.PI * i) / 20000;
    line.push(cy + a * Math.cos(t), b + b * Math.sin(t));
  }
  line.push(0, 2 * b);
  return line;
}

const tan = (degrees: number): number => Math.tan(degrees * RADIANS);

describe('the flats on a section known in closed form', () => {
  const [cy, r] = [20, 3];
  const round = oval(cy, r, r);
  const angles = [60, 40, 15];

  it('marks a quarter round where its tangents are', () => {
    const { flats, tuck } = flatsAt(blankOf(round), angles, 30);
    flats.forEach((flat, i) => {
      expect(flat.in).toBeCloseTo(r * (1 - tan(angles[i]! / 2)), 5);
      const last = angles[i - 1]!;
      if (i === 0) expect(flat.up).toBeCloseTo(r * (1 + tan(45 - angles[0]! / 2)), 5);
      else expect(flat.along).toBeCloseTo(r * (tan(last / 2) - tan((last - angles[i]!) / 2)), 5);
    });
    expect(tuck!.up).toBeCloseTo(r * (1 - tan(45 - 30 / 2)), 5);
    expect(tuck!.in).toBeCloseTo(r * (1 - tan(30 / 2)), 5);
  });

  it('marks an ellipse from the height of its tangents', () => {
    const [a, b] = [5, 3];
    const { flats } = flatsAt(blankOf(oval(cy, a, b)), angles, 30);
    flats.forEach((flat, i) => {
      const [ny, nz] = [Math.sin(angles[i]! * RADIANS), Math.cos(angles[i]! * RADIANS)];
      const h = ny * cy + nz * b + Math.hypot(a * ny, b * nz);
      expect(flat.in).toBeCloseTo(cy + a - (h - nz * 2 * b) / ny, 5);
      if (i === 0) expect(flat.up).toBeCloseTo((h - ny * (cy + a)) / nz, 5);
    });
  });

  it('leaves a square edge square and a hollow bottom alone', () => {
    const square = [0, 0, 25, 0, 25, 3, 22, 6, 0, 6];
    expect(flatsAt(blankOf(square), [45], 30).tuck).toBeUndefined();
    const hollow = [0, 0.5, 10, 0.8, ...round.slice(2)];
    expect(flatsAt(blankOf(hollow), angles, 30)).toEqual(flatsAt(blankOf(round), angles, 30));
  });

  it('spaces the angles evenly round a circle, where that leaves the least', () => {
    const blank = blankOf(round);
    expect(leastFoam(blank, 1)).toEqual([45]);
    expect(leastFoam(blank, 2)).toEqual([60, 30]);
    expect(leastFoam(blank, 3)).toEqual([67.5, 45, 22.5]);
  });
});

/** How far the finished section, traced afresh, stands beyond the line a cut runs on. */
function over(line: readonly number[], { from, to }: Flat, tuck: boolean): number {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const sign = tuck ? -1 : 1;
  const [ny, nz] = [(sign * (to[1] - from[1])) / long, (-sign * (to[0] - from[0])) / long];
  let most = -Infinity;
  for (let i = 0; i < line.length; i += 2)
    most = Math.max(most, ny * (line[i]! - from[0]) + nz * (line[i + 1]! - from[1]));
  return most;
}

const flatsOf = (p: BandPlace): [Flat, boolean][] => [
  ...p.flats.map((f): [Flat, boolean] => [f, false]),
  ...(p.tuck ? [[p.tuck, true] as [Flat, boolean]] : []),
];

const boards = STARTERS.map(({ name, board }) => ({ name, c: built(board) }));

describe.each(boards)('the rail bands of the $name', ({ c }) => {
  const plan = planBands(c, { ...ask, bands: 4 });

  it('never cuts into the finished board', () => {
    expect(plan.places.length).toBeGreaterThan(3);
    for (const place of plan.places) {
      // twice as fine as the section the flats were laid on
      const fresh = traceClean(c, place.x, BANDS.chord / 2);
      for (const [flat, tuck] of flatsOf(place))
        expect(over(fresh, flat, tuck)).toBeLessThanOrEqual(BANDS.chord);
    }
  });

  it('marks in cutting order, each further in', () => {
    for (const { flats, side } of plan.places) {
      expect(flats.length).toBeGreaterThan(0);
      expect(flats[0]!.up).toBeGreaterThan(0);
      flats.forEach((flat, i) => {
        expect(flat.in).toBeGreaterThan(flats[i - 1]?.in ?? 0);
        expect(flat.in).toBeLessThanOrEqual(side);
        if (i > 0) expect(flat.along).toBeGreaterThan(0);
      });
    }
  });
});

describe('the rail bands of a board whose sides differ', () => {
  it('are each side’s own', () => {
    const ladder: BandsAsk = { ...ask, by: 'ladder' };
    const [left, right] = [box(24, 14), box(17, 9)];
    const both = built({ ...plank({ outline: left }), right: { outline: right } });
    const marks = (p: BandPlace): number[] => [
      p.x,
      p.side,
      ...flatsOf(p).flatMap(([flat]) => [flat.angle, flat.in]),
    ];
    [left, right].forEach((outline, side) => {
      const own = planBands(built(plank({ outline })), ladder).places.map(marks);
      const { places } = planBands(both, ladder, side === 1);
      expect(own.length).toBeGreaterThan(4);
      expect(places.map(marks)).toEqual(own.map((row) => row.map((v) => expect.closeTo(v, 2))));
    });
  });

  it('are not set out where a side does not reach', () => {
    const c = built(halfSwallow);
    const near = { ...ask, ends: 1, every: 2 };
    const [left, right] = [false, true].map((side) => planBands(c, near, side).skipped[0]!);
    expect([left!.x, right!.x]).toEqual([2, 2]);
    expect(left!.why).toContain('behind the notch');
    expect(right!.why).toBe('this side of the board does not reach there');
  });
});

describe('the shaper’s own marks', () => {
  const [{ c }] = boards as [(typeof boards)[number]];
  const marks = { rail: 0.6, deck: [2.5, 5.5, 9], tuckUp: 0.2, tuckIn: 0.35 };

  it('are kept as typed at the widest place, and measured where they cut into the board', () => {
    const { widest } = planBands(c, { ...ask, by: marks });
    expect(widest!.flats.map((f) => f.in)).toEqual(marks.deck);
    const greedy = planBands(c, {
      ...ask,
      by: { ...marks, rail: 0.1, deck: [10, 14, 20] },
    }).widest!;
    const [first] = greedy.flats;
    expect(first!.into).toBeCloseTo(over(traceClean(c, greedy.x, BANDS.chord), first!, false), 3);
  });

  it('are refused in words where they cannot be cut', () => {
    expect(() => planBands(c, { ...ask, by: { ...marks, deck: [5, 4, 9] } })).toThrow(/further in/);
    expect(() => planBands(c, { ...ask, by: { ...marks, deck: [5, 9, 40] } })).toThrow(/stringer/);
    expect(() => planBands(c, { ...ask, bands: 7 })).toThrow(/1 to 6/);
  });
});
