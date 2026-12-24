// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { STARTERS } from '../starters';
import { planOf } from './outline';
import { readOutline } from './outline-reader';
import type { OutlineCurve } from './types';

const L = 100;
/** A disc of radius 50 through seven points, and a plank 40 wide. */
const DISC: OutlineCurve = {
  points: Array.from({ length: 7 }, (_, i) => {
    const a = (Math.PI * i) / 6;
    return { at: (1 - Math.cos(a)) / 2, out: i === 0 || i === 6 ? 0 : 50 * Math.sin(a) };
  }),
  parts: ['rail'],
};
const PLANK: OutlineCurve = {
  points: [
    { at: 0, out: 0 },
    { at: 0, out: 20, corner: 6 },
    { at: 1, out: 20, corner: 6 },
    { at: 1, out: 0 },
  ],
  parts: ['tail', 'rail', 'nose'],
};

describe('an outline read for its editor', () => {
  it('is a disc where its points are on one: its width, its bend and which way is out', () => {
    const disc = readOutline(DISC, L);
    // seven points round half a disc: the spline is within a fortieth of a millimetre of it
    expect(disc.widest[0]).toBeCloseTo(0.5, 9);
    expect(disc.widest[1]).toBeCloseTo(50, 9);
    for (const at of [0.1, 0.35, 0.8])
      expect(disc.outAt(at)).toBeCloseTo(Math.sqrt(at * (1 - at)) * L, 1);
    for (const p of disc.bends(5)[0]!) {
      expect(p.k).toBeCloseTo(1 / 50, 3);
      expect(p.nx * (p.x - 50) + p.ny * p.y).toBeGreaterThan(49.9);
    }
  });

  it('finds the place under a pointer and the points it is between, and one between two points', () => {
    const plank = readOutline(PLANK, L);
    const { spot, off } = plank.nearest(30, 23);
    expect(spot).toEqual({ after: 1, at: 0.3, out: 20 });
    expect(off).toBeCloseTo(3, 12);
    expect(plank.nearest(-1, 5).spot).toEqual({ after: 0, at: 0, out: 5 });
    expect(plank.between(1, 0.25)).toEqual({ after: 1, at: 0.25, out: 20 });
    expect(plank.between(2, 0.5)).toEqual({ after: 2, at: 1, out: 10 });
    expect(plank.outAt(1.5)).toBe(0);
  });

  it.each(STARTERS)('of the $name is drawn as it is built, and passes through its points', (s) => {
    const { outline, length } = s.board;
    const read = readOutline(outline, length);
    const plan = planOf(outline, length);
    const line = read.line(1);
    expect(line[0]!.y).toBe(0);
    expect(line.at(-1)!.y).toBeCloseTo(0, 9);
    // the length of the drawn line is the outline's own, a hair shorter for being made of chords
    const drawn = line
      .slice(1)
      .reduce((sum, p, i) => sum + Math.hypot(p.x - line[i]!.x, p.y - line[i]!.y), 0);
    expect(plan.length - drawn).toBeGreaterThanOrEqual(-1e-6);
    expect(plan.length - drawn).toBeLessThan(0.05);
    outline.points.forEach((p) => {
      expect(read.nearest(p.at * length, p.out).off).toBeLessThan(1e-9);
    });
    outline.points.slice(0, -1).forEach((p, i) => {
      const [here, next] = [read.between(i, 0), read.between(i, 1)];
      expect(here.at).toBeCloseTo(p.at, 9);
      expect(here.out).toBeCloseTo(p.out, 9);
      expect(next.out).toBeCloseTo(outline.points[i + 1]!.out, 9);
      expect(read.between(i, 0.5).after).toBe(i);
    });
  });

  it('is drawn with sharp corners where a radius has no room', () => {
    const tight = {
      ...PLANK,
      points: PLANK.points.map((p) => (p.corner ? { ...p, corner: 30 } : p)),
    };
    expect(() => planOf(tight, L)).toThrow(/no room/);
    expect(readOutline(tight, L).line(1)).toContainEqual({ x: 100, y: 20 });
  });
});
