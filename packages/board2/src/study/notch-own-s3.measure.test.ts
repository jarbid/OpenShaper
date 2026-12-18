// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Stage S3 (round n3) of docs/design/convert-decisions-1.md, B1 and B4: the notch edge's W refinement by the seam angle,
 * data-chosen (principle 3), in place of a uniform x4. Both fills (own corners, least-squares column) sit on one ring band
 * (test-support/notch-own-bisect.ts). From the unrefined band (x1): read the tail-edge seam of both fills; bisect every K
 * span that holds a sample over `NOTCH_TRIM_BUDGET.trimDegrees` (0.05 deg) at least `cornerZone` (1 cm) from a corner;
 * rebuild both; repeat. CAP (stated here, before the run): a span is never bisected below a quarter of its original width,
 * so the tail stretch (K spans from the lower own corner to the crotch) never has more than 4x its original span count.
 * A span still over 0.05 at that depth is a trip ("refuse if the cap is reached"). The ring is unchanged by every insertion.
 * W added = W controls of the final fill less those at x1. The uniform x2 and x4 are also built, for comparison only.
 * Only the tail-edge seam counts here; the nose side seam (S0b) is a separate matter.
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm exec vitest run src/study/notch-own-s3.measure.test.ts
 *
 * WRITTEN BEFORE THE FIRST RUN (committed first).
 *
 * PREDICTIONS (A, from section B1 and S1: uniform x2 gives swallow 0.058 / 0.107 deg, uniform x4 would give 0.011 to 0.016
 * deck and 0.020 to 0.028 bottom; the maximum is on the wall next to the crotch, w 0.47 to 0.52):
 *  P1 the swallow reaches 0.05 deg on deck and bottom within the cap, in 2 or 3 rounds, flagging spans near the wall
 *     and crotch only (w 0.4 to 0.5).
 *  P2 W added on the swallow is 30 to 120 (less than the uniform x4's, which is about 120), because only the flagged
 *     spans are cut; the fish adds under 40 (its x2 maxima 0.018 / 0.028 are already inside 0.05).
 *  P3 no fold on any fill (gated plan-wrong plus normal flips outside the corner zones): the insertion is exact on the
 *     ring and the fill's plan map follows the same K.
 * FALSIFIER (stop at the first trip; report the numbers; tune nothing): a swallow deck or bottom over 0.05 deg at the cap
 * (a span flagged at depth 2, or the edge read over 0.05 on the final band), or W added more than 2x the uniform x4
 * prediction of 120 (more than 240), or any gated fold.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { NOTCH_TRIM_BUDGET } from './test-support/clean-budget';
import { foldsOf, study } from './test-support/clean-gates';
import { boardRunOf } from './test-support/clean-run';
import { bisectTail, MAX_DEPTH } from './test-support/notch-own-bisect';
import { ownCorner } from './test-support/notch-own';
import { edgeRead, notchFill, refineTail } from './test-support/notch-trim';
import type { Which } from './test-support/notch-trim';

const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const NAMES = JSON.parse(
  process.env.NOTCH_OWN_BOARDS ?? '["swallow-shortboard","fish-shortboard"]',
) as string[];
const UNIFORM_X4_W = 120;
const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));
const f = (x: number, d = 3): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));

study('notch own corners, S3: bisection of the K spans by the seam angle', () => {
  for (const name of NAMES)
    it(`${name}: bisect to 0.05 deg within the cap`, () => {
      const lines: string[] = [];
      const say = (l: string): void => {
        lines.push(l);
        console.log(l);
      };
      const run0 = boardRunOf(name);
      const own = { deck: ownCorner(run0, 'deck'), bottom: ownCorner(run0, 'bottom') };
      const sLow = Math.min(own.deck.s, own.bottom.s);
      // uniform factors for comparison (the common band, W controls only and the edge read)
      say(`\n## ${name}`);
      say('| band | W controls | deck G1 outside cornerZone (deg) | bottom G1 (deg) |');
      say('| --- | --- | --- | --- |');
      let band = run0.band;
      for (const fac of [1, 2, 4]) {
        if (fac > 1) band = refineTail(band, sLow);
        const run = { ...run0, band };
        const g = (w: Which): { w: number; out: number } => {
          const nf = notchFill(run, w, own[w], 1, 'lsq');
          return {
            w: nf.wControls,
            out: Math.max(...edgeRead(run, nf).map((r) => (Number.isNaN(r.out) ? 0 : r.out))),
          };
        };
        const [d, b] = [g('deck'), g('bottom')];
        say(`| uniform x${fac} | ${d.w} | ${e2(d.out)} | ${e2(b.out)} |`);
      }
      const B = bisectTail(run0);
      say(
        `\ntail K spans before ${B.tailSpans0}, cap ${B.tailSpansCap} (depth ${MAX_DEPTH}); W controls at x1 ${B.wControls1}`,
      );
      say(
        '| round | tail spans | W controls | deck worst (deg at s) | bottom worst (deg at s) | flagged | at cap |',
      );
      say('| --- | --- | --- | --- | --- | --- | --- |');
      B.rounds.forEach((r, i) =>
        say(
          `| ${i} | ${r.tailSpans} | ${r.wControls} | ${e2(r.worst.deck.deg)} at ${f(r.worst.deck.s, 4)} | ${e2(r.worst.bottom.deg)} at ${f(r.worst.bottom.s, 4)} | ${r.flagged} | ${r.atCap} |`,
        ),
      );
      const added = B.deck.wControls - B.wControls1;
      let tripped = B.capped > 0 || !B.met || added > 2 * UNIFORM_X4_W;
      say('\nFinal band, the edge read by stretch (outside cornerZone max deg at w / anywhere):');
      for (const which of ['deck', 'bottom'] as Which[]) {
        const nf = which === 'deck' ? B.deck : B.bottom;
        const rd = edgeRead(B.run, nf);
        const out = Math.max(...rd.map((r) => (Number.isNaN(r.out) ? 0 : r.out)));
        const folds = foldsOf(nf.F, B.run.half);
        if (out > NOTCH_TRIM_BUDGET.trimDegrees || folds.outside > 0) tripped = true;
        say(
          `${which}: G1 ${e2(out)} deg (${out <= NOTCH_TRIM_BUDGET.trimDegrees ? 'within' : 'OVER'} ${NOTCH_TRIM_BUDGET.trimDegrees}); ${rd.map((r) => `${r.kind} ${e2(r.out)} at w ${f(r.outW, 4)} / ${e2(r.any)}`).join('; ')}; folds gated ${folds.outside}, corner-zone normal flips ${folds.cornerFlips} (reported); gap ${e2(Math.max(...rd.map((r) => r.gap)))} cm`,
        );
        say(folds.line);
      }
      say(
        `W added ${added} (uniform x4 prediction ${UNIFORM_X4_W}, falsifier ${2 * UNIFORM_X4_W}); spans over 0.05 at the cap ${B.capped}; met ${B.met}`,
      );
      say(`VERDICT ${name}: ${tripped ? 'TRIPS (see above)' : 'holds'}`);
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `notch-own-s3-${name}.md`), lines.join('\n') + '\n');
      expect(lines.length).toBeGreaterThan(0);
    }, 3_600_000);
});
