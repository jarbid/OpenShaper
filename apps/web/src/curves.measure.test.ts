// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A study, kept out of the default run: a hundred of the app's boards stored as curves and built by the new
 * engine from them alone (docs/design/core-design.md, 3.4). Each kind of board with each of the usual tails, and
 * at its least and greatest size, with two soft rails. A kind takes about half a minute, so run them side by side:
 *
 *   CURVES_STUDY=1 pnpm --filter @openshaper/web exec vitest run src/curves.measure.test.ts -t Funboard
 */
import { buildCurves } from '@openshaper/board2/core';
import type { RailsBoard } from '@openshaper/board2';
import { presetsOf, withPresets } from '@openshaper/store/rails';
import { describe, expect, it } from 'vitest';
import { widestLine } from '../../../packages/board2/src/core/test-support/boards';
import { curvesFrom } from '../../../packages/board2/src/study/test-support/curves-convert';
import { sizeRailsBoard } from './board-sizing';
import { BOARD_TYPES, greatestSize, leastSize } from './board-types';
import { templateRails } from './test/template-rails';

const RAILS = ['60-40-soft', '50-50-soft'] as const;

describe.skipIf(!process.env.CURVES_STUDY)('the app’s boards, stored as curves', () => {
  it.each(BOARD_TYPES.map((t) => [t.name, t] as const))(
    '%s',
    async (name, type) => {
      const base = await templateRails(name);
      const usual = { ...type.presets, bottom: 'flat' } as const;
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
      const ms: number[] = [];
      const bad: string[] = [];
      let [seam, jump, flips] = [0, 0, 0];
      for (const [label, board] of boards) {
        const stored = curvesFrom(board);
        const t = performance.now();
        const r = buildCurves(stored);
        ms.push(performance.now() - t);
        if (!r.ok) {
          bad.push(`${label}: ${r.code}, ${r.message}`);
          continue;
        }
        const { report, parts } = r.value;
        seam = Math.max(seam, report.seam.degrees);
        flips += report.cornerFlips;
        jump = Math.max(jump, widestLine(parts.ring.band).jump);
      }
      ms.sort((a, b) => a - b);
      console.log(
        `${name}: ${boards.length} boards, ${bad.length} refused; seam at most ${seam.toFixed(4)} degrees, corner flips ${flips},`,
        `curvature across the widest line within ${jump.toExponential(1)}; a build ${ms[ms.length >> 1]!.toFixed(0)} ms at the median, ${ms.at(-1)!.toFixed(0)} at most`,
        ...bad.map((b) => `\n  ${b}`),
      );
      expect(bad).toEqual([]);
    },
    600_000,
  );
});
