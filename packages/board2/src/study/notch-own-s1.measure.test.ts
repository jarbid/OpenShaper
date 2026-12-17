// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Stage S1 of docs/design/convert-decisions-1.md section B4 (owner answers, section D): the notch as the fills' own untrimmed
 * edge with EACH FILL ON ITS OWN CORNER (the point of its own foot heading -135 degrees), on fish-shortboard and
 * swallow-shortboard, deck and bottom. R2's fill (test-support/notch-trim.ts: no-trim notch plan map, blend 3 notch depths,
 * least-squares column, exact W refinement) with only the corner changed; the solid's closure and the thickness read by plan
 * point (test-support/notch-own.ts `closureByPlan`; clean-rows.ts's closure demands the two fills share (u, w): S0). A study:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/notch-own-s1.measure.test.ts
 *
 * WRITTEN BEFORE THE FIRST RUN (committed first).
 *
 * PREDICTIONS (A, before any run; the R2 values are `rounds/r2` and convert-features.md section 8, shared corner).
 *  P0 gap (fill edge to ring foot) 1e-12 cm or less: the edge column is the ring's, shared controls.
 *  P1 folds: 0 gated (plan-wrong + normal flips outside the corner zones) on all four fills. clean-ends 12.2 and 13.6 found
 *     det J > 0 on 2.0 to 3.3 million samples at -135 degrees on all four feet; the fish deck's shared-corner fold was the
 *     -156.8 heading, which own corners do not have. Corner-zone normal flips are reported, not gated.
 *  P2 G1 outside cornerZone, least squares, W x2, against R2's (fish deck 0.0185, fish bottom 0.0272, swallow deck 0.0588,
 *     swallow bottom 0.105 deg): within +-35 % of them (the corner moves a few mm of the foot, not the wall or crotch where
 *     the maximum is: w 0.47 to 0.52). The swallow stays over 0.05 (S3 is for that). Collocation x1 reproduces 13.6 (0.096,
 *     0.25, 0.30, 0.77).
 *  P3 closure by plan point: deck - bottom > 0 at every sample over both fills; every seam G0 <= 1e-9.
 *  P4 thickness by plan point (pairRows, today's rays as the second reference): the same as 13.6's own-3 rows within 20 %
 *     (fish within 2.8e-2, swallow 4.3e-2 to 5.7e-2 at 1 to 3 cm in from the walls). Reported; judged in S4 against CONVERSION_BUDGET.
 *
 * FALSIFIER (stop at the first trip; report the numbers; tune nothing): any fold (a gated plan-wrong or normal flip, or
 * det J <= 0 outside the corner zones) on any fill; or G1 at W x2 (least squares) over 1.5 times R2's on any of the four
 * (0.0278 / 0.0408 / 0.0882 / 0.1575 deg).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { foldsOf, study } from './test-support/clean-gates';
import { boardRunOf, seamsCacheOf, sinkOf } from './test-support/clean-run';
import type { GateRow } from './test-support/clean-gates';
import { pairRows } from './test-support/clean-rows';
import { closureByPlan, ownCorner } from './test-support/notch-own';
import { edgeRead, notchFill } from './test-support/notch-trim';
import type { NotchFill, Which } from './test-support/notch-trim';

const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const NAMES = JSON.parse(
  process.env.NOTCH_OWN_BOARDS ?? '["fish-shortboard","swallow-shortboard"]',
) as string[];
const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));
const f = (x: number, d = 3): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));
/** R2's least-squares W x2 values (convert-features.md section 8), degrees. */
const R2: Record<string, Record<Which, number>> = {
  'fish-shortboard': { deck: 0.0185, bottom: 0.0272 },
  'swallow-shortboard': { deck: 0.0588, bottom: 0.105 },
};

