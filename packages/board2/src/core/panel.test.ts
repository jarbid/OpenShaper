// SPDX-License-Identifier: GPL-3.0-or-later
import {
  createScratch,
  surfaceControlPoint,
  surfaceEvalInto,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CURVES_BUDGET } from '../clean/budget';
import type { PanelOnRing } from '../clean/finish';
import { seamSamples } from '../clean/seam';
import { shapeOf } from './build';
import type { HeightAt } from './heights';
import { shareAt } from './knots';
import { choosePanel, panelOn } from './panel';
import { chooseRing, ringOn } from './ring';
import { plank, plate, roundTail, shortboard, swallow, winger } from './test-support/boards';
import type { CurvesBoard } from './types';

const PANELS = ['deck', 'bottom'] as const;
const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 1 });

/** How far a panel is from the exact heights, square to itself, over an even grid of its plus half, cm. */
function off(p: PanelOnRing, height: HeightAt, n = 160): number {
  const d = new Float64Array(9);
  const h = new Float64Array(3);
  const [a, b] = p.surface.u.domain;
  let worst = 0;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= 24; j++) {
      surfaceEvalInto(p.surface, a + ((b - a) * i) / n, j / 48, 1, d, 0, SCRATCH);
      const nx = d[4]! * d[8]! - d[5]! * d[7]!;
      const ny = d[5]! * d[6]! - d[3]! * d[8]!;
      const nz = d[3]! * d[7]! - d[4]! * d[6]!;
      height(d[0]!, d[1]!, h);
      worst = Math.max(worst, Math.abs(((d[2]! - h[0]!) * nz) / Math.hypot(nx, ny, nz)));
    }
  return worst;
}

function chosen(board: CurvesBoard) {
  const shape = shapeOf(board);
  const ring = chooseRing(shape.plan, shape.section);
  return {
    ...shape,
    ring: ring.band,
    panels: PANELS.map((which) => choosePanel(ring, which, shape.heights[which], shape.plan)),
  };
}
const BOARDS = [
  ['a squash', chosen(shortboard)],
  ['a swallow', chosen(swallow)],
  ['a round tail', chosen(roundTail)],
  ['a winger', chosen(winger)],
] as const;

/** The most two points are apart. */
const apart = (
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const edgePoint = (ring: NurbsSurface, v: number, s: number, side: 1 | -1 = 1) => {
  const { x, y, z } = surfacePoint(ring, s, v);
  return { x, y: side * y, z };
};

describe('the deck and the bottom', () => {
  it.each(BOARDS)('have the ring’s own edge on %s', (_, { ring, panels }) => {
    let worst = 0;
    for (const { panel } of panels) {
      const { surface, vFoot, sN, sT } = panel;
      for (let i = 0; i <= 400; i++) {
        const s = i / 400;
        const on =
          s <= sN
            ? surfacePoint(surface, sN, 0.5 * (1 - s / sN))
            : s >= sT
              ? surfacePoint(surface, sT, (0.5 * (s - sT)) / (1 - sT))
              : surfacePoint(surface, s, 0);
        worst = Math.max(worst, apart(on, edgePoint(ring, vFoot, s)));
      }
    }
    expect(worst).toBeLessThan(1e-11);
  });

  it.each(BOARDS)('are their own mirror image to the last bit on %s', (_, { panels }) => {
    for (const { panel } of panels) {
      const { u, v } = panel.surface;
      for (let i = 0; i < u.count; i++)
        for (let j = 0; j <= (v.count - 1) / 2; j++) {
          const [a, b] = [j, v.count - 1 - j].map((k) => surfaceControlPoint(panel.surface, i, k));
          expect([b!.x, b!.y + a!.y, b!.z]).toEqual([a!.x, 0, a!.z]);
        }
    }
  });

  it.each(BOARDS)('keep to the exact heights and the ring’s slope on %s', (_, c) => {
    c.panels.forEach(({ panel, miss }, k) => {
      expect(miss).toBeLessThanOrEqual(CURVES_BUDGET.panel);
      // read where the choice of the knots did not look
      const worst = off(panel, c.heights[PANELS[k]!]);
      expect(worst).toBeLessThan(1.5 * CURVES_BUDGET.panel);
      expect(Math.max(...seamSamples(c.ring, panel).map((q) => q.degrees))).toBeLessThanOrEqual(
        CLEAN_BUDGET.g1Degrees,
      );
    });
  });

  it('are a tilted plane to rounding where the stored curves are one', () => {
    const tilted = plank();
    const c = chosen({
      ...tilted,
      deck: [
        [0, 6],
        [1, 9],
      ],
      rocker: [
        [0, 1],
        [1, 3],
      ],
    });
    c.panels.forEach(({ panel }, k) => {
      expect(off(panel, c.heights[PANELS[k]!])).toBeLessThan(1e-10);
      expect(Math.max(...seamSamples(c.ring, panel).map((q) => q.degrees))).toBeLessThan(1e-5);
    });
  });

  it('close in on the exact heights sixteen times faster each time their spans are halved', () => {
    const { plan, section, heights } = plate();
    // spans short beside the 6 cm over which the plan eases into its ends
    const miss = [8, 16].map((m) => {
      const n = 16 * m;
      const along = Array.from({ length: n - 1 }, (_, i) =>
        shareAt(plan, ((i + 1) * plan.segments.length) / n),
      );
      const across = Array.from({ length: 4 * m - 1 }, (_, i) => (i + 1) / (8 * m));
      const p = panelOn(ringOn(along, section), 'deck', heights.deck, plan.length, {
        along: [],
        across,
      });
      return off(p, heights.deck);
    });
    expect(miss[1]!).toBeLessThan(1e-5);
    expect(miss[0]! / miss[1]!).toBeGreaterThan(14);
  });
});
