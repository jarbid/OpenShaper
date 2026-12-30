// SPDX-License-Identifier: GPL-3.0-or-later
import { makeCurve } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { CONVERSION, CURVES } from '../clean/budget';
import { curvesThrough, readerOf } from '../core/curve';
import type { Along } from './along';
import { linesFor } from './lines';
import type { OldSection } from './old-board';

const [LENGTH, HALF, EDGE] = [180, 25, 22];

/** A board that is the same all along: its bottom `z(y)` out to where its rail starts and straight on from there. */
function board(z: (y: number) => number, rail = 3): Along {
  const n = 60;
  const at = Float64Array.from({ length: n + 1 }, (_, i) => i / n);
  const slope = (z(EDGE) - z(EDGE - 1e-4)) / 1e-4;
  const bottom = (y: number) => (y <= EDGE ? z(y) : z(EDGE) + slope * (y - EDGE));
  const section: OldSection = {
    half: HALF,
    edge: { deck: EDGE, bottom: EDGE },
    height: (which, y) => (which === 'bottom' ? bottom(y) : bottom(HALF) + rail),
    rail: { band: 4, hardness: 0.6, tuck: 2, tuckShape: 0.5, apex: 0.3 },
    corner: { deck: bottom(HALF) + rail, bottom: bottom(HALF) },
  };
  return {
    length: LENGTH,
    at,
    sections: Array.from(at, () => section),
    share: at.map(() => 1 / n),
  };
}
const linesOf = (along: Along, more: boolean) =>
  linesFor(
    along,
    'bottom',
    along.at.map(() => HALF),
    along.sections.map(({ height }) => ({ centre: height('bottom', 0), scale: 1 })),
    { kept: CONVERSION.bottom.lines, more },
  );

/** The panel that lines give across, as the engine draws it. */
function panelOf(lines: readonly { share: number; value: number }[]) {
  const { basis, solve } = curvesThrough([0, ...lines.map((l) => l.share)], ['level', 'free'], CURVES.reach); // prettier-ignore
  const read = readerOf(makeCurve({ dim: 1, basis, points: solve([0, ...lines.map((l) => l.value)]) })); // prettier-ignore
  const d = new Float64Array(3);
  return {
    height: (y: number) => (read(y / HALF, d), d[0]!),
    straightOn: () => (read(EDGE / HALF, d), d[0]! + (d[1]! * (HALF - EDGE)) / HALF),
  };
}
/** The most it is off inside, at places the lines were not read at, and at the outline. */
function off(along: Along, more: boolean) {
  const lines = linesOf(along, more).map(({ share, points }) => ({ share, value: points[0]![1] }));
  const { height, straightOn } = panelOf(lines);
  const old = (y: number) => along.sections[0]!.height('bottom', y);
  const inside = Array.from({ length: 98 }, (_, k) => ((k + 1) / 98) * EDGE);
  return {
    inside: Math.max(...inside.map((y) => Math.abs(height(y) - old(y)))),
    outline: Math.abs(straightOn() - old(HALF)),
  };
}

it('gives a bottom of four lines the four it was made with', () => {
  const values = [0.05, 0.4, 0.7, 1.3];
  const { height } = panelOf([0.15, 0.5, 0.75, 0.9].map((share, k) => ({ share, value: values[k]! }))); // prettier-ignore
  const lines = linesOf(board(height), true);
  expect(lines.map((l) => l.share)).toEqual([0.15, 0.5, 0.75, 0.9]);
  lines.forEach(({ points }, k) => {
    expect(points.length).toBe(2);
    for (const [, v] of points) expect(v).toBeCloseTo(values[k]!, 3);
  });
});

it('follows with a fourth line what rises straight from the stringer, and starts the rail at its height', () => {
  // it bends most beside the stringer and is straight from half way out
  const rises = board((y) => 0.03 * y + 0.12 * (1 - Math.exp(-y / 3)));
  expect(off(rises, false).inside).toBeGreaterThan(0.05);
  const four = off(rises, true);
  expect(four.inside).toBeLessThan(0.05);
  expect(four.outline).toBeLessThan(CONVERSION.bottom.outline.cm + 0.001);
});

it('leaves a thin rail most of its height', () => {
  const thin = 0.08;
  const curls = (y: number) => 0.2 * Math.max(0, (y - 18) / 4) ** 2;
  expect(off(board(curls), true).outline).toBeGreaterThan(thin / 4 + 0.001);
  expect(off(board(curls, thin), true).outline).toBeLessThan(thin / 4 + 0.001);
});
