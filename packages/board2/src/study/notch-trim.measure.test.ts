// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rungs R2 (fish-shortboard) and R3 (swallow-shortboard) of docs/design/convert-features.md, section 6: the notch trim.
 * Stage 1, the tangent plane along the notch edge (trimDegrees, trimGap) as W is refined. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/test-support/notch-trim.measure.test.ts
 *
 * WRITTEN BEFORE THE FIRST RUN (committed first).
 *
 * What is built, against section 4 (A deviation, stated plainly). Section 4 trims a fill of the notch-filled board by the
 * ring's foot curve and solves the tail zone against that pcurve. That needs a plan map for the filled board whose side
 * rows are the REAL ring's foot (a separately built ring of the filled outline has other band widths near the wing tips,
 * so its foot loop need not contain the real foot) and a closure behind the notch; nothing of the kind exists in the study,
 * and `fillOf`/`heightsOf` take no such tail. What is built here instead: the fill on clean-notch.ts's no-trim plan map
 * (corner shared by the deck and the bottom, blend 3 notch depths: fold-free, contained, M in clean-ends.md 12.2 and 13.6),
 * whose tail edge IS the ring's foot chain. The trim curve is that edge (pcurve = the iso-line u = sT, exact, no projection),
 * and the tail-zone solve is the least squares on the one column of heights that fixes z_u at the edge. So Stage 1 reads
 * the same physical quantity as the note's falsifier (the tangent plane along the notch chain against W's resolution) and
 * leaves untested: the notch-filled domain, the pcurve projection, the kept-region fold classification against a trim.
 *
 * Quantities. trimGap: the largest 3D gap between the fill's edge and the ring's foot (geom's boundaryContinuity, 16 Gauss
 * samples per span: between the solve's samples). trimDegrees: the largest angle between the two tangent planes at those
 * samples at least `cornerZone` (1 cm of plan) from the two tail corners, per stretch (wing-tip fillet, wall, crotch).
 * W factor 1 = today's K; 2 = every K span from the corner to the crotch split in two by exact knot insertion (the ring is
 * the same surface; the fill's W doubles over the notch chain).
 *
 * PREDICTIONS (A, before any run).
 *  P0 gap: 1e-12 or less (the edge column is the ring's, shared controls).
 *  P1 collocation, W x1 reproduces 13.6 (own corners there, one shared corner here) within a factor 1.5:
 *     max G1 outside cornerZone, fish deck 0.10, fish bottom 0.25, swallow deck 0.30, swallow bottom 0.77 deg, the maximum on
 *     the wall next to the crotch.
 *  P2 least squares, W x1: 1.5 to 4 times lower than P1's (a least squares on 12 samples per span beats interpolation
 *     between Greville points), none under 0.05 except the fish deck.
 *  P3 collocation, W x2: about 4 times lower than P1 (the wave goes with the span squared).
 *  P4 least squares, W x2: fish deck 0.01 to 0.03, fish bottom 0.02 to 0.08, swallow deck 0.03 to 0.15, swallow bottom
 *     0.05 to 0.25 deg. I expect the swallow to trip (70 %), the fish bottom to be borderline (40 % trip).
 *
 * FALSIFIER (from the note): any fill with trimDegrees over 0.05 deg outside cornerZone after W refinement to 2x
 * (least squares, W x2), any fold in the kept region (the fold gate, corner-zone normal flips reported, plan-wrong gated), or
 * a closed solid that does not build in OpenCascade. If the first trips on any of the four fills, development stops there:
 * nothing is tuned (no W x3, no other blend, no other column), and the numbers are reported. Stage 2 (wing interior and
 * walls against CONVERSION_BUDGET, the OpenCascade solid and its volume) runs only if Stage 1 holds on all four.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { NOTCH_TRIM_BUDGET } from './test-support/clean-budget';
import { foldsOf, study } from './test-support/clean-gates';
import { boardRunOf } from './test-support/clean-run';
import { edgeRead, notchFill, sharedCorner } from './test-support/notch-trim';
import type { Which } from './test-support/notch-trim';

const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const NAMES = JSON.parse(
  process.env.NOTCH_TRIM_BOARDS ?? '["fish-shortboard","swallow-shortboard"]',
) as string[];
const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));
const f = (x: number, d = 3): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));

study('notch trim, stage 1: the tangent plane along the notch edge', () => {
  for (const name of NAMES)
    it(`${name}: collocation and least squares at W x1 and x2`, () => {
      const lines: string[] = [];
      const say = (l: string): void => {
        lines.push(l);
        console.log(l);
      };
      const run = boardRunOf(name);
      const corner = sharedCorner(run);
      say(
        `\n## ${name}: shared corner s ${f(corner.s, 5)}; notch depth deck ${f(corner.depth.deck, 3)} bottom ${f(corner.depth.bottom, 3)} cm; blend ${3} depths`,
      );
      say(
        '| face | W x | column | W controls | gap max (cm) | G1 outside cornerZone: max (deg) | by stretch (max deg outside / anywhere) | column miss (cm): lsq / collocation / at Greville | folds |',
      );
      say('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
      const verdict: string[] = [];
      for (const which of ['deck', 'bottom'] as Which[])
        for (const wf of [1, 2] as const)
          for (const solve of ['collocation', 'lsq'] as const) {
            const nf = notchFill(run, which, corner, wf, solve);
            const rd = edgeRead(run, nf);
            const out = Math.max(...rd.map((r) => (Number.isNaN(r.out) ? 0 : r.out)));
            const gap = Math.max(...rd.map((r) => r.gap));
            const folds = solve === 'lsq' ? foldsOf(nf.F, run.half) : null;
            const c = nf.column;
            say(
              `| ${which} | ${wf} | ${solve} | ${nf.wControls} | ${e2(gap)} | ${e2(out)} | ${rd.map((r) => `${r.kind} ${e2(r.out)} at w ${f(r.outW, 4)} / ${e2(r.any)}`).join('; ')} | ${c === null ? '-' : `${e2(c.lsqMiss)} / ${e2(c.collocationMiss)} / ${e2(c.checkAtGreville)}`} | ${folds === null ? '-' : `gated ${folds.outside}, corner-zone normal flips ${folds.cornerFlips} (reported)`} |`,
            );
            if (folds !== null) say(folds.line);
            if (solve === 'lsq' && wf === 2)
              verdict.push(
                `${which}: ${e2(out)} deg ${out <= NOTCH_TRIM_BUDGET.trimDegrees ? 'holds' : 'TRIPS'} (gap ${e2(gap)} cm vs ${NOTCH_TRIM_BUDGET.trimGap}, folds gated ${folds?.outside})`,
              );
          }
      say(
        `VERDICT ${name} (least squares, W x2, trimDegrees ${NOTCH_TRIM_BUDGET.trimDegrees}): ${verdict.join(' | ')}`,
      );
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `notch-trim-${name}.md`), lines.join('\n') + '\n');
      expect(lines.length).toBeGreaterThan(0);
    }, 3_600_000);
});
