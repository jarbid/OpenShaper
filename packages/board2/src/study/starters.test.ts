// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The starting boards against real ones: the sizes of docs/design/feature-presets.md, and curves with no bump. To draw
 * them again after a size was changed in `test-support/starters.ts`:
 * `WRITE_STARTERS=1 pnpm exec vitest run src/study/starters.test.ts`. They then want their bottoms, fins and the edge of
 * a notch, which `starting-boards.test.ts` of apps/web/src/curves puts on them.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createScratch, curveEvalInto } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { measureClean, shapeNumbers } from '../clean';
import { buildCurves } from '../core';
import type { CurvePoints, CurvesBoard } from '../core';
import { alongBoard, planThrough, readerOf } from '../core/curve';
import { STARTERS } from '../starters';
import { DRAWN, draw, KEPT } from './test-support/starters';

const drawn = DRAWN.map((s) => ({ name: s.name, board: draw(s) }));
if (process.env.WRITE_STARTERS)
  writeFileSync(
    fileURLToPath(new URL('../starters/boards.json', import.meta.url)),
    JSON.stringify(drawn, null, 2),
  );
const boards = process.env.WRITE_STARTERS ? drawn : STARTERS;

type Range = readonly [least: number, most: number];
interface Real {
  /** Width over length, thickness over width, litres where a maker gives them (12). */
  readonly wide: Range;
  readonly thick: Range;
  readonly litres?: Range;
  /** The width 12 in from the ends, of the most (10). */
  readonly nose: Range;
  readonly tail: Range;
  /** The heights of the ends over the lowest place, in (9). */
  readonly noseRocker: Range;
  readonly tailRocker: Range;
}
const REAL: Readonly<Record<string, Real>> = {
  Shortboard: {
    wide: [0.25, 0.29],
    thick: [0.12, 0.14],
    litres: [26, 33],
    nose: [0.6, 0.72],
    tail: [0.7, 0.81],
    noseRocker: [4.5, 5.75],
    tailRocker: [1.5, 3],
  },
  'Mid length': {
    wide: [0.23, 0.27],
    thick: [0.12, 0.14],
    litres: [37, 61],
    nose: [0.6, 0.8],
    tail: [0.63, 0.82],
    noseRocker: [3.1, 4.6],
    tailRocker: [1.75, 2.5],
  },
  'Mini Simmons': {
    wide: [0.29, 0.36],
    thick: [0.11, 0.15],
    nose: [0.82, 0.91],
    tail: [0.82, 0.89],
    noseRocker: [3, 3.51],
    tailRocker: [0, 1],
  },
  Longboard: {
    wide: [0.19, 0.21],
    thick: [0.13, 0.15],
    litres: [73, 108],
    nose: [0.66, 0.86],
    tail: [0.62, 0.75],
    noseRocker: [3.5, 5.3],
    tailRocker: [2.5, 4.1],
  },
  Fish: {
    wide: [0.28, 0.33],
    thick: [0.11, 0.13],
    litres: [26, 49],
    nose: [0.67, 0.87],
    tail: [0.72, 0.88],
    noseRocker: [3.25, 4.8],
    tailRocker: [1.375, 2.1],
  },
  Groveler: {
    wide: [0.285, 0.35],
    thick: [0.108, 0.141],
    litres: [25, 45],
    nose: [0.63, 0.8],
    tail: [0.75, 0.84],
    noseRocker: [3.25, 4.5],
    tailRocker: [1, 2.4],
  },
};

const INCH = 2.54;
const PLACES = 1000;

/** The rail of an outline, from its tail end to its nose end: place, width out and curvature (outward is plus). */
function railOf({ outline: { points, parts }, length }: CurvesBoard) {
  const corners = points.flatMap((p, i) => (p.corner ? [i] : []));
  const from = parts[0] === 'rail' ? 0 : corners.find((i) => i > 0)!;
  const to = parts.at(-1) === 'rail' ? points.length - 1 : corners.at(-1)!;
  const rail = planThrough(
    points.slice(from, to + 1).map((p) => [p.at * length, p.out] as const),
    [from === 0, to === points.length - 1],
  );
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  const d = new Float64Array(6);
  return Array.from({ length: PLACES + 1 }, (_, i) => {
    curveEvalInto(rail, (rail.basis.domain[1] * i) / PLACES, 2, d, 0, sc);
    const [x, y, dx, dy, ddx, ddy] = d as unknown as number[];
    return { x: x!, y: y!, bend: (ddx! * dy! - dx! * ddy!) / Math.hypot(dx!, dy!) ** 3 };
  });
}

