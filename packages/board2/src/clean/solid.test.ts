// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board as one closed solid, over the starting boards and every kind of tail and hard edge: its faces are the
 * board's own, they share their edges to rounding, and it holds what the board holds.
 */
import { brepEdgeContinuity, checkBrep, curveLength, curvePoint } from '@openshaper/geom';
import type { Brep } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { buildCurves } from '../core/build';
import type { CurvesSurface } from '../core/build';
import { roundTail, shortboard, swallow, winger } from '../core/test-support/boards';
import type { CurvesBoard, HardEdge } from '../core/types';
import { STARTERS } from '../starters';
import { CLEAN_BUDGET } from './budget';
import { measureClean } from './measure';
import { solidOf } from './solid';

const built = (board: CurvesBoard): CurvesSurface => {
  const r = buildCurves(board);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

const withEdge = (board: CurvesBoard, edge: HardEdge): CurvesBoard => ({ ...board, edges: [edge] });
/** Hard from the tail to 16 % of the board, gone at 24 %. */
const fading: HardEdge = { seam: 'bottom', hard: 1, places: [0, 0, 0.16, 0.24] };

const pin: CurvesBoard = {
  ...shortboard,
  outline: {
    points: [{ at: 0, out: 0, corner: 0.6 }, ...shortboard.outline.points.slice(2)],
    parts: ['rail'],
  },
};

const BOARDS: readonly (readonly [string, CurvesBoard])[] = [
  ...STARTERS.map(({ name, board }) => [name, board] as const),
  ['a squash with no hard edge', shortboard],
  ['a round tail', roundTail],
  ['a pin', pin],
  ['a swallow with a hard edge round its notch', withEdge(swallow, fading)],
  ['wings with a hard edge that fades past them', withEdge(winger, fading)],
  ['hard all round', withEdge(shortboard, { ...fading, places: [0, 0, 1, 1] })],
  [
    'an edge on the deck',
    withEdge(shortboard, { seam: 'deck', hard: 0.6, places: [0, 0.03, 0.1, 0.3] }),
  ],
];

/** The angle between the two faces along the whole edge of a panel, degrees, by the distance from the tail. */
const anglesOf = (solid: Brep, panel: string): { x: number; degrees: number }[] =>
  solid.faces
    .find((f) => f.label === panel)!
    .outer.coedges.flatMap(({ edge }) => {
      const { t, normalAngle } = brepEdgeContinuity(solid, edge);
      return Array.from(t, (at, k) => ({
        x: curvePoint(solid.edges[edge]!.curve, at).x,
        degrees: (normalAngle[k]! * 180) / Math.PI,
      }));
    });
const degrees = (angles: readonly { degrees: number }[]): number[] => angles.map((a) => a.degrees);

describe('the board as one solid', () => {
  for (const [name, board] of BOARDS)
    it(`${name}: closed, turned outward, and as big as the board`, () => {
      const surface = built(board);
      const solid = solidOf(surface);
      const report = checkBrep(solid);
      expect(report.issues).toEqual([]);
      expect(report.euler.G).toBe(0);
      // cm3
      expect(report.signedVolume).toBeCloseTo(measureClean(surface).volume, 6);
      // the panels' edges are the ring's own, so the faces leave no gap but rounding (cm)
      expect(report.maxEdgeGap).toBeLessThan(1e-11);
      expect(report.maxVertexGap).toBeLessThan(1e-11);
      expect(solid.faces.every((f, i) => f.surface === surface.faces[i]!.surface)).toBe(true);
      // the shortest edges are pieces of the smallest corner fillets, a third of a millimetre and more
      const lengths = solid.edges.map((e) => curveLength(e.curve).value);
      expect(Math.min(...lengths)).toBeGreaterThan(0.03);
    });

  it('has a sharp edge where the rail is hard, and none once it has faded out', () => {
    const solid = solidOf(built(withEdge(shortboard, fading)));
    const along = anglesOf(solid, 'Bottom');
    const [full, gone] = [0.16, 0.24].map((at) => at * shortboard.length);
    expect(Math.min(...degrees(along.filter((a) => a.x < full!)))).toBeGreaterThan(20);
    expect(Math.max(...degrees(along.filter((a) => a.x > gone!)))).toBeLessThan(
      CLEAN_BUDGET.g1Degrees,
    );
    expect(Math.max(...degrees(anglesOf(solid, 'Deck')))).toBeLessThan(CLEAN_BUDGET.g1Degrees);
  });

  it("names its faces in a shaper's words", () => {
    expect(solidOf(built(swallow)).faces.map((f) => f.label)).toEqual([
      'Deck',
      'Bottom',
      'Nose fillet',
      'Rail left',
      'Rail right',
      'Corner fillet left',
      'Corner fillet right',
      'Notch wall left',
      'Notch wall right',
      'Crotch fillet',
    ]);
    expect(solidOf(built(shortboard)).faces.at(-1)!.label).toBe('Tail edge');
  });
});
