// SPDX-License-Identifier: GPL-3.0-or-later
import {
  createScratch,
  gaussLegendre,
  splitSurface,
  surfaceControlPoint,
  surfaceEvalInto,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface, Point3 } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CURVES_BUDGET } from '../clean/budget';
import { mirrored } from '../clean/chain';
import { integrateFaces } from '../clean/measure';
import { joinSamples } from '../clean/seam';
import { shapeOf } from './build';
import { channelsOf, outAt } from './channels';
import type { ChannelSet } from './channels';
import type { HeightAt } from './heights';
import { choosePanel } from './panel';
import { chooseRing } from './ring';
import { chooseStrips, cutsOf, joinsOf, planStrips, stripsOn } from './strips';
import type { Strip } from './strips';
import { plank, roundTail, shortboard, swallow, winger } from './test-support/boards';
import type { CurvesBoard } from './types';

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 1 });

/** Two channels on each side that turn in a little and close in front of the tail. */
const closing: ChannelSet = {
  kind: 'channels',
  each: 2,
  front: [0.1, 0.65],
  back: [0.1, 0.5],
  land: 0.25,
  profile: 'wedge',
  wall: 0.2,
  depth: [
    [0, 0.5],
    [1, 0.5],
  ],
  places: [0.15, 0.25, 0.4, 0.55],
};

/** A board's bottom, and the strips of a set that closes in front of the tail. */
function bottomOf(board: CurvesBoard) {
  const { plan, section, heights, width } = shapeOf(board);
  const ring = chooseRing(plan, section);
  const bottom = choosePanel(ring, 'bottom', heights.bottom, plan).panel;
  const uncut = { ring: ring.band, bottom, height: heights.bottom, length: plan.length };
  return {
    bottom,
    withSet(set: ChannelSet) {
      const channels = channelsOf({ contours: [set], length: board.length }, width)!;
      return {
        channels,
        plan: planStrips(uncut, channels, cutsOf(uncut, channels), null),
      };
    },
  };
}

const apart = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The most a strip is off its exact heights, square to itself: between its knots as well as on them. */
function off(surface: NurbsSurface, height: HeightAt): number {
  const n = 60;
  const d = new Float64Array(9);
  const h = new Float64Array(3);
  let worst = 0;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      surfaceEvalInto(surface, i / n, j / n, 1, d, 0, SCRATCH);
      const nx = d[4]! * d[8]! - d[5]! * d[7]!;
      const ny = d[5]! * d[6]! - d[3]! * d[8]!;
      const nz = d[3]! * d[7]! - d[4]! * d[6]!;
      height(d[0]!, d[1]!, h);
      worst = Math.max(worst, Math.abs(((d[2]! - h[0]!) * nz) / Math.hypot(nx, ny, nz)));
    }
  return worst;
}

describe('the bottom round a set of channels that closes', () => {
  const flat = bottomOf(plank());
  it.each([
    ['wedges', 'wedge', 1 / 2],
    ['arcs', 'round', 2 / 3],
    ['flat floors', 'flat', 1 - 0.2],
  ] as const)('has as much taken out of it as its numbers say: %s', (_, profile, share) => {
    const { channels, plan } = flat.withSet({ ...closing, profile });
    // how deep they are there times how wide, along the board: polynomials between its places
    const lips = channels.lines.filter((q) => q.lip);
    const { nodes, weights } = gaussLegendre(8);
    const over = (from: number, to: number, there: (t: number) => number): number =>
      nodes.reduce((sum, node, k) => {
        const t = 0.5 * (1 + node);
        const x = 180 * (from + t * (to - from));
        const wide = outAt(lips[1]!, x) - outAt(lips[0]!, x);
        return sum + 90 * (to - from) * weights[k]! * wide * there(t);
      }, 0);
    const coming = (t: number): number => t ** 3 * (10 - 15 * t + 6 * t * t);
    const [end, full, fade, start] = closing.places;
    const along =
      over(end, full, coming) + over(full, fade, () => 1) + over(start, fade, coming) * -1;
    const want = 4 * share * 0.5 * along;

    /** What lies between the bottom and the strips in it. */
    const { surface } = flat.bottom;
    const out = (strips: readonly Strip[]) => {
      const [front] = splitSurface(surface, 'u', plan.front.u);
      const [, back] = splitSurface(surface, 'u', plan.back!.u);
      const [over, ...one] = strips.map((q) => q.surface);
      return integrateFaces([
        { surface, outward: false },
        ...[front, back, over!, ...one].map((q) => ({ surface: q, outward: true })),
        ...one.map((q) => ({ surface: mirrored(q), outward: false })),
      ]);
    };
    const { volume, open } = out(chooseStrips(plan).strips);
    expect(open).toBeLessThan(1e-9);
    expect(Math.abs(volume - want)).toBeLessThan(0.03);

    // a cubic spline's error falls as the fourth power of its spans
    const [coarse, fine] = [20, 80].map((n) => {
      const even = Array.from({ length: n - 1 }, (_, k) => (k + 1) / n);
      return out(stripsOn(plan, { along: even, across: [] })).volume - want;
    });
    expect(Math.abs(fine!)).toBeLessThan(Math.abs(coarse!) / 4 ** 4);
  });

  const squash = bottomOf(shortboard);
  it.each([
    ['a squash', squash],
    ['a swallow', bottomOf(swallow)],
    ['a round tail', bottomOf(roundTail)],
    ['a winger', bottomOf(winger)],
  ])('is within the budget, and smooth all round them: %s', (_, board) => {
    const { plan } = board.withSet(closing);
    const { strips, miss } = chooseStrips(plan);
    expect(miss).toBeLessThanOrEqual(CURVES_BUDGET.panel);
    strips.forEach(({ surface }, i) =>
      expect(off(surface, plan.strips[i]!.height)).toBeLessThan(1.2 * CURVES_BUDGET.panel),
    );
    for (const join of joinsOf(plan, strips))
      for (const { s, degrees } of joinSamples(join)) {
        expect(degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
        const [a, b] = join.on.map(({ surface, at }) => surfacePoint(surface, ...at(s)));
        expect(apart(a!, b!)).toBeLessThan(1e-12);
      }
    // two neighbours have one curve where they meet
    strips.slice(1).forEach(({ surface: outer }, i) => {
      const inner = strips[i]!.surface;
      for (let k = 0; k < inner.u.count; k++)
        expect(
          apart(surfaceControlPoint(outer, k, outer.v.count - 1), surfaceControlPoint(inner, k, 0)),
        ).toBeLessThan(1e-12);
    });
  });

  it.each([
    ['are too wide for it', { front: [0.1, 1.3] }, 'wider than the bottom where they start'],
    ['go over the rail', { back: [0.1, 1.2] }, 'leave the board 67.9 cm from the tail, in front'],
    ['start at the nose', { places: [0.1, 0.2, 0.9, 0.995] }, 'start too near the end'],
    ['end at the tail', { places: [0.004, 0.1, 0.2, 0.4] }, 'end too near the tail'],
  ] as const)('is refused where they %s', (where, change, why) => {
    const board = where === 'start at the nose' ? flat : squash;
    expect(() => board.withSet({ ...closing, ...change })).toThrow(why);
  });
});
