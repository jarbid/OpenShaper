// SPDX-License-Identifier: GPL-3.0-or-later
import { closestPointOnSurface, splitSurface, surfacePoint } from '@openshaper/geom';
import type { ClampedBasis, NurbsSurface, Point3 } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CURVES_BUDGET } from '../clean/budget';
import { joinSamples } from '../clean/seam';
import type { Join } from '../clean/seam';
import { buildCurves } from './build';
import { channelsOf } from './channels';
import type { ChannelSet } from './channels';
import { breaksOf } from './curve';
import { chooseMouths, planMouths } from './mouth';
import { cutsOf } from './strips';
import { plank, roundTail, shortboard, swallow, winger } from './test-support/boards';
import type { CurvesBoard } from './types';

const deep = (cm: number): ChannelSet['depth'] => [
  [0, cm],
  [1, cm],
];

/** Three wedges on each side, 5 mm deep, that run off the tail and turn in on the way there. */
const running: ChannelSet = {
  kind: 'channels',
  each: 3,
  front: [0.05, 0.75],
  back: [0.05, 0.6],
  land: 0.25,
  profile: 'wedge',
  wall: 0.25,
  depth: deep(0.5),
  places: [0, 0, 0.2, 0.35],
};

/** A squash that is narrower 19 cm from its tail than at the tail itself. */
const waisted: CurvesBoard = {
  ...shortboard,
  outline: {
    ...shortboard.outline,
    points: [
      { at: 0, out: 0 },
      { at: 0, out: 13, corner: 2.5 },
      { at: 0.1, out: 10.5 },
      ...shortboard.outline.points.slice(3),
    ],
  },
};

/** A board with a hard edge round its tail, and the rail over a set in it. */
function railOf(board: CurvesBoard, set: ChannelSet, hard = 1) {
  const edge = { seam: 'bottom', hard, places: [0, 0, 0.3, 0.4] } as const;
  const r = buildCurves({ ...board, edges: hard > 0 ? [edge] : [] });
  if (!r.ok) throw new Error(r.message);
  const { parts, shape } = r.value;
  const { band, smooth } = parts.ring;
  const channels = channelsOf({ contours: [set], length: board.length }, shape.width)!;
  const height = shape.heights.bottom;
  const uncut = { ring: smooth ?? band, bottom: parts.bottom, height, length: shape.plan.length };
  const rail = { band, section: shape.section };
  const plan = planMouths(rail, height, channels, cutsOf(uncut, channels).front.u);
  return { band, plan, ...chooseMouths(rail, plan) };
}

const apart = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Places on a surface between its knots as well as on them, as shares of its two ranges. */
const PLACES = Array.from({ length: 24 }, (_, i) => (i + 0.5) / 24);

/** The most the planes of two surfaces lean apart along a line, and the most they are apart there. */
function along(join: Join): { degrees: number; cm: number } {
  const at = joinSamples(join);
  return {
    degrees: Math.max(...at.map((q) => q.degrees)),
    cm: Math.max(
      ...at.map(({ s }) => {
        const [a, b] = join.on.map((q) => surfacePoint(q.surface, ...q.at(s)));
        return apart(a!, b!);
      }),
    ),
  };
}

describe('the rail over the channels', () => {
  it.each([
    ['a squash', shortboard],
    ['a swallow', swallow],
    ['a round tail', roundTail],
    ['a winger', winger],
    ['a plank', plank()],
  ])('is the ring down to the floor, on %s', (_, board) => {
    const { band, plan, pieces, miss } = railOf(board, running);
    expect(miss).toBeLessThanOrEqual(CURVES_BUDGET.ring);
    pieces.forEach((over, c) =>
      over.forEach((piece, i) => {
        const [from, to] = piece.u.domain;
        for (const u of PLACES)
          for (const v of [...PLACES, 1]) {
            const p = surfacePoint(piece, from + u * (to - from), 1 + 2 * v);
            // the ring is as near to its exact sections as the piece is
            if (v < 1)
              expect(closestPointOnSurface(band, p).distance).toBeLessThan(2 * CURVES_BUDGET.ring);
            else {
              const h = new Float64Array(3);
              plan.channels[c]![i]!.floor(p.x, p.y, h);
              expect(Math.abs(p.z - h[0]!)).toBeLessThan(1.5 * CURVES_BUDGET.ring);
            }
          }
      }),
    );
  });

  it.each([
    ['a squash', shortboard],
    ['a swallow', swallow],
    ['a round tail', roundTail],
    ['a winger', winger],
  ])('goes on smoothly on every side but at its mouth, on %s', (_, board) => {
    const { band, pieces } = railOf(board, running);
    const halves = (S: NurbsSurface) => splitSurface(S, 'v', 2);
    for (const over of pieces)
      over.forEach((piece, i) => {
        const knots = breaksOf(piece.u as ClampedBasis);
        const [above, below] = halves(piece);
        const edge = (surface: NurbsSurface) => ({ surface, at: (s: number) => [s, 1] as const });
        const widest = (surface: NurbsSurface) => ({ surface, at: (s: number) => [s, 2] as const });
        const deck = along({ on: [edge(piece), edge(band)], knots });
        expect(deck.degrees).toBeLessThan(CLEAN_BUDGET.g1Degrees);
        expect(deck.cm).toBeLessThan(1e-12);
        expect(along({ on: [widest(above), widest(below)], knots }).degrees).toBeLessThan(
          CLEAN_BUDGET.g1Degrees,
        );
        // at both ends: the next piece's own column and plane, or the ring's
        for (const [u, next] of [
          [piece.u.domain[0], over[i - 1] ?? band],
          [piece.u.domain[1], over[i + 1] ?? band],
        ] as const)
          halves(piece).forEach((half, q) => {
            const side = (surface: NurbsSurface) => ({
              surface,
              at: (v: number) => [u, v] as const,
            });
            const all = breaksOf(half.v as ClampedBasis);
            const r = along({ on: [side(half), side(halves(next)[q]!)], knots: all });
            expect(r.degrees).toBeLessThan(1e-9);
            expect(r.cm).toBeLessThan(1e-12);
          });
      });
  });

  it.each<[string, CurvesBoard, number, Partial<ChannelSet>, string]>([
    ['whose edge is soft', shortboard, 0, {}, 'The rail is soft where a channel leaves the board'],
    ['no steeper than a wall', roundTail, 1, { profile: 'flat' }, 'is as steep as the rail'],
    [
      'that is all taken away',
      shortboard,
      1,
      { depth: deep(1.5), back: [0.05, 0.3] },
      'all of the rail',
    ],
    ['that a line goes through twice', waisted, 1, { back: [0.05, 0.7] }, 'and comes back in'],
  ])('is refused on a rail %s', (_, board, hard, change, why) => {
    expect(() => railOf(board, { ...running, ...change }, hard)).toThrow(why);
  });
});
