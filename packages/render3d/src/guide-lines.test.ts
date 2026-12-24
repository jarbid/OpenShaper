// SPDX-License-Identifier: GPL-3.0-or-later
import {
  board,
  crossSection,
  crossSectionRing,
  knot,
  railApex,
  splineFromKnots,
  tessellationSteps,
  vec2,
  type BezierBoard,
  type CrossSection,
} from '@openshaper/kernel';
import { describe, expect, it } from 'vitest';
import { activeGuideKey, apexGuideLine, guideLines, stationExtent } from './guide-lines';

const FACE = 1.5; // draft density — fewer stations, faster tests

/**
 * Rounded rail profile, reused at every station: bottom-centreline -> rail -> deck-
 * centreline, per the (distance-from-centreline, height) convention `cross-section.ts`
 * documents. Both knots sit at x=0 so the ring's tt=0 and tt=1 samples are the
 * bottom and deck centreline points `stringerLoop` expects.
 */
const prof = () =>
  splineFromKnots([
    knot(vec2(0, 5), vec2(0, 5), vec2(10, 5)),
    knot(vec2(0, 8), vec2(10, 6), vec2(0, 8)),
  ]);

/**
 * A well-formed 100 cm board whose REAL cross-sections sit at `positions`. The
 * first and last entries are the nose/tail dummies the kernel expects, and are
 * the ones `guideLines` must skip.
 */
function makeBoard(positions: number[]): BezierBoard {
  const k = (ex: number, ey: number) => knot(vec2(ex, ey), vec2(ex - 5, ey), vec2(ex + 5, ey));
  const outline = splineFromKnots([k(0, 0), k(50, 20), k(100, 0)]);
  const bottom = splineFromKnots([k(0, 5), k(100, 5)]);
  const deck = splineFromKnots([k(0, 11), k(100, 11)]);
  const cs: CrossSection[] = [
    crossSection(0, prof()),
    ...positions.map((p) => crossSection(p, prof())),
    crossSection(100, prof()),
  ];
  return board(outline, bottom, deck, cs);
}

describe('guideLines', () => {
  it('draws a ring per REAL cross-section, skipping the nose/tail dummies', () => {
    expect(guideLines(makeBoard([25, 50, 75]), FACE, null).sections).toHaveLength(3);
  });

  it('closes every ring so the polyline meets itself', () => {
    const pts = guideLines(makeBoard([50]), FACE, null).sections[0]!.paths[0]!;
    expect(pts.length).toBeGreaterThan(3);
    expect(pts[pts.length - 1]).toEqual(pts[0]);
  });

  it('produces a stringer loop that stays on the centreline', () => {
    const g = guideLines(makeBoard([50]), FACE, null);
    expect(g.stringer).not.toBeNull();
    expect(g.stringer!.paths[0]!.length).toBeGreaterThan(3);
    // 1e-6 cm, not 0: the arc-length sampler (`pointByCurveLengthAt`) that walks the
    // profile spline converges numerically rather than landing bit-exact on the knot,
    // the same residual `guides.test.ts` in the kernel documents and tolerates.
    for (const [, y] of g.stringer!.paths[0]!) expect(Math.abs(y)).toBeLessThan(1e-6);
  });

  it('gains a ring when a station is added', () => {
    const before = guideLines(makeBoard([25, 75]), FACE, null).sections.length;
    const after = guideLines(makeBoard([25, 50, 75]), FACE, null).sections.length;
    expect(after).toBe(before + 1);
  });

  it('loses a ring when a station is deleted', () => {
    const before = guideLines(makeBoard([25, 50, 75]), FACE, null).sections.length;
    const after = guideLines(makeBoard([25, 75]), FACE, null).sections.length;
    expect(after).toBe(before - 1);
  });

  it('keys rings by station position, so an insert does not renumber the rest', () => {
    const before = guideLines(makeBoard([25, 75]), FACE, null).sections.map((s) => s.key);
    const after = guideLines(makeBoard([25, 50, 75]), FACE, null).sections.map((s) => s.key);
    for (const key of before) expect(after).toContain(key);
    expect(new Set(after).size).toBe(after.length);
  });

  it('marks the ring at activeX as active', () => {
    const g = guideLines(makeBoard([25, 50, 75]), FACE, 50);
    expect(g.activeKey).not.toBeNull();
    expect(g.sections.filter((s) => s.key === g.activeKey)).toHaveLength(1);
  });

  it('activeGuideKey picks the same ring from lines computed without an active station', () => {
    const board = makeBoard([25, 50, 75]);
    const plain = guideLines(board, FACE, null);
    for (const x of [25, 50, 75, 40, null]) {
      expect(activeGuideKey(plain.sections, x)).toBe(guideLines(board, FACE, x).activeKey);
    }
    // The geometry itself does not depend on the active station.
    expect(guideLines(board, FACE, 50).sections).toEqual(plain.sections);
  });

  it('has no active ring when activeX matches no station', () => {
    expect(guideLines(makeBoard([25, 75]), FACE, 50).activeKey).toBeNull();
    expect(guideLines(makeBoard([25, 75]), FACE, null).activeKey).toBeNull();
  });

  it('renders nothing for a board with no real cross-sections', () => {
    const g = guideLines(makeBoard([]), FACE, null);
    expect(g.sections).toEqual([]);
    expect(g.activeKey).toBeNull();
  });
});

