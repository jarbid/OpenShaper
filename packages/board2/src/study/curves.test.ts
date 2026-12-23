// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The proof of steps C1 and C2 (docs/design/core-design.md, 6): the gallery's five boards, stored as curves and built
 * from them alone, against the surface the app shows today, and then with a hard tail. The hundred boards are
 * `apps/web/src/curves.measure.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CONVERSION_BUDGET, CURVES_BUDGET } from '../clean/budget';
import { buildCurves } from '../core';
import { shapeOf } from '../core/build';
import { centreLines, edgeAngles, widestLine } from '../core/test-support/read';
import { buildRails, meshRails } from '../trim/native';
import { apart, halfOf, halfOfMesh } from './test-support/curves-apart';
import type { Apart } from './test-support/curves-apart';
import { curvesFrom } from './test-support/curves-convert';
import { studyBoard } from './test-support/boards';
import type { RailsBoard } from '../trim/board';

/** The gallery's boards without what the engine cannot do yet: bottom features and hard edges. */
const plain = (b: RailsBoard): RailsBoard => ({
  ...b,
  features: [],
  rails: {
    plus: b.rails.plus.map((k) => ({ ...k, rail: { ...k.rail, deckEdge: 0, bottomEdge: 0 } })),
  },
});

/** `CURVES_STUDY=1` prints the numbers of the design note's tables. */
const say = (...line: unknown[]): void => {
  if (process.env.CURVES_STUDY) console.log(...line);
};
const mm = ({ most, p95, half }: Apart): string =>
  [most, p95, half].map((v) => (10 * v).toFixed(2)).join('/');

const NAMES = ['shortboard', 'funboard', 'longboard', 'swallow-shortboard', 'fish-shortboard'];

describe('the gallery’s boards, stored as curves', () => {
  it.each(NAMES)('%s has the hard tail it is given, all the way round it', (name) => {
    const stored = curvesFrom(plain(studyBoard(name)));
    const { length } = stored;
    // hard to 30 cm from the tail, about where front fins begin, and gone over the next 15
    const places = [0, 0, 30 / length, 45 / length] as const;
    const r = buildCurves({ ...stored, edges: [{ seam: 'bottom', hard: 1, places }] });
    if (!r.ok) throw new Error(r.message);
    const { board, knots, parts, report } = r.value;
    const { cm, degrees } = report.miss!.edges;
    expect(degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
    expect(cm).toBeLessThanOrEqual(CURVES_BUDGET.ring);
    expect(report.cornerFlips).toBe(0);
    const { lean, jump } = widestLine(parts.ring.band);
    expect(lean).toBeLessThan(1e-9);
    expect(jump).toBeLessThan(5e-3);
    const { angles, off, sharpest } = edgeAngles(r.value, shapeOf(board), 'bottom');
    expect(off).toBeLessThan(0.1);
    // on the rail itself: a swallow's notch goes past the nearest places again
    const at = (x: number): number => angles.find((q) => q.x <= x)!.angle;
    say(
      name,
      `hard tail: ${[1, 5, 15, 30].map((x) => `${at(x).toFixed(0)}`).join('/')} degrees at 1/5/15/30 cm, at most ${sharpest.toFixed(0)};`,
      `off ${degrees.toFixed(3)} degrees and ${(1e4 * cm).toFixed(1)} um, against the section ${off.toFixed(3)} degrees;`,
      `widest line ${jump.toExponential(1)}; knots ${parts.ring.smooth!.u.count} to ${parts.ring.band.u.count}, ${knots.edges.bottom.added.length} added;`,
      `edges ${report.ms.edges!.toFixed(0)} ms`,
    );
  });

  it.each(NAMES)(
    '%s is within 3 mm of today’s everywhere and within 1 mm over 95 parts in 100, its ends included',
    (name) => {
      const board = plain(studyBoard(name));
      const stored = curvesFrom(board);
      const r = buildCurves(stored);
      if (!r.ok) throw new Error(r.message);
      const { report, parts, length, knots } = r.value;
      expect(report.miss!.ring).toBeLessThanOrEqual(CURVES_BUDGET.ring);
      expect(Math.max(report.miss!.deck, report.miss!.bottom)).toBeLessThanOrEqual(
        CURVES_BUDGET.panel,
      );
      expect(report.seam.degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
      expect(report.cornerFlips).toBe(0);
      const { lean, jump } = widestLine(parts.ring.band);
      expect(lean).toBeLessThan(1e-9);
      // the most is on the arc round a swallow's tip, between two stations: 0.35% on the fish
      expect(jump).toBeLessThan(5e-3);

      // where a script put many points on a curve its curvature turns corners, which the surface rounds
      const { off: high, lean: tilt, bend } = centreLines(r.value);
      expect(high).toBeLessThan(CURVES_BUDGET.panel);
      expect(tilt).toBeLessThan(0.05);
      expect(bend).toBeLessThan(1e-3);

      const today = buildRails(board);
      if (!today.ok) throw new Error('today’s engine refuses it');
      const theirs = halfOfMesh(meshRails(today.value));
      const ours = halfOf(parts, 1.4 * length);
      for (const [way, off] of [
        ['new to today', apart(ours, theirs, length)],
        ['today to new', apart(theirs, ours, length)],
      ] as const) {
        say(name, way, 'mm:', ...Object.entries(off).map(([k, v]) => `${k} ${mm(v)}`));
        expect(off.all.most).toBeLessThanOrEqual(CONVERSION_BUDGET.maxDeviation);
        expect(off.all.p95).toBeLessThanOrEqual(CONVERSION_BUDGET.typicalDeviation);
        expect(off.ends.p95).toBeLessThanOrEqual(CONVERSION_BUDGET.typicalDeviation);
      }

      const again = buildCurves(stored, knots);
      const ms = (all: Readonly<Record<string, number>>): string =>
        Object.entries(all)
          .map(([k, v]) => `${k} ${v.toFixed(0)}`)
          .join(' ');
      const { outline, rocker, deck, deckLines, bottomLines } = stored;
      say(
        name,
        `points: outline ${outline.points.length}, rocker ${rocker.length}, deck ${deck.length},`,
        `deck lines ${deckLines.map((l) => l.points.length)}, bottom lines ${bottomLines.map((l) => l.points.length)};`,
        `controls ${report.controls}; seam ${report.seam.degrees.toFixed(4)}; widest line ${jump.toExponential(1)};`,
        `centre lines ${(1e4 * high).toFixed(1)} um, ${tilt.toFixed(3)} degrees, ${bend.toExponential(1)} per cm;`,
        `ms: ${ms(report.ms)}; held: ${again.ok ? ms(again.value.report.ms) : again.message}`,
      );
    },
  );
});
