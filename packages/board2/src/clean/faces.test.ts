// SPDX-License-Identifier: GPL-3.0-or-later
import { createScratch, surfaceEvalInto, surfacePoint } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { ringsOn } from '../core/ring';
import { lopsided } from '../core/test-support/boards';
import { ringFaces } from './faces';
import type { RingFace, Stretch } from './faces';

describe('the ring’s faces on a board whose sides differ', () => {
  const { halves } = lopsided();
  const even = Array.from({ length: 23 }, (_, i) => (i + 1) / 24);
  const [left, right] = ringsOn([even, even], ...halves);
  const length = halves[1].plan.length / halves[0].plan.length;
  const stretches = (nose: number, tail: number, kind: Stretch['kind']): Stretch[] => [
    { kind: 'nose', s0: 0, s1: nose },
    { kind: 'rail', s0: nose, s1: tail },
    { kind, s0: tail, s1: 1 },
  ];
  const facesOf = (end: Stretch['kind']): RingFace[] =>
    ringFaces(left, stretches(0.1, 0.85, 'crotch'), {
      band: right,
      stretches: stretches(0.15, 0.9, end),
      length,
    });
  const rows = [1, 1.4, 2, 2.7, 3];

  it('are joined over the stringer where both sides end in the same, as fast by the cm on either', () => {
    const faces = facesOf('crotch');
    expect(faces.map((f) => f.name)).toEqual(['nose fillet', 'rail +', 'crotch fillet', 'rail -']);
    const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
    for (const [face, tip, reach] of [
      [faces[0]!, 0, [0.1, 0.15]],
      [faces[2]!, 1, [0.15, 0.1]],
    ] as const) {
      const { surface } = face;
      const out = tip === 0 ? 1 : -1;
      expect(surface.u.domain[0]).toBeCloseTo(tip - (tip === 0 ? length * reach[1] : reach[0]), 14);
      for (const v of rows) {
        for (const t of [0, 0.3, 1]) {
          const [p, q] = [
            surfacePoint(surface, tip + out * t * reach[0], v),
            surfacePoint(left, tip + out * t * reach[0], v),
          ];
          expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeLessThan(1e-12);
          const [m, n] = [
            surfacePoint(surface, tip - out * length * t * reach[1], v),
            surfacePoint(right, tip + out * t * reach[1], v),
          ];
          expect(Math.hypot(m.x - n.x, m.y + n.y, m.z - n.z)).toBeLessThan(1e-12);
        }
        const [a, b] = (['left', 'right'] as const).map((u) => {
          const d = new Float64Array(9);
          surfaceEvalInto(surface, tip, v, 1, d, 0, sc, { u });
          return d.slice(3, 6);
        });
        const size = Math.hypot(...a!);
        a!.forEach((q, i) => expect(Math.abs(q - b![i]!) / size).toBeLessThan(1e-9));
      }
    }
  });

  it('are each side’s own where they end in different kinds', () => {
    const faces = facesOf('wall');
    expect(faces.map((f) => f.name)).toEqual([
      ...['nose fillet', 'rail +', 'crotch fillet +', 'rail -', 'tail edge -'],
    ]);
    for (const v of rows) {
      const [p, q] = [faces[2]!, faces[4]!].map((f) => surfacePoint(f.surface, 1, v));
      expect(Math.hypot(p!.x - q!.x, p!.y - q!.y, p!.z - q!.z)).toBeLessThan(1e-12);
    }
  });
});
