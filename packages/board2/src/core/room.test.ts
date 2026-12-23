// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { planOf } from './outline';
import { limitOf, narrowed, roomAt, samplesOf } from './room';
import type { OutlineSamples } from './room';
import { roundTail, shortboard, swallow, winger } from './test-support/boards';

/** The upper half of a closed curve given by its place, slope and curvature over t from 0 (the nose) to pi. */
function sampled(
  n: number,
  at: (t: number) => readonly [x: number, y: number, dx: number, dy: number, k: number],
): OutlineSamples {
  const rows = Array.from({ length: n + 1 }, (_, i) => at((Math.PI * i) / n));
  const v = rows.map((r) => Math.hypot(r[2], r[3]));
  const h = Math.PI / n;
  const l = [0];
  for (let i = 1; i <= n; i++) l.push(l[i - 1]! + 0.5 * h * (v[i - 1]! + v[i]!));
  const col = (f: (r: (typeof rows)[number], i: number) => number): Float64Array =>
    Float64Array.from(rows, f);
  return {
    l: Float64Array.from(l),
    x: col((r) => r[0]),
    y: col((r) => r[1]),
    nx: col((r, i) => -r[3] / v[i]!),
    ny: col((r, i) => r[2] / v[i]!),
    k: col((r) => r[4]),
  };
}

const ellipse = (a: number, b: number, n: number): OutlineSamples =>
  sampled(n, (t) => {
    const [c, s] = [Math.cos(t), Math.sin(t)];
    return [100 + a * c, b * s, -a * s, b * c, (a * b) / Math.hypot(a * s, b * c) ** 3];
  });

/** The room by its definition, sample against sample. */
function byDefinition(o: OutlineSamples): number[] {
  // a sample itself, and its double where two segments meet
  const own = 1e-12;
  return Array.from(o.x, (px, i) => {
    let r = o.k[i]! > 0 ? Math.min(1000, 1 / o.k[i]!) : 1000;
    for (let j = 0; j < o.x.length; j++)
      for (const m of [1, -1]) {
        const [dx, dy] = [o.x[j]! - px, m * o.y[j]! - o.y[i]!];
        const inward = dx * o.nx[i]! + dy * o.ny[i]!;
        const d2 = dx * dx + dy * dy;
        if (inward > 0 && d2 > own) r = Math.min(r, d2 / (2 * inward));
      }
    return r;
  });
}

const SWALLOW = planOf(
  {
    points: [
      { at: 0.05, out: 0, corner: 1.2 },
      { at: 0, out: 9, corner: 0.9 },
      { at: 0.15, out: 18 },
      { at: 0.5, out: 24 },
      { at: 0.85, out: 15 },
      { at: 1, out: 0, corner: 2.5 },
    ],
    parts: ['tail', 'rail'],
  },
  180,
);

