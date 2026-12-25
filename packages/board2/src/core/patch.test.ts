// SPDX-License-Identifier: GPL-3.0-or-later
import { clampedBasis, createScratch, makeSurface, surfaceEvalInto } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import type { HeightAt } from './heights';
import { besideSide, heightsBetween, mean, planBetween } from './patch';
import type { Net, Rise } from './patch';

type Place = readonly [x: number, y: number];

const U = clampedBasis(3, [0, 0, 0, 0, 0.3, 0.7, 1, 1, 1, 1]);
const V = clampedBasis(3, [0, 0, 0, 0, 0.2, 0.5, 0.6, 1, 1, 1, 1]);
const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 1 });

/** A height that bends both ways, and its slopes. */
const height: HeightAt = (x, y, out) => {
  out[0] = 1 + 0.2 * x - 0.1 * y + 0.01 * x * x - 0.02 * x * y + 0.03 * y * y;
  out[1] = 0.2 + 0.02 * x - 0.02 * y;
  out[2] = -0.1 - 0.02 * x + 0.06 * y;
};

/** The patch between four corners no two of which are alike, its sides being w = 0 and 1 in this order. */
function patch([a0, b0, a1, b1]: readonly Place[], v = V): Net {
  const h = new Float64Array(3);
  const at = (p: Place, q: Place, t: number): Place => [
    p[0] + t * (q[0] - p[0]),
    p[1] + t * (q[1] - p[1]),
  ];
  // the heights along a straight edge are a parabola: its controls are its polar values
  const edge = (p: Place, q: Place, b: typeof U): Float64Array =>
    Float64Array.from(
      Array.from({ length: b.count }, (_, i) => {
        const [r, s, t] = [b.knots[i + 1]!, b.knots[i + 2]!, b.knots[i + 3]!];
        height(...p, h);
        const start = h[0]!;
        height(...at(p, q, 0.5), h);
        const middle = h[0]!;
        height(...q, h);
        const [c1, c2] = [4 * middle - 3 * start - h[0]!, 2 * (start + h[0]! - 2 * middle)];
        const z = start + (c1 * (r + s + t)) / 3 + (c2 * (r * s + r * t + s * t)) / 3;
        return [...at(p, q, mean(b, i)), z];
      }).flat(),
    );
  const rows = Array.from({ length: U.count }, (_, i) => {
    const g = mean(U, i);
    return { left: [1 - g, g], bow: [0, 0] } as const;
  });
  const net = planBetween(
    U,
    v,
    [edge(a0!, a1!, U), edge(b0!, b1!, U)],
    [edge(a0!, b0!, v), edge(a1!, b1!, v)],
    rows,
  );
  const rise =
    (p: Place, q: Place): Rise =>
    (t, dx, dy) => {
      height(...at(p, q, t), h);
      return h[1]! * dx + h[2]! * dy;
    };
  besideSide(net, 0, rise(a0!, a1!));
  besideSide(net, 1, rise(b0!, b1!));
  heightsBetween(net, height, [rise(a0!, b0!), rise(a1!, b1!)]);
  return net;
}

describe('a surface between four edges', () => {
  const corners: readonly Place[] = [
    [0, 1],
    [2, 12],
    [30, -3],
    [24, 7],
  ];

  it('is the exact height to rounding where that is no more than a cubic each way', () => {
    const surface = makeSurface(patch(corners));
    const d = new Float64Array(9);
    const h = new Float64Array(3);
    for (let i = 0; i <= 20; i++)
      for (let j = 0; j <= 20; j++) {
        surfaceEvalInto(surface, i / 20, j / 20, 1, d, 0, SCRATCH);
        height(d[0]!, d[1]!, h);
        expect(Math.abs(d[2]! - h[0]!)).toBeLessThan(1e-12);
        // and so are its slopes, at the edges as well
        for (const k of [3, 6])
          expect(Math.abs(d[k + 2]! - h[1]! * d[k]! - h[2]! * d[k + 1]!)).toBeLessThan(1e-11);
      }
  });

  it('is the same one from its other side', () => {
    const [a0, b0, a1, b1] = corners;
    const back = clampedBasis(3, Array.from(V.knots, (k) => 1 - k).reverse());
    const [one, other] = [patch(corners), patch([b0!, a0!, b1!, a1!], back)];
    const n = V.count;
    for (let i = 0; i < U.count; i++)
      for (let j = 0; j < n; j++)
        for (const a of [0, 1, 2])
          expect(
            Math.abs(one.points[3 * (i * n + j) + a]! - other.points[3 * (i * n + n - 1 - j) + a]!),
          ).toBeLessThan(1e-12);
  });
});
