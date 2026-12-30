// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board as one closed solid, over the starting boards and every kind of tail, hard edge and contour: its faces are
 * the board's own, they share their edges to rounding, and it holds what the board holds.
 */
import { brepEdgeContinuity, checkBrep, curveLength, curvePoint } from '@openshaper/geom';
import type { Brep } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { shortboard, swallow } from '../core/test-support/boards';
import { CLEAN_BUDGET } from './budget';
import { measureClean } from './measure';
import { solidOf } from './solid';
import { BOARDS, built, fading, halfSquash, withEdge } from './test-support/boards';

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
      // the shortest edges are pieces of the smallest corner fillets, a third of a millimetre and more. A channel's lip
      // may come to lie close beside the end of one
      const lengths = solid.edges.map((e) => curveLength(e.curve).value);
      expect(Math.min(...lengths)).toBeGreaterThan(surface.parts.channels ? 0.001 : 0.03);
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
    const grooved = BOARDS.find(([name]) => name.startsWith('two wedges'))![1];
    const labels = solidOf(built(grooved)).faces.map((f) => f.label!);
    expect(new Set(labels).size).toBe(labels.length);
    const own = labels.filter((q) => q.endsWith(' left') && /[Cc]hannel|strip|Flat/.test(q));
    expect(own).toEqual([
      'Channel 1 floor left',
      'Channel 1 outer wall left',
      'Flat 1 left',
      'Channel 2 floor left',
      'Channel 2 outer wall left',
      'Outer strip left',
      'Rail over channel 2 outer wall left',
      'Rail over channel 2 floor left',
      'Rail over channel 1 outer wall left',
      'Rail over channel 1 floor left',
    ]);
    expect(solidOf(built(halfSquash)).faces.map((f) => f.label)).toEqual([
      'Deck',
      'Bottom',
      'Nose fillet',
      'Rail left',
      'Corner fillet left',
      'Tail edge left',
      'Rail right',
    ]);
  });
});