describe('the room for a rail', () => {
  it('is the radius all round a circle', () => {
    // rounding of places near x = 130, against how far the circle bends away over one spacing
    const bend = (Math.PI * 30) ** 2 / 500 ** 2 / 60;
    for (const r of roomAt(ellipse(30, 30, 500)))
      expect(Math.abs(r - 30)).toBeLessThanOrEqual((30 * 4 * 130 * Number.EPSILON) / bend);
  });

  it("is an ellipse's largest circle at every place", () => {
    // the circle that touches at (a cos t, b sin t) is centred on the long axis and touches the mirrored half at
    // the mirrored sample, so the sampling costs nothing: b sqrt(1 - e^2 cos^2 t)
    const [a, b, n] = [95, 26, 1000];
    roomAt(ellipse(a, b, n)).forEach((r, i) => {
      const c = Math.cos((Math.PI * i) / n);
      expect(Math.abs(r - b * Math.sqrt(1 - (1 - (b / a) ** 2) * c * c))).toBeLessThan(1e-9);
    });
  });

  it('is what sample against sample says, to rounding, on an outline with corners and a notch', () => {
    const o = samplesOf(SWALLOW, 0.4);
    const room = roomAt(o);
    byDefinition(o).forEach((r, i) =>
      expect(Math.abs(room[i]! - r)).toBeLessThanOrEqual(1e-11 * r),
    );
    // at the tip it is the corner's own radius, and nowhere is it more than half the width
    expect(Math.min(...room)).toBeCloseTo(0.9, 9);
    expect(Math.max(...room)).toBeLessThan(25);
  });

  it('is half the width of a plank, less toward its corners, and closes in on it as the samples do', () => {
    // sizes that no spacing divides: samples straight across from each other would give it exactly
    const [half, corner] = [19.73, 6.11];
    const plan = planOf(
      {
        points: [
          { at: 0, out: 0 },
          { at: 0, out: half, corner },
          { at: 1, out: half, corner },
          { at: 1, out: 0 },
        ],
        parts: ['tail', 'rail', 'nose'],
      },
      100,
    );
    // from the end of the corner's arc on, the circle also touches the plank's end
    const miss = (spacing: number): number => {
      const o = samplesOf(plan, spacing);
      const room = roomAt(o);
      let worst = 0;
      o.x.forEach((x, i) => {
        if (o.y[i]! < half - 1e-9) return;
        worst = Math.max(worst, Math.abs(room[i]! - Math.min(half, x, 100 - x)));
      });
      return worst;
    };
    expect(miss(0.05)).toBeLessThan(1e-3);
    expect(miss(0.4) / miss(0.05)).toBeGreaterThan(16);
  });
});

describe('the room a rail is held to', () => {
  it('is a constant room where that is what there is, to the ends', () => {
    const o = samplesOf(SWALLOW);
    const limit = limitOf(o, new Float64Array(o.l.length).fill(7));
    for (let q = 0; q <= 40; q++) expect(limit((SWALLOW.length * q) / 40)).toBeCloseTo(7, 12);
  });

  it('grows by no more than its grade, and is level across the stringer', () => {
    const o = samplesOf(SWALLOW);
    const limit = limitOf(o, roomAt(o));
    const h = 0.01;
    for (let l = h; l < SWALLOW.length - h; l += 0.37)
      expect(Math.abs(limit(l + h) - limit(l - h)) / (2 * h)).toBeLessThanOrEqual(0.3 + 1e-6);
    for (const l of [0, SWALLOW.length]) {
      const inside = l === 0 ? h : l - h;
      expect(Math.abs(limit(l) - limit(inside))).toBeLessThan(2e-4);
    }
  });

  it.each([
    ['a squash', shortboard],
    ['a swallow', swallow],
    ['a round tail', roundTail],
    ['a winger', winger],
  ])('gives the rails of %s the widths of a far finer sampling to 0.002 cm', (_, board) => {
    const plan = planOf(board.outline, board.length);
    const [limit, fine] = [undefined, 0.01].map((spacing) => {
      const o = samplesOf(plan, spacing);
      return limitOf(o, roomAt(o));
    });
    for (let l = 0; l <= plan.length; l += 0.13)
      for (const width of [2, 4, 8])
        expect(Math.abs(narrowed(width, limit!(l)) - narrowed(width, fine!(l)))).toBeLessThan(
          0.002,
        );
  });

  it('settles as the samples close in', () => {
    const at = (spacing: number): number[] => {
      const o = samplesOf(SWALLOW, spacing);
      const limit = limitOf(o, roomAt(o));
      return Array.from({ length: 200 }, (_, q) => limit((SWALLOW.length * (q + 0.5)) / 200));
    };
    const fine = at(0.0125);
    const off = (spacing: number): number =>
      Math.max(...at(spacing).map((v, i) => Math.abs(v - fine[i]!)));
    expect(off(0.05)).toBeLessThan(5e-4);
    expect(off(0.05)).toBeLessThan(0.5 * off(0.1));
  });

  it('takes nothing worth seeing from a rail with room, and nearly all of it from one without', () => {
    expect(narrowed(3, 24)).toBeCloseTo(3, 3);
    expect(narrowed(6, 1)).toBeLessThan(0.72);
    expect(narrowed(6, 1)).toBeGreaterThan(0.7199);
  });
});
