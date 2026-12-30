// SPDX-License-Identifier: GPL-3.0-or-later
import { checkBrep, curvePoint } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { boxesOf, figurePieces, type Figure, type Layer } from '../core/fin-boxes';
import type { FinSet } from '../core/types';
import { POCKET_OUT } from './budget';
import type { Pocket } from './pocket';
import { pocketSolid } from './pocket-solid';

/** Turned in and leaning out, as a side fin's box is. */
const [turn, lean] = [0.05, 0.12];
const placed = {
  name: 'Front left fin box',
  at: [28, 12, 1.5],
  along: [Math.cos(turn), -Math.sin(turn), 0],
  inward: [Math.sin(turn) * Math.sin(lean), Math.cos(turn) * Math.sin(lean), Math.cos(lean)],
} as const;

/** The radius of the hollow at a waisted figure's waist, from the three arcs going into each other. */
function hollowOf(length: number, width: number, waist: number, s: number) {
  const [h, r, g] = [length / 2, width / 2, waist / 2];
  const [dx, dy] = [h - r, g - (r - s)];
  return { h, r, g, dx, R: (dx * dx + dy * dy - s * s) / (2 * (s - dy)) };
}

/** The area of a figure, on its own: the corners cut off a rectangle, or the area under a waisted one's arcs. */
function areaOf(f: Figure): number {
  if ('corner' in f) return f.length * f.width - (4 - Math.PI) * f.corner ** 2;
  const s = f.shoulder;
  const { h, r, g, dx, R } = hollowOf(f.length, f.width, f.waist, s);
  // where the hollow goes into the shoulder, on the line between their centres
  const x = (dx * R) / (R + s);
  const t = x - (h - r);
  const hollow = (g + R) * x - (x * Math.sqrt(R * R - x * x) + R * R * Math.asin(x / R)) / 2;
  const shoulder = -(r - s) * t - (t * Math.sqrt(s * s - t * t) + s * s * Math.asin(t / s)) / 2;
  return 4 * (hollow + shoulder + (Math.PI * r * r) / 4);
}

const holes = (system: FinSet['system'], over: Partial<FinSet> = {}, blade = 'side') =>
  boxesOf({ system, fins: [], ...over }, { blade, base: 11 } as FinSet['fins'][number], false).map(
    (b) => b.layers,
  );
const EVERY: readonly (readonly [string, readonly Layer[]])[] = [
  ['FCS II', holes('fcs-ii')[0]!],
  ['FCS Fusion', holes('fcs-fusion')[0]!],
  ['FCS X-2', holes('fcs-x2')[0]!],
  ['Futures', holes('futures')[0]!],
  ['US long box', holes('futures', {}, 'single')[0]!],
  ...(['us-8.5', 'fcs-10', 'futures-10.75', 'futures-8'] as const).map(
    (longBox) => [longBox, holes('fcs-ii', { longBox }, 'single')[0]!] as const,
  ),
];

it('has the hollows of the note at its waists', () => {
  expect(hollowOf(11, 3.75, 2.65, 4.575).R).toBeCloseTo(7.646, 3);
  expect(hollowOf(10.6, 4.8, 2.85, 2.4).R).toBeCloseTo(2.4, 3);
});

it.each(EVERY)('%s: once round without a corner', (_, layers) => {
  for (const { figure } of layers) {
    const pieces = figurePieces(figure);
    /** Where a piece starts and ends, and which way it goes there. */
    const ends = pieces.map((p) =>
      (['from', 'to'] as const).map((end) => {
        if (!('r' in p)) {
          const [dx, dy] = [p.to[0] - p.from[0], p.to[1] - p.from[1]];
          return [...p[end], dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)];
        }
        const [a, way] = [p[end], Math.sign(p.to - p.from)];
        return [
          p.centre[0] + p.r * Math.cos(a),
          p.centre[1] + p.r * Math.sin(a),
          -way * Math.sin(a),
          way * Math.cos(a),
        ];
      }),
    );
    ends.forEach(([, end], i) => {
      const [next] = ends[(i + 1) % ends.length]!;
      end!.forEach((v, k) => expect(next![k]).toBeCloseTo(v, 12));
    });
  }
});

it.each(EVERY)('%s: closed, turned outward, of its size, and where it was put', (_, layers) => {
  const p: Pocket = { ...placed, layers };
  const solid = pocketSolid(p);
  const report = checkBrep(solid);
  expect(report.issues).toEqual([]);
  expect(report.euler.G).toBe(0);
  expect(report.maxEdgeGap).toBeLessThan(1e-13);
  const volume = layers.reduce(
    (sum, { figure, depth }, k) =>
      sum + areaOf(figure) * (depth - (k ? layers[k - 1]!.depth : -POCKET_OUT)),
    0,
  );
  expect(report.signedVolume / volume).toBeCloseTo(1, 10);

  // its reach in the pocket's own three directions, which the first layer's figure and the last's depth give
  const over = [
    p.inward[1] * p.along[2] - p.inward[2] * p.along[1],
    p.inward[2] * p.along[0] - p.inward[0] * p.along[2],
    p.inward[0] * p.along[1] - p.inward[1] * p.along[0],
  ];
  const points = solid.edges.flatMap(({ curve }) =>
    Array.from({ length: 33 }, (_, i) => curvePoint(curve, i / 32)),
  );
  const { length, width } = layers[0]!.figure;
  for (const [axis, from, to] of [
    [p.along, -length / 2, length / 2],
    [over, -width / 2, width / 2],
    [p.inward, -POCKET_OUT, layers.at(-1)!.depth],
  ] as const) {
    const reach = points.map(
      ({ x, y, z }) =>
        (x - p.at[0]) * axis[0]! + (y - p.at[1]) * axis[1]! + (z - p.at[2]) * axis[2]!,
    );
    expect(Math.min(...reach)).toBeCloseTo(from, 12);
    expect(Math.max(...reach)).toBeCloseTo(to, 12);
  }
});
