// SPDX-License-Identifier: GPL-3.0-or-later
import { checkBrep, curvePoint } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { POCKET_OUT } from './budget';
import type { Pocket } from './pocket';
import { pocketSolid } from './pocket-solid';

/** Turned in and leaning out, as a side fin's box is. */
const [turn, lean] = [0.05, 0.12];
const slot: Pocket = {
  name: 'Front left fin box',
  at: [28, 12, 1.5],
  along: [Math.cos(turn), -Math.sin(turn), 0],
  inward: [Math.sin(turn) * Math.sin(lean), Math.cos(turn) * Math.sin(lean), Math.cos(lean)],
  shape: 'slot',
  ...{ length: 11, width: 1.3, depth: 2 },
};
const plug: Pocket = { ...slot, shape: 'plug', length: 2.2, width: 2.2 };

it.each([
  ['a slot', slot, 11 * 1.3, 8],
  ['a round plug', plug, Math.PI * 1.1 ** 2, 2],
] as const)('%s: closed, turned outward, of its size, and where it was put', (_, p, area, n) => {
  const solid = pocketSolid(p);
  const report = checkBrep(solid);
  expect(report.issues).toEqual([]);
  expect(report.euler.G).toBe(0);
  expect(report.signedVolume).toBeCloseTo(area * (2 + POCKET_OUT), 10);
  expect(report.maxEdgeGap).toBeLessThan(1e-13);
  expect(solid.vertices).toHaveLength(n);
  // every edge along or across it, or down into it: its reach in the pocket's own three directions
  const over = [
    p.inward[1] * p.along[2] - p.inward[2] * p.along[1],
    p.inward[2] * p.along[0] - p.inward[0] * p.along[2],
    p.inward[0] * p.along[1] - p.inward[1] * p.along[0],
  ];
  const points = solid.edges.flatMap(({ curve }) =>
    Array.from({ length: 9 }, (_, i) => curvePoint(curve, i / 8)),
  );
  for (const [axis, from, to] of [
    [p.along, -p.length / 2, p.length / 2],
    [over, -p.width / 2, p.width / 2],
    [p.inward, -POCKET_OUT, p.depth],
  ] as const) {
    const reach = points.map(
      ({ x, y, z }) =>
        (x - p.at[0]) * axis[0]! + (y - p.at[1]) * axis[1]! + (z - p.at[2]) * axis[2]!,
    );
    expect(Math.min(...reach)).toBeCloseTo(from, 12);
    expect(Math.max(...reach)).toBeCloseTo(to, 12);
  }
});