describe('apexGuideLine', () => {
  const b = makeBoard([25, 50, 75]);

  it('draws one open polyline per rail, mirrored across the stringer', () => {
    const apex = apexGuideLine(b, FACE)!;
    expect(apex).not.toBeNull();
    expect(apex.paths).toHaveLength(2);
    const [right, left] = apex.paths;
    expect(right!.length).toBeGreaterThan(3);
    // Open: it runs tail to nose, not back to where it started.
    expect(right![right!.length - 1]![0]).toBeGreaterThan(right![0]![0] + 90);
    right!.forEach(([x, y, z], i) => {
      expect(y).toBeGreaterThan(0);
      expect(left![i]).toEqual([x, -y, z]);
    });
  });

  it('samples at the mesh’s own density, so it lies on the hull on screen', () => {
    const { lengthSteps, ringSteps } = tessellationSteps(b, FACE);
    const [right] = apexGuideLine(b, FACE)!.paths;
    expect(right).toHaveLength(lengthSteps);
    for (const [x, y, z] of right!.filter((_, i) => i % 7 === 3)) {
      expect(railApex(b, x, ringSteps)).toEqual({ x, y, z });
      // And it is a point of that ring's +y rail, at the ring's widest.
      const ring = crossSectionRing(b, x, ringSteps)!;
      expect(Math.max(...ring.map((p) => p.y))).toBeGreaterThanOrEqual(y - 1e-9);
    }
  });

  it('draws nothing for a board with no real cross-sections', () => {
    expect(apexGuideLine(makeBoard([]), FACE)).toBeNull();
  });
});

describe('stationExtent', () => {
  it('measures the ring box: width across Y, depth across Z, x at the station', () => {
    const ring = {
      key: 's40',
      paths: [
        [
          [40, -10, 0],
          [40, 10, 0],
          [40, 8, 4],
          [40, -8, 4],
          [40, -10, 0],
        ] as [number, number, number][],
      ],
    };
    const e = stationExtent(ring)!;
    expect(e.x).toBeCloseTo(40, 12);
    expect(e.width).toBeCloseTo(20, 12);
    expect(e.depth).toBeCloseTo(4, 12);
    expect(e.yMid).toBeCloseTo(0, 12);
    expect(e.zMid).toBeCloseTo(2, 12);
  });

  it('spans both lobes of a notched tail', () => {
    const lobe = (y0: number): [number, number, number][] => [
      [5, y0, 0],
      [5, y0 + 4, 0],
      [5, y0 + 4, 2],
    ];
    const e = stationExtent({ key: 's5', paths: [lobe(-9), lobe(5)] })!;
    expect(e.width).toBeCloseTo(18, 12); // -9 … 9, not one lobe's 4
  });

  it('is null for a ring with no points', () => {
    expect(stationExtent({ key: 's1', paths: [] })).toBeNull();
  });
});