study('notch own corners, S1: own corners on all four fills', () => {
  for (const name of NAMES)
    it(`${name}: own corners, folds, G1 at W x1 and x2, closure by plan point`, () => {
      const lines: string[] = [];
      const say = (l: string): void => {
        lines.push(l);
        console.log(l);
      };
      const run = boardRunOf(name);
      const own = { deck: ownCorner(run, 'deck'), bottom: ownCorner(run, 'bottom') };
      say(
        `\n## ${name}: own corners deck s ${f(own.deck.s, 5)} (heading ${f(own.deck.heading, 2)} deg, depth ${f(own.deck.depth.deck, 3)} cm), bottom s ${f(own.bottom.s, 5)} (heading ${f(own.bottom.heading, 2)} deg, depth ${f(own.bottom.depth.bottom, 3)} cm); deck less bottom ${f((own.deck.s - own.bottom.s) * run.half, 3)} cm of foot`,
      );
      say(
        '| face | W x | column | W controls | gap max (cm) | G1 outside cornerZone: max (deg) | by stretch (max deg outside at w / anywhere) | folds |',
      );
      say('| --- | --- | --- | --- | --- | --- | --- | --- |');
      const fills: Partial<Record<Which, NotchFill>> = {};
      const verdict: string[] = [];
      let tripped = false;
      for (const which of ['deck', 'bottom'] as Which[])
        for (const wf of [1, 2] as const)
          for (const solve of ['collocation', 'lsq'] as const) {
            const nf = notchFill(run, which, own[which], wf, solve);
            const rd = edgeRead(run, nf);
            const out = Math.max(...rd.map((r) => (Number.isNaN(r.out) ? 0 : r.out)));
            const gap = Math.max(...rd.map((r) => r.gap));
            const folds = solve === 'lsq' ? foldsOf(nf.F, run.half) : null;
            say(
              `| ${which} | ${wf} | ${solve} | ${nf.wControls} | ${e2(gap)} | ${e2(out)} | ${rd.map((r) => `${r.kind} ${e2(r.out)} at w ${f(r.outW, 4)} / ${e2(r.any)}`).join('; ')} | ${folds === null ? '-' : `gated ${folds.outside}, corner-zone normal flips ${folds.cornerFlips} (reported)`} |`,
            );
            if (folds !== null) say(folds.line);
            if (solve === 'lsq' && wf === 2) {
              fills[which] = nf;
              const limit = 1.5 * R2[name]![which];
              const bad = (folds?.outside ?? 0) > 0 || out > limit;
              tripped ||= bad;
              verdict.push(
                `${which}: G1 ${e2(out)} deg (R2 ${R2[name]![which]}, limit ${f(limit, 4)}; ${out > limit ? 'TRIP' : 'ok'}; trimDegrees 0.05 ${out <= 0.05 ? 'holds' : 'over'}), folds gated ${folds?.outside}${(folds?.outside ?? 0) > 0 ? ' TRIP' : ''}`,
              );
            }
          }
      say(`VERDICT ${name}: ${verdict.join(' | ')}`);
      const deck = fills.deck!;
      const bottom = fills.bottom!;
      const c = closureByPlan(deck.F, bottom.F, run.half);
      say(
        `closure by plan point (W x2, least squares): least deck - bottom ${e2(c.least)} cm at ${c.at}; ${c.both} samples over both fills, ${c.one} over one only (the sliver between the two corners)`,
      );
      // the thickness rows, read by plan point (clean-rows.ts pairRows); its closure row demands shared corners (S0) and is not read
      const rows: GateRow[] = [];
      const seamsFor = seamsCacheOf();
      pairRows(run, deck.F, bottom.F, seamsFor, sinkOf(rows));
      for (const r of rows)
        if (!r.name.startsWith('solid closure'))
          say(
            `- ${r.name}: ${r.value} (budget ${r.budget}; ${r.met === null ? 'reported' : r.met ? 'met' : 'NOT met'})`,
          );
      void tripped;
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `notch-own-s1-${name}.md`), lines.join('\n') + '\n');
      expect(lines.length).toBeGreaterThan(0);
    }, 3_600_000);
});
