// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A study, kept out of the default run: a hundred of the app's boards stored as curves and built by the new
 * engine from them alone (docs/design/core-design.md, 3.4). Each kind of board with each of the usual tails, and
 * at its least and greatest size, with two soft rails; each smooth, and with the usual hard edge: from the tail to
 * the front fins, then gone (section 4). A kind takes about half a minute, so run them side by side:
 *
 *   CURVES_STUDY=1 pnpm --filter @openshaper/web exec vitest run src/curves.measure.test.ts --silent=false -t Funboard
 */
import { buildCurves } from '@openshaper/board2/core';
import type { CurvesBoard, HardEdge } from '@openshaper/board2/core';
import type { RailsBoard } from '@openshaper/board2';
import { presetsOf, withPresets } from '@openshaper/store/rails';
import { describe, expect, it } from 'vitest';
import { shapeOf } from '../../../packages/board2/src/core/build';
import {
  centreLines,
  edgeAngles,
  widestLine,
} from '../../../packages/board2/src/core/test-support/read';
import { curvesFrom } from '../../../packages/board2/src/study/test-support/curves-convert';
import { sizeRailsBoard } from './board-sizing';
import { BOARD_TYPES, greatestSize, leastSize } from './board-types';
import { templateRails } from './test/template-rails';

const RAILS = ['60-40-soft', '50-50-soft'] as const;

const most = (all: readonly number[]): number => Math.max(0, ...all);
/** A build's time at the median, and at most. */
const times = (ms: readonly number[]): string => {
  const up = [...ms].sort((a, b) => a - b);
  return `a build ${up[up.length >> 1]!.toFixed(0)} ms at the median, ${up.at(-1)!.toFixed(0)} at most`;
};

describe.skipIf(!process.env.CURVES_STUDY)('the app’s boards, stored as curves', () => {
  it.each(BOARD_TYPES.map((t) => [t.name, t] as const))(
    '%s',
    async (name, type) => {
      const base = await templateRails(name);
      const usual = { ...type.presets, bottom: 'flat' } as const;
      /** The hard tail of the app's pick list, whose rail is all hard to the front fins and has no edge 15 cm on. */
      const edgeOf = (board: RailsBoard, length: number): HardEdge => {
        const [, fins, gone] = withPresets(board, { ...usual, rails: '60-40-hard' }).rails.plus;
        return { seam: 'bottom', hard: 1, places: [0, 0, fins!.x / length, gone!.x / length] };
      };
      const boards: [string, RailsBoard][] = RAILS.flatMap((rails) => [
        ...presetsOf('tail').choices.map(({ id }): [string, RailsBoard] => [
          `${id}, ${rails}`,
          withPresets(sizeRailsBoard(base, type.drawn), { ...usual, tail: id, rails }),
        ]),
        ...([leastSize(type), greatestSize(type)] as const).map((size, i): [string, RailsBoard] => [
          `${i ? 'greatest' : 'least'}, ${rails}`,
          withPresets(sizeRailsBoard(base, size), { ...usual, rails }),
        ]),
      ]);
      const bad: string[] = [];
      const build = (label: string, stored: CurvesBoard) => {
        const t = performance.now();
        const r = buildCurves(stored);
        const ms = performance.now() - t;
        if (r.ok) return [{ c: r.value, ms, jump: widestLine(r.value.parts.ring.band).jump }];
        bad.push(`${label}: ${r.code}, ${r.message}`);
        return [];
      };
      const [smooth, hard] = [false, true].map((edge) =>
        boards.flatMap(([label, board]) => {
          const stored = curvesFrom(board);
          return edge
            ? build(`${label}, hard tail`, { ...stored, edges: [edgeOf(board, stored.length)] })
            : build(label, stored);
        }),
      );
      const flips = [...smooth!, ...hard!].reduce((n, { c }) => n + c.report.cornerFlips, 0);
      const centre = smooth!.map(({ c }) => centreLines(c));
      const edges = hard!.map(({ c }) => ({
        ...c.report.miss!.edges,
        ...edgeAngles(c, shapeOf(c.board), 'bottom', 501),
      }));
      const sharp = edges.map((e) => e.sharpest);
      console.log(
        `${name}: ${boards.length} boards twice, ${bad.length} refused, corner flips ${flips};`,
        `seam at most ${most(smooth!.map(({ c }) => c.report.seam.degrees)).toFixed(4)} degrees,`,
        `centre lines within ${(1e4 * most(centre.map((q) => q.off))).toFixed(1)} um,`,
        `${most(centre.map((q) => q.lean)).toFixed(3)} degrees and ${most(centre.map((q) => q.bend)).toExponential(1)} per cm;`,
        `\n  smooth: curvature across the widest line within ${most(smooth!.map((q) => q.jump)).toExponential(1)}; ${times(smooth!.map((q) => q.ms))}`,
        `\n  hard tail: curvature across the widest line within ${most(hard!.map((q) => q.jump)).toExponential(1)}; ${times(hard!.map((q) => q.ms))};`,
        `sharpest ${Math.min(...sharp).toFixed(0)} to ${most(sharp).toFixed(0)} degrees, off the ring and its change by at most`,
        `${most(edges.map((e) => e.degrees)).toFixed(3)} degrees and ${(1e4 * most(edges.map((e) => e.cm))).toFixed(1)} um,`,
        `and off the section's own angle by ${most(edges.map((e) => e.off)).toFixed(3)}`,
        ...bad.map((b) => `\n  ${b}`),
      );
      expect(bad).toEqual([]);
      expect(flips).toBe(0);
    },
    600_000,
  );
});
