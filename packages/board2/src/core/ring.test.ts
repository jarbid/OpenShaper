// SPDX-License-Identifier: GPL-3.0-or-later
import { createScratch, curvePoint, makeCurve, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { CURVES_BUDGET } from '../clean/budget';
import { shapeOf } from './build';
import type { Shape } from './build';
import { jointsOf, shareAt } from './knots';
import { chooseRing, ringMiss, ringOn, ringsOn } from './ring';
import type { HalfRail, SectionAt } from './ring';
import { ACROSS } from './section';
import { plate, roundTail, shortboard, swallow, winger } from './test-support/boards';
import { widestLine } from './test-support/read';

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 2 });
/** Place and derivatives at (s, v): p, ps, pv, pss, psv, pvv, three numbers each. */
function at(ring: NurbsSurface, s: number, v: number): Float64Array {
  const d = new Float64Array(18);
  surfaceEvalInto(ring, s, v, 2, d, 0, SCRATCH);
  return d;
}
/** Where the exact section at s has its point at v. */
function exact(section: SectionAt, s: number, v: number): readonly [number, number, number] {
  const q = section(s);
  const p = curvePoint(makeCurve({ dim: 2, basis: ACROSS, points: q.controls }), v) as {
    x: number;
    y: number;
  };
  return [q.x + p.x * q.nx, q.y + p.x * q.ny, p.y];
}
const stationsOf = (ring: NurbsSurface): number[] => {
  const k = ring.u.knots;
  return Array.from({ length: ring.u.count }, (_, i) => (k[i + 1]! + k[i + 2]! + k[i + 3]!) / 3);
};
const VS = [1, 1.2, 1.7, 2, 2.4, 2.9, 3];

const chosen = (
  board: Parameters<typeof shapeOf>[0],
): Shape & { ring: NurbsSurface; miss: number } => {
  const shape = shapeOf(board);
  const { band, miss } = chooseRing(shape.plan, shape.section);
  return { ...shape, ring: band, miss };
};
const BOARDS = [
  ['a squash', chosen(shortboard)],
  ['a swallow', chosen(swallow)],
  ['a round tail', chosen(roundTail)],
  ['a winger', chosen(winger)],
] as const;

describe('the rail ring', () => {
  it.each(BOARDS)('is the exact section at every station of %s', (_, { ring, section }) => {
    // the second and the second to last station stand for the ends' own conditions
    const at0 = stationsOf(ring).filter((_, i, all) => i !== 1 && i !== all.length - 2);
    let worst = 0;
    for (const s of at0)
      for (const v of VS) {
        const [p, q] = [at(ring, s, v), exact(section, s, v)];
        worst = Math.max(worst, Math.hypot(p[0]! - q[0], p[1]! - q[1], p[2]! - q[2]));
      }
    expect(worst).toBeLessThan(1e-9);
  });

  it.each(BOARDS)('keeps to the budget between them on %s', (_, { ring, section, miss }) => {
    let worst = 0;
    for (let i = 0; i <= 700; i++)
      worst = Math.max(worst, ringMiss(ring, i / 700, section(i / 700)));
    expect(miss).toBeLessThanOrEqual(CURVES_BUDGET.ring);
    // read where the choice of the knots did not look
    expect(worst).toBeLessThan(1.5 * CURVES_BUDGET.ring);
  });

  it.each(BOARDS)(
    'is upright at the widest line, with one curvature, all round %s',
    (_, { ring }) => {
      const { lean, jump } = widestLine(ring);
      expect(lean).toBeLessThan(1e-9);
      // to rounding at a station, and to the fourth power of the span between two
      expect(jump).toBeLessThan(1e-3);
    },
  );

  it.each(BOARDS)('carries on over the stringer with continuous curvature on %s', (_, { ring }) => {
    for (const s of [0, 1])
      for (const v of VS) {
        const d = at(ring, s, v);
        // mirrored in y: x and z level, y nought and straight
        const along = Math.hypot(d[3]!, d[4]!, d[5]!);
        expect(Math.abs(d[1]!)).toBeLessThan(1e-12);
        expect(Math.hypot(d[3]!, d[5]!) / along).toBeLessThan(1e-11);
        expect(Math.abs(d[10]!) / along).toBeLessThan(1e-9);
      }
  });

  it('closes in on the exact rail sixteen times faster each time its spans are halved', () => {
    const { plan, section } = plate();
    const miss = [8, 16, 32].map((n) => {
      const ring = ringOn(
        Array.from({ length: n - 1 }, (_, i) =>
          shareAt(jointsOf(plan), ((i + 1) * plan.segments.length) / n),
        ),
        section,
      );
      let worst = 0;
      for (let i = 0; i <= 400; i++)
        worst = Math.max(worst, ringMiss(ring, i / 400, section(i / 400)));
      return worst;
    });
    expect(miss[0]! / miss[1]!).toBeGreaterThan(10);
    expect(miss[1]! / miss[2]!).toBeGreaterThan(14);
  });
});

describe('the rings of two different halves', () => {
  /** One section all round a circle whose middle lies beside the stringer, so that no half of it is the other's mirror. */
  const [radius, beside, middle] = [40, 8, 100];
  const { controls } = plate().section(0.5);
  const slant = Math.asin(beside / radius);
  const turning = [Math.PI + 2 * slant, 2 * slant - Math.PI];
  const halves = turning.map((turn, i): HalfRail => {
    const out = i === 0 ? 1 : -1;
    return {
      plan: { length: radius * Math.abs(turn) },
      section(s) {
        const [cos, sin] = [Math.cos(s * turn - slant), Math.sin(s * turn - slant)];
        const [x, y] = [middle + radius * cos, out * (beside + radius * sin)];
        return { x, y, nx: -cos, ny: -out * sin, controls, change: null };
      },
    };
  }) as [HalfRail, HalfRail];
  const ringsWith = (n: number): readonly [NurbsSurface, NurbsSurface] => {
    const knots = Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
    return ringsOn([knots, knots], ...halves);
  };

  it('close in on it sixteen times faster each time their spans are halved', () => {
    const off = [8, 16, 32].map((n) =>
      Math.max(
        ...ringsWith(n).flatMap((ring, i) =>
          Array.from({ length: 301 }, (_, k) =>
            ringMiss(ring, k / 300, halves[i]!.section(k / 300)),
          ),
        ),
      ),
    );
    expect(off[0]! / off[1]!).toBeGreaterThan(14);
    expect(off[1]! / off[2]!).toBeGreaterThan(14);
    expect(off[2]!).toBeLessThan(1e-4);
  });

  it('are one smooth ring over the stringer, with continuous curvature, however few their knots', () => {
    const rings = ringsWith(8);
    for (const s of [0, 1])
      for (const v of VS) {
        const [p, q] = rings.map((ring, i) => {
          const [d, by] = [at(ring, s, v), halves[i]!.plan.length];
          // the place, then its slope and its bend by the cm
          return [
            d.slice(0, 3),
            d.slice(3, 6).map((c) => c / by),
            d.slice(9, 12).map((c) => c / by ** 2),
          ];
        }) as [Float64Array[], Float64Array[]];
        // the right one seen from the left, on the way over
        const over = q.map((d, k) => [d[0]!, -d[1]!, d[2]!].map((c) => (k === 1 ? -c : c)));
        over.forEach((d, k) =>
          d.forEach((c, axis) => expect(Math.abs(c - p[k]![axis]!)).toBeLessThan(1e-11)),
        );
      }
  });
});
