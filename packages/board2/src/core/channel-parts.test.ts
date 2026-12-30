// SPDX-License-Identifier: GPL-3.0-or-later
import { createScratch, curveEvalInto, gaussLegendre, makeCurve } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CURVES_BUDGET } from '../clean/budget';
import { measureClean } from '../clean/measure';
import { STARTERS } from '../starters';
import { buildCurves, draftCurves } from './build';
import type { CurvesSurface } from './build';
import { outAt } from './channels';
import type { ChannelSet } from './channels';
import type { CurvesKnots } from './knots';
import { rootOf } from './root';
import { ACROSS } from './section';
import { box, plank, shortboard } from './test-support/boards';
import type { CurvePoints, CurvesBoard } from './types';

const all = (value: number): CurvePoints => [
  [0, value],
  [1, value],
];

/** Two wedges on each side that run off the tail, 5 mm deep. */
const four: ChannelSet = {
  kind: 'channels',
  each: 2,
  front: [0.05, 0.6],
  back: [0.05, 0.5],
  land: 0.25,
  profile: 'wedge',
  wall: 0.2,
  depth: all(0.5),
  places: [0, 0, 0.2, 0.35],
};
const cut = (board: CurvesBoard, set: Partial<ChannelSet> = {}): CurvesBoard => ({
  ...board,
  contours: [{ ...four, ...set }],
});

function built(board: CurvesBoard, held?: CurvesKnots): CurvesSurface {
  const r = buildCurves(board, held);
  if (!r.ok) throw new Error(r.message);
  return r.value;
}

describe('a board with channels that run off it', () => {
  it.each(STARTERS)('is one closed skin with smooth joins: $name', ({ board }) => {
    const c = built(cut(board));
    expect(measureClean(c).open).toBeLessThan(1e-8);
    expect(c.report.seam.degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
    expect(c.report.miss!.channels).toBeLessThanOrEqual(CURVES_BUDGET.panel);
  });

  const flat = plank({
    length: 100,
    outline: box(20, 4),
    thick: 3,
    band: 1.5,
    tuck: 0.3,
    edges: [{ seam: 'bottom', hard: 1, places: [0, 0, 0.2, 0.3] }],
  });
  const whole = built(flat);
  /** How deep a channel is on average, as a share, and how much of its width is deeper than the share z. */
  const across: Record<ChannelSet['profile'], readonly [mean: number, (z: number) => number]> = {
    wedge: [1 / 2, (z) => 1 - z],
    round: [2 / 3, (z) => Math.sqrt(1 - z)],
    flat: [1 - 0.2, (z) => 1 - 2 * 0.2 * z],
  };
  it.each(['wedge', 'round', 'flat'] as const)(
    'has lost what the closed form of its grooves says: %s',
    (profile) => {
      const c = built(cut(flat, { profile, front: [0.05, 0.45], back: [0.05, 0.45] }));
      // the rail is the same all along the square tail: how far in it is at a height, below its widest line
      const { controls, change } = c.shape.section(0.98);
      const points = controls.map((q, i) => q + (change?.[i] ?? 0));
      const rail = makeCurve({ dim: 2, basis: ACROSS, points });
      const p = new Float64Array(2);
      const sc = createScratch({ maxDegree: 3, maxDerivs: 0 });
      const at = (v: number): Float64Array => (curveEvalInto(rail, v, 0, p, 0, sc), p);
      const inAt = (z: number): number => at(rootOf((v) => at(v)[1]! - z, 1, 3))[0]!;

      const [mean, deeper] = across[profile];
      const { nodes, weights } = gaussLegendre(8);
      // under the floor and outside the rail there is nothing to lose. From its deepest line down, evenly in the root
      let missing = 0;
      for (let k = 0; k < 16; k++)
        nodes.forEach((node, i) => {
          const t = (k + 0.5 * (1 + node)) / 16;
          const z = 1 - t * t;
          missing += (weights[i]! / 32) * 2 * t * 0.5 * inAt(0.5 * z) * deeper(z);
        });
      const [inner, outer] = c.shape.channels!.lines.filter((q) => q.lip);
      const wide = outAt(outer!, 0) - outAt(inner!, 0);
      const long = 0.5 * (20 + 35);
      const lost = measureClean(whole).volume - measureClean(c).volume;
      const off = Math.abs(lost - 4 * wide * (mean * 0.5 * long - missing));
      expect(off).toBeLessThan(0.01 * CURVES_BUDGET.panel * 4 * wide * long);
    },
  );
});

describe('channels on held knots', () => {
  const board = cut({
    ...shortboard,
    edges: [{ seam: 'bottom', hard: 1, places: [0, 0, 0.16, 0.24] }],
  });
  const c = built(board);
  const facesOf = (q: Pick<CurvesSurface, 'faces'>) => q.faces.map(({ surface }) => surface.cw);

  it('are the same to the last bit, and a step of their drag is a whole build', () => {
    expect(facesOf(built(board, c.knots))).toEqual(facesOf(c));
    const deeper = cut(board, { depth: all(0.55), back: [0.06, 0.48] });
    const step = draftCurves(deeper, c);
    if (!step.ok) throw new Error(step.message);
    expect(facesOf(step.value)).toEqual(facesOf(built(deeper, c.knots)));
    expect(step.value.parts.deck).toBe(c.parts.deck);
    expect(step.value.parts.bottom).toBe(c.parts.bottom);
    expect(step.value.parts.ring.smooth).toBe(c.parts.ring.smooth);
  });

  it('get their own again where a set is made up in another way', () => {
    const three = cut(board, { each: 3 });
    expect(built(three, c.knots).knots.channels).toEqual(built(three).knots.channels);
    expect(built(shortboard, c.knots).knots.channels).toBeUndefined();
  });
});

describe('the foam over channels', () => {
  it('is what they leave of the plank along their deepest lines', () => {
    const { all: least, inside } = built(
      cut(plank(), { places: [0.2, 0.3, 0.6, 0.7], depth: all(1) }),
    ).report.foam!;
    expect(least.left).toBeCloseTo(6 - 1, 9);
    expect(inside).toEqual(least);
  });

  it('may not run out', () => {
    const through = cut(plank(), { places: [0.2, 0.3, 0.6, 0.7], depth: all(6.1) });
    expect(buildCurves(through)).toMatchObject({ ok: false, code: 'heights' });
  });
});

it('channels are refused where the two sides of a board differ', () => {
  const board: CurvesBoard = {
    ...cut(shortboard),
    right: { rail: { ...shortboard.rail, tuck: all(1) } },
  };
  expect(buildCurves(board)).toMatchObject({ ok: false, code: 'contours' });
});
