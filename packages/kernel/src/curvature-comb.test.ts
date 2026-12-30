// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Curvature-comb analysis, pinned analytically: a near-circular arc (κ = 1/R), an
 * antisymmetric S-curve (one inflection at its centre), and the degenerate dummy segment
 * every bundled deck carries at its nose and tail. Curvature steps at knots are checked
 * against the closed-form end curvature of a cubic Bézier,
 * κ(0) = (2/3)·(P1 − P0) × (P2 − P1) / |P1 − P0|³ (and its mirror at t = 1).
 */
import { describe, expect, it } from 'vitest';
import {
  curvatureCombReference,
  curvatureCombRuns,
  curvatureCombSide,
  curvatureInflections,
  curvatureJump,
  curvatureSteps,
  knotCurvature,
  NEAR_STRAIGHT_CURVATURE,
  type CombSample,
} from './curvature-comb';
import { knot } from './knot';
import { splineFromKnots } from './bezier-spline';
import { vec2, type Vec2 } from './vec2';

/** Quarter circle, radius R about the origin, counter-clockwise from (R,0) to (0,R). */
const H = 0.5522847498;
const quarter = (R: number, reverse = false) => {
  const knots = [
    knot(vec2(R, 0), vec2(R, -R * H), vec2(R, R * H)),
    knot(vec2(0, R), vec2(R * H, R), vec2(-R * H, R)),
  ];
  return splineFromKnots(
    reverse
      ? [
          knot(knots[1]!.end, knots[1]!.tangentToNext, knots[1]!.tangentToPrev),
          knot(knots[0]!.end, knots[0]!.tangentToNext, knots[0]!.tangentToPrev),
        ]
      : knots,
  );
};
/** Shortboard-like rocker (cf. the bundled shortboard): tail at x=0, nose kick to 14. */
const rockerPair = () => ({
  deck: splineFromKnots([
    knot(vec2(0, 7), vec2(0, 7), vec2(30, 6.2)),
    knot(vec2(94, 6), vec2(60, 6), vec2(140, 6)),
    knot(vec2(188, 14), vec2(170, 8), vec2(188, 14)),
  ]),
  bottom: splineFromKnots([
    knot(vec2(0, 6.4), vec2(0, 6.4), vec2(30, 1)),
    knot(vec2(94, 0), vec2(60, 0), vec2(140, 0)),
    knot(vec2(188, 11), vec2(175, 3), vec2(188, 11)),
  ]),
});
const tip = (c: CombSample, side: number): Vec2 => ({
  x: c.p.x + c.normal.x * side * Math.abs(c.k),
  y: c.p.y + c.normal.y * side * Math.abs(c.k),
});

describe('curvatureCombRuns', () => {
  it('reports κ = 1/R on a circular arc, positive when turning left', () => {
    const samples = curvatureCombRuns(quarter(10), 8).flat();
    expect(samples).toHaveLength(9);
    // The cubic quarter circle is within 3e-4 of round, but its curvature wanders ~2%.
    for (const s of samples) expect(Math.abs(s.k - 0.1) / 0.1).toBeLessThan(0.025);
  });

  it('drops a zero-length dummy segment and splits the run instead of yielding NaN', () => {
    // Deck-style: a collapsed knot at the nose (all three points coincide).
    const s = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(10, 5)),
      knot(vec2(30, 5), vec2(20, 5), vec2(30, 5)),
      knot(vec2(30, 5), vec2(30, 5), vec2(30, 5)),
    ]);
    const runs = curvatureCombRuns(s, 6);
    const all = runs.flat();
    expect(
      all.every((c) => [c.p.x, c.p.y, c.normal.x, c.normal.y, c.k].every(Number.isFinite)),
    ).toBe(true);
    // Segment 0 is whole; segment 1 (end → collapsed nose) has no length and no samples.
    expect(all).toHaveLength(7);
    expect(all.every((c) => c.segment === 0)).toBe(true);
  });
});

describe('curvatureCombSide', () => {
  it('stands away from the centre whichever way the curve runs', () => {
    for (const reverse of [false, true]) {
      const runs = curvatureCombRuns(quarter(10, reverse), 4);
      const side = curvatureCombSide(runs, [vec2(0, 0)]);
      for (const s of runs.flat()) {
        expect(Math.hypot(tip(s, side).x, tip(s, side).y)).toBeGreaterThan(
          Math.hypot(s.p.x, s.p.y),
        );
      }
    }
  });

  it('keeps a rocker deck comb above the deck through the nose kick', () => {
    // Side view as boards really are: the deck follows the rocker (lowest mid-board) and
    // kicks up to the nose, so mid-board it sits below the centre of the pane's bounds.
    const { deck, bottom } = rockerPair();
    const deckRuns = curvatureCombRuns(deck, 16);
    const bottomRuns = curvatureCombRuns(bottom, 16);
    const deckSide = curvatureCombSide(
      deckRuns,
      bottomRuns.flat().map((c) => c.p),
    );
    const bottomSide = curvatureCombSide(
      bottomRuns,
      deckRuns.flat().map((c) => c.p),
    );
    for (const s of deckRuns.flat()) expect(s.normal.y * deckSide).toBeGreaterThan(0);
    for (const s of bottomRuns.flat()) expect(s.normal.y * bottomSide).toBeLessThan(0);
    // The pane centre would have got the deck wrong.
    const all = [...deckRuns, ...bottomRuns].flat().map((c) => c.p);
    const ys = all.map((p) => p.y);
    const centre = vec2(94, (Math.min(...ys) + Math.max(...ys)) / 2);
    expect(curvatureCombSide(deckRuns, [centre])).toBe(-deckSide);
  });
});