/** The curvature of a curve along the board, from tail to nose. */
function bendsOf(points: CurvePoints, length: number): number[] {
  const read = readerOf(alongBoard(points, length));
  const d = new Float64Array(3);
  return Array.from({ length: PLACES + 1 }, (_, i) => {
    read((length * i) / PLACES, d);
    return d[2]! / Math.hypot(1, d[1]!) ** 3;
  });
}

/** The most a run of bends goes back up on its way down to its least and back down on its way up again: 0 has no bump. */
function bump(bends: readonly number[]): number {
  const least = bends.indexOf(Math.min(...bends));
  const rises = (run: readonly number[]): number => {
    let [low, most] = [Infinity, 0];
    for (const b of run) [low, most] = [Math.min(low, b), Math.max(most, b - low)];
    return most;
  };
  return Math.max(rises(bends.slice(0, least + 1)), rises(bends.slice(least).reverse()));
}

/** A board without what it is given after it is drawn. */
const bare = ({ name, board }: (typeof boards)[number]) => {
  const { contours: _contours, fins: _fins, edges: _edges, notch: _notch, ...rest } = board;
  return { name, ...rest };
};
it('are the drawn ones, stored', () => {
  expect(boards.map(bare)).toEqual(drawn.map(bare));
  expect(boards.map((b) => b.name)).toEqual(Object.keys(REAL).sort(byDrawn));
});
const byDrawn = (a: string, b: string): number =>
  DRAWN.findIndex((s) => s.name === a) - DRAWN.findIndex((s) => s.name === b);

describe.each(boards.map((b) => [b.name, b.board] as const))('the %s', (name, board) => {
  const { length } = board;
  const rail = railOf(board);
  const widest = Math.max(...rail.map((p) => p.y));
  const real = REAL[name]!;
  const within = (value: number, [least, most]: Range): void => {
    expect(value).toBeGreaterThanOrEqual(least);
    expect(value).toBeLessThanOrEqual(most);
  };

  it('has the sizes of a real one', () => {
    const outAt = (x: number): number =>
      rail.reduce((a, p) => (Math.abs(p.x - x) < Math.abs(a.x - x) ? p : a)).y / widest;
    const heights = (points: CurvePoints): Float64Array => {
      const read = readerOf(alongBoard(points, length));
      const d = new Float64Array(3);
      return Float64Array.from({ length: PLACES + 1 }, (_, i) => {
        read((length * i) / PLACES, d);
        return d[0]!;
      });
    };
    const low = heights(board.rocker);
    const ground = Math.min(...low);
    within((2 * widest) / length, real.wide);
    within(outAt(length - 12 * INCH), real.nose);
    within(outAt(12 * INCH), real.tail);
    within((low[PLACES]! - ground) / INCH, real.noseRocker);
    within((low[0]! - ground) / INCH, real.tailRocker);
  });

  it('is built as it is, and holds what a real one does', () => {
    const r = buildCurves(board);
    if (!r.ok) throw new Error(r.message);
    // on the finished board, over its concave
    const { thickness } = shapeNumbers(r.value);
    expect(Math.abs(thickness - DRAWN.find((s) => s.name === name)!.thickness)).toBeLessThan(KEPT);
    within(thickness / (2 * widest), real.thick);
    const litres = measureClean(r.value).volume / 1000;
    if (real.litres) within(litres, real.litres);
  });

  it('bends one way along the outline and has no bump in any curve', () => {
    expect(Math.min(...rail.map((p) => p.bend))).toBeGreaterThan(0);
    // per cm: a tenth of what a board bends by along its middle, and less than an eye finds
    expect(bump(rail.map((p) => p.bend))).toBeLessThan(3e-4);
    expect(bump(bendsOf(board.rocker, length))).toBeLessThan(1e-4);
    expect(bump(bendsOf(board.deck, length))).toBeLessThan(1e-4);
  });

  it('has its rocker and deck points at the same few places', () => {
    expect(board.deck.map(([at]) => at)).toEqual(board.rocker.map(([at]) => at));
    expect(board.rocker.length).toBeLessThanOrEqual(9);
  });
});
