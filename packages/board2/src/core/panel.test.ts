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
import { footOf, seamSamples } from '../clean/seam';
import { shapeOf } from './build';
import type { HeightAt } from './heights';
import { jointsOf, shareAt } from './knots';
import { choosePanel, panelOn } from './panel';
import { chooseRing, ringOn, ringsOn } from './ring';
import {
  lopsided,
  plank,
  plate,
  roundTail,
  shortboard,
  swallow,
  winger,
} from './test-support/boards';
import type { CurvesBoard } from './types';

const PANELS = ['deck', 'bottom'] as const;
const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 1 });

/** How far a panel is from the exact heights, square to itself, over an even grid of what is not its mirror, cm: where `at` says. */
function off(p: PanelOnRing, height: HeightAt, at: (x: number) => boolean = () => true): number {
  const n = 160;
  const d = new Float64Array(9);
  const h = new Float64Array(3);
  const [a, b] = p.surface.u.domain;
  let worst = 0;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= (p.right ? 48 : 24); j++) {
      surfaceEvalInto(p.surface, a + ((b - a) * i) / n, j / 48, 1, d, 0, SCRATCH);
      if (!at(d[0]!)) continue;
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

  it.each(BOARDS)('run evenly along the stringer on %s', (_, { panels }) => {
    for (const { panel } of panels) {
      const { surface, sN, sT } = panel;
      const x = (f: number): number => surfacePoint(surface, sN + f * (sT - sN), 0.5).x;
      for (let i = 0; i <= 100; i++)
        expect(Math.abs(x(i / 100) - x(0) - (i / 100) * (x(1) - x(0)))).toBeLessThan(1e-10);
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

  it('have more knots along the board, and none across it, for a hollow that comes and goes along it', () => {
    const { plan, section, heights } = shapeOf(plank());
    const ring = chooseRing(plan, section);
    const plain = choosePanel(ring, 'bottom', heights.bottom, plan).knots;
    for (const middle of [55, 70, 80]) {
      const hollow: HeightAt = (x, y, out) => {
        heights.bottom(x, y, out);
        const [a, b] = [(x - middle) / 8, y / 14];
        if (Math.abs(a) >= 1 || Math.abs(b) >= 1) return;
        const [p, q] = [1 - a * a, 1 - b * b];
        out[0]! += 0.05 * p ** 4 * q ** 4;
        out[1]! -= (0.4 * a * p ** 3 * q ** 4) / 8;
        out[2]! -= (0.4 * b * p ** 4 * q ** 3) / 14;
      };
      const { knots, miss } = choosePanel(ring, 'bottom', hollow, plan);
      expect(miss).toBeLessThanOrEqual(CURVES_BUDGET.panel);
      expect(knots.along.length).toBeGreaterThan(plain.along.length);
      expect(knots.across).toEqual(plain.across);
    }
  });

  it('close in on the exact heights sixteen times faster each time their spans are halved', () => {
    const { plan, section, heights } = plate();
    // near its middle the outline has a point, where its curvature turns a corner: there it is eight times
    const away = (x: number): boolean => Math.abs(x - 30) > 5;
    const panels = [2, 4, 8].map((m) => {
      const n = 16 * m;
      const along = Array.from({ length: n - 1 }, (_, i) =>
        shareAt(jointsOf(plan), ((i + 1) * plan.segments.length) / n),
      );
      const across = Array.from({ length: 4 * m - 1 }, (_, i) => (i + 1) / (8 * m));
      return panelOn(ringOn(along, section), 'deck', heights.deck, plan.length, {
        along: [],
        across,
      });
    });
    const miss = panels.map((p) => off(p, heights.deck, away));
    expect(miss[2]!).toBeLessThan(1e-6);
    expect(miss[0]! / miss[1]!).toBeGreaterThan(14);
    expect(miss[1]! / miss[2]!).toBeGreaterThan(14);
    const all = panels.map((p) => off(p, heights.deck));
    expect(all[1]! / all[2]!).toBeGreaterThan(8);
  });
});

describe('the deck and the bottom between two different halves', () => {
  /** Both of the plate, the rings having `m` spans to every 18 degrees. */
  const between = (m: number, { halves, heights } = lopsided()) => {
    const even = (n: number): number[] => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
    const rings = ringsOn([even(11 * m), even(9 * m)], ...halves);
    const [length, other] = halves.map((h) => h.plan.length) as [number, number];
    const added = { along: [], across: [] };
    const right = { band: rings[1], length: other };
    const panels = PANELS.map((which) =>
      panelOn(rings[0], which, heights[which], length, added, right),
    );
    return { rings, panels, heights };
  };
  const joins = ({ rings, panels }: ReturnType<typeof between>): number[] =>
    panels.flatMap((p) =>
      rings.flatMap((ring, k) => seamSamples(ring, p, k === 1).map((q) => q.degrees)),
    );

  it('have both rings’ own edges', () => {
    const { rings, panels } = between(2);
    for (const p of panels)
      for (const [k, ring] of rings.entries())
        for (let i = 0; i <= 400; i++) {
          const on = surfacePoint(p.surface, ...footOf(p, i / 400, k === 1));
          const edge = edgePoint(ring, p.vFoot, i / 400, k === 1 ? -1 : 1);
          expect(apart(on, edge)).toBeLessThan(1e-11);
        }
  });

  it('are a plane to rounding, tilted along the board and across it', () => {
    const tilted = between(
      2,
      lopsided({
        deck: (x, y, out) => out.set([6 + 0.02 * x + 0.05 * y, 0.02, 0.05]),
        bottom: (x, y, out) => out.set([1 + 0.015 * x - 0.03 * y, 0.015, -0.03]),
      }),
    );
    tilted.panels.forEach((p, k) => expect(off(p, tilted.heights[PANELS[k]!])).toBeLessThan(1e-10));
    expect(Math.max(...joins(tilted))).toBeLessThan(1e-5);
  });

  it('close in on a plate turned about a middle beside the stringer sixteen times faster each time', () => {
    const finer = [2, 4, 8].map((m) => between(m));
    const miss = finer.map(({ panels, heights }) => off(panels[0]!, heights.deck));
    expect(miss[0]! / miss[1]!).toBeGreaterThan(14);
    expect(miss[1]! / miss[2]!).toBeGreaterThan(14);
    expect(miss[2]!).toBeLessThan(1e-5);
    expect(Math.max(...joins(finer[2]!))).toBeLessThan(1e-3);
  });

  it.each(BOARDS)('are the mirrored ones to rounding where the two are alike, on %s', (_, c) => {
    c.panels.forEach(({ panel, knots }, k) => {
      const half = { band: c.ring, length: c.plan.length };
      const added = {
        along: knots.along.map((q) => shareAt(jointsOf(c.plan), q)),
        across: [...knots.across, ...knots.across.map((w) => 1 - w)],
      };
      const which = PANELS[k]!;
      const two = panelOn(half.band, which, c.heights[which], half.length, added, half).surface;
      expect(two.v.count).toBe(panel.surface.v.count);
      two.cw.forEach((q, i) => expect(Math.abs(q - panel.surface.cw[i]!)).toBeLessThan(1e-10));
    });
  });
});