describe('curvatureCombReference', () => {
  // Evenly spaced samples along x, so every sample carries the same length.
  const fake = (ks: number[], dx = (_i: number) => 1): CombSample[][] => {
    let x = 0;
    return [
      ks.map((k, i) => ({ p: vec2((x += dx(i)), 0), normal: vec2(0, 1), k, segment: 0, t: 0 })),
    ];
  };

  it('is the 95th-percentile |κ|, so one spike cannot flatten the comb', () => {
    const ks = Array.from({ length: 100 }, (_, i) => (i % 2 ? 1 : -1) * (i + 1) * 0.01);
    ks[50] = 93; // a collapsed-handle spike, as on the bundled shortboard outline
    const ref = curvatureCombReference(fake(ks));
    expect(ref).toBeLessThan(1.01);
    expect(ref).toBeGreaterThan(0.9);
  });

  it('weights by length, so a short tight stretch cannot dominate', () => {
    // 50 samples of κ = 1 squeezed into 0.5 cm, then 50 of κ = 0.01 over 49 cm.
    const ks = [...Array<number>(50).fill(1), ...Array<number>(50).fill(0.01)];
    expect(curvatureCombReference(fake(ks, (i) => (i < 50 ? 0.01 : 1)))).toBe(0.01);
    // Unweighted (even spacing) the tight half would set the scale.
    expect(curvatureCombReference(fake(ks))).toBe(1);
  });

  it('is 0 with no samples', () => {
    expect(curvatureCombReference([])).toBe(0);
  });
});

describe('curvatureInflections', () => {
  // Point-symmetric about (15, 0): curvature is odd about the midpoint.
  const sCurve = splineFromKnots([
    knot(vec2(0, 0), vec2(-10, -10), vec2(10, 10)),
    knot(vec2(30, 0), vec2(20, -10), vec2(40, 10)),
  ]);

  it('finds the single inflection of an S-curve at its centre', () => {
    const points = curvatureInflections(curvatureCombRuns(sCurve, 21), 1e-6);
    expect(points).toHaveLength(1);
    expect(points[0]!.x).toBeCloseTo(15, 6);
    expect(points[0]!.y).toBeCloseTo(0, 6);
  });

  it('finds none on a convex arc or a straight line', () => {
    expect(curvatureInflections(curvatureCombRuns(quarter(10), 16), 1e-6)).toEqual([]);
    const line = splineFromKnots([
      knot(vec2(0, 0), vec2(-1, 0), vec2(1, 0)),
      knot(vec2(3, 0), vec2(2, 0), vec2(4, 0)),
    ]);
    expect(curvatureInflections(curvatureCombRuns(line, 16), 1e-6)).toEqual([]);
  });

  it('ignores sign flicker below the flat threshold', () => {
    const runs: CombSample[][] = [
      [3, 1e-9, -1e-9, 2].map((k, i) => ({
        p: vec2(i, 0),
        normal: vec2(0, 1),
        k,
        segment: 0,
        t: 0,
      })),
    ];
    expect(curvatureInflections(runs, 1e-6)).toEqual([]);
  });
});

/** κ at t = 0 of the cubic P0..P3, in closed form. */
const startK = (p0: Vec2, p1: Vec2, p2: Vec2): number => {
  const ax = p1.x - p0.x,
    ay = p1.y - p0.y;
  const bx = p2.x - p1.x,
    by = p2.y - p1.y;
  return ((2 / 3) * (ax * by - ay * bx)) / Math.hypot(ax, ay) ** 3;
};

describe('knotCurvature / curvatureSteps', () => {
  // Tangent-continuous at the middle knot (both handles horizontal). With `nextLen` 10
  // the two sides match exactly (G2); a longer leaving handle flattens the start of the
  // second segment, so the curvature steps there.
  const bump = (nextLen = 10, nextAngleDeg = 0) => {
    const a = (nextAngleDeg * Math.PI) / 180;
    return splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(10, 0)),
      knot(
        vec2(30, 10),
        vec2(20, 10),
        vec2(30 + nextLen * Math.cos(a), 10 + nextLen * Math.sin(a)),
      ),
      knot(vec2(60, 0), vec2(50, 0), vec2(60, 0)),
    ]);
  };

  it('reads each side against the closed form', () => {
    const s = bump(20);
    const { before, after } = knotCurvature(s, 1);
    // Arriving: mirror of the start formula, P3 → P2 → P1 reversed (sign kept).
    expect(before).toBeCloseTo(-startK(vec2(30, 10), vec2(20, 10), vec2(10, 0)), 12);
    expect(after).toBeCloseTo(startK(vec2(30, 10), vec2(50, 10), vec2(50, 0)), 12);
    expect(before).toBeCloseTo(-1 / 15, 12);
    expect(after).toBeCloseTo(-1 / 60, 12);
  });

  it('omits a side at the ends and where a handle is collapsed', () => {
    const s = bump();
    expect(knotCurvature(s, 0).before).toBeUndefined();
    expect(knotCurvature(s, 2).after).toBeUndefined();
    // The last knot's handle toward the previous segment is real, so `before` is defined.
    expect(knotCurvature(s, 2).before).toBeDefined();
    // The first knot's leaving handle is real; a collapsed one has no curvature.
    const collapsed = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(0, 0)),
      knot(vec2(30, 10), vec2(20, 10), vec2(40, 10)),
    ]);
    expect(knotCurvature(collapsed, 0).after).toBeUndefined();
  });

  it('reports nothing on a curvature-continuous knot', () => {
    const s = bump(10);
    const { before, after } = knotCurvature(s, 1);
    expect(before).toBeCloseTo(after!, 12);
    expect(curvatureSteps(s)).toEqual([]);
  });

  it('reports a step, sized relative to the larger side', () => {
    const steps = curvatureSteps(bump(20));
    expect(steps).toHaveLength(1);
    const [step] = steps;
    expect(step!.index).toBe(1);
    expect(step!.p).toEqual(vec2(30, 10));
    expect(step!.jump).toBeCloseTo((1 / 15 - 1 / 60) / (1 / 15), 12); // 0.75
    // Normal of a curve heading +x: left is +y.
    expect(step!.normal.x).toBeCloseTo(0, 12);
    expect(step!.normal.y).toBeCloseTo(1, 12);
  });

  it('honours the relative floor and the near-straight floor', () => {
    expect(curvatureSteps(bump(20), 0.8)).toEqual([]);
    // The tighter side is 1/15: quiet above that, reported below.
    expect(curvatureSteps(bump(20), 0.1, 0.07)).toEqual([]);
    expect(curvatureSteps(bump(20), 0.1, 0.06)).toHaveLength(1);
    // Scaled up 100× (radii in metres, not cm), the same shape is near-straight.
    const big = splineFromKnots(
      bump(20).knots.map((k) =>
        knot(
          vec2(k.end.x * 100, k.end.y * 100),
          vec2(k.tangentToPrev.x * 100, k.tangentToPrev.y * 100),
          vec2(k.tangentToNext.x * 100, k.tangentToNext.y * 100),
        ),
      ),
    );
    expect(curvatureSteps(big, 0.1, NEAR_STRAIGHT_CURVATURE)).toEqual([]);
    expect(curvatureSteps(bump(20), 0.1, NEAR_STRAIGHT_CURVATURE)).toHaveLength(1);
  });

  it('leaves a real corner alone, and reports one whose handles line up', () => {
    expect(curvatureSteps(bump(20, -10))).toEqual([]);
    // Within the G1 angle: still smooth to the hand, so the step counts.
    expect(curvatureSteps(bump(20, -0.5))).toHaveLength(1);
    const flaggedCorner = splineFromKnots(
      bump(20).knots.map((k, i) => (i === 1 ? { ...k, continuous: false } : k)),
    );
    expect(curvatureSteps(flaggedCorner)).toHaveLength(1);
  });

  it('sizes jumps from 0 (equal) to 2 (equal and opposite)', () => {
    expect(curvatureJump(0, 0)).toBe(0);
    expect(curvatureJump(0.2, 0.2)).toBe(0);
    expect(curvatureJump(0.2, 0)).toBe(1);
    expect(curvatureJump(0.2, -0.2)).toBe(2);
  });
});

describe('curvatureCombRuns sample counts', () => {
  it('takes one count per segment', () => {
    const s = splineFromKnots([
      knot(vec2(0, 0), vec2(0, 0), vec2(10, 5)),
      knot(vec2(30, 10), vec2(20, 10), vec2(40, 10)),
      knot(vec2(60, 0), vec2(50, 5), vec2(60, 0)),
    ]);
    const samples = curvatureCombRuns(s, [3, 7]).flat();
    expect(samples.filter((c) => c.segment === 0)).toHaveLength(4);
    expect(samples.filter((c) => c.segment === 1)).toHaveLength(8);
  });
});
