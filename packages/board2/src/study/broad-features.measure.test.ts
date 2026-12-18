// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rung R6-lite of docs/design/convert-features.md (section 6): do the BROAD bottom features stay cheap when carried by the
 * bottom's own grid? A study, run on demand, one case set at a time:
 *
 *   COMPILE_STUDY=1 CLEAN_SOURCE=native CONVERT_FEATURES=1 COMPILE_OUT=<dir> [BROAD_CASES='["fish-concave",...]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/broad-features.measure.test.ts
 *
 * ===== Prediction and falsifier (written before the first run) =====
 * What: the SAME method as R1 (test-support/convert-features.ts, now test-support/broad-features.ts): the bottom net is
 * B + sum_k diag(a_k) H_k on the fill's knots; H_k through geom's `fitFill` (4 x 4 Gauss points, values only) with
 * homogeneous tie rows (the first three W rows at each foot zero for a concave; none for the vee, whose term is nonzero at
 * the foot, so its tuck lift Psi is NOT built here and the foot rows are the fit's free rows); a_k through `depthColumns`.
 * Features, from the fixtures: fish, concave `single` 0.35 deep, x 40 to 140; swallow, vee 0.2 deep over x 60 to 170
 * (stringerRadius 0.3) and concave `double` 0.3 deep over x 80 to 140 (centre 0.4, width 0.3). The fish and swallow rings
 * and fills are built on the current study route (CONVERT_FEATURES=1, the feature-free section, as R1 read the asymmetric
 * board); the fish and swallow fills are 90 x 75 and 130 x 25 controls (U x W, both sides; printed by a probe run).
 * The ladder per case: the plain base grid; then plain W refinement to 2x and 3x of the base spans (only if it misses);
 * then, for the three single features, `fitFill`'s own refinement loop (cap 3, window all) as a separate row.
 * The oracle is the authored panel plus the engine's `compileRelief` of the case's features. A feature PASSES when, on
 * the TERM alone (S - B put back on the panel, so the base fill's own miss is not charged to it):
 *   (1) gate: |term - relief| <= min(0.1 peak, 0.03 cm) over its support (FEATURE_GATE);
 *   (2) away from every curvature-jump line (zone = 2 local W spans): |c - c_ref| <= 0.5 /cm and the slope angle <= 1 deg;
 *   (3) inside the zones: slope angle <= 7 deg and the height wiggle <= 0.05 mm (CHANNEL_CRITERION, unchanged);
 *   (4) normal flips no more than the closed form's, at 0.014 cm across, 0 wrong-sense normals (NOT foldScan's count);
 *   (5) for a concave, the zero rows do not reach the feature (Greville of row 2 inside its near edge).
 * The total (S against the closed form) is reported beside it. Jump lines: the concave's edges at u = c +- width (the
 * bump is C1 there, curvature step 8 depth / (width w)^2), the vee's blend at u = r (step depth / (r (1 - r/2) w^2)).
 * Prediction (A, from the closed forms' size and the base spans; all of them small):
 *   - the closed forms are gentle: peak |c_ref| about 1e-2 /cm (fish), 2e-2 to 6e-2 (double), 2e-3 (vee); slopes under 3 deg.
 *   - ALL FOUR PASS ON THE PLAIN BASE GRID, with 0 extra controls (fish 90 x 75 = 6750, swallow 130 x 25 = 3250). Nothing
 *     is refined, so the stated count for each is the base's and the extra controls per cm of feature width are 0.
 *   - term gate (limit 0.03, 0.02 for the vee): fish concave under 2e-3; vee under 5e-3 (the free foot rows, spans of 2 cm
 *     and a blend of 2.6e-4 height); double concave 5e-3 to 1.5e-2 (a curvature step J = 0.055 /cm at each edge on 2 cm
 *     spans: J h^2 / 24 = 9e-3); both together about the sum of the two on their own supports.
 *   - curvature miss on the term, away from the edges: under 0.02 /cm (fish 2e-3, vee 1e-3, double up to 1e-2 beside the
 *     edges), limit 0.5; slope under 0.3 deg; zone slope under 1 deg; zone height under 0.1 mm for the double concave on
 *     the 2 cm spans (J h^2 / 24 = 0.09 mm), under 0.02 mm for the others, limit 0.05 mm: THE DOUBLE CONCAVE'S ZONE HEIGHT
 *     IS THE ONE ITEM I EXPECT TO COME NEAR OR OVER ITS LIMIT.
 *   - flips 0 against the closed form's 0, wrong-sense 0 (slopes under 3 degrees); zero rows inside the near edge (the
 *     concave edges lie 0.3 w = 6 cm from the outline; the third W row is within 3 spans of 0.6 to 2 cm: at the swallow's
 *     2 cm spans it may reach about 4 to 6 cm, near the edge: the one other doubt).
 *   - run time: fit 5 to 15 s per feature on these grids, the criterion 20 to 40 s per column read.
 * Falsifier (the run STOPS and reports; nothing is tuned): any feature misses (1) to (5) on the plain base grid; or it
 * needs W beyond 3x of the base (then owner call 4 as for R1); or the loop refines to more than 3x. A miss on the base grid
 * that W 2x or 3x clears is a trip of the prediction, not of the rung: the first count at which it passes is the answer.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BottomFeature } from '../types';
import { CHANNEL_CRITERION as K } from './test-support/clean-budget';
import { fitBroad, measureBroad } from './test-support/broad-features';
import type { BroadFit, BroadOptions, BroadRead } from './test-support/broad-features';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { FEATURES_STUDY } from './test-support/clean-native';
import { boardRunOf } from './test-support/clean-run';
import type { BoardRun } from './test-support/clean-run';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const OUT = process.env.COMPILE_OUT;
const env = (n: string, d: string): string => process.env[n] ?? d;

function emit(file: string, text: string): void {
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, file), text + '\n', { flag: 'a' });
  } else console.log(text);
}

interface Case {
  readonly name: string;
  readonly board: string;
  readonly pick: (f: BottomFeature) => boolean;
}

const CASES: readonly Case[] = [
  { name: 'fish-concave', board: 'fish', pick: (f) => f.kind === 'concave' },
  { name: 'swallow-vee', board: 'swallow', pick: (f) => f.kind === 'vee' },
  { name: 'swallow-double', board: 'swallow', pick: (f) => f.kind === 'concave' },
  { name: 'swallow-both', board: 'swallow', pick: () => true },
];

const e2 = (v: number): string => v.toExponential(2);

/** Whether a read passes the pre-registered items (1) to (5), on the term alone. */
function verdictOf(r: BroadRead): { pass: boolean; misses: string[] } {
  const misses: string[] = [];
  for (const f of r.features)
    if (f.gateTerm > f.gateLimit)
      misses.push(`(1) ${f.kind} gate ${e2(f.gateTerm)} > ${f.gateLimit} at ${f.gateTermAt}`);
  const t = r.term;
  if (t.awayCOver > 0)
    misses.push(
      `(2) away curvature ${t.awayC.toFixed(3)} > ${K.awayCurvature} (${t.awayCOver} columns)`,
    );
  if (t.awayAngleOver > 0)
    misses.push(
      `(2) away slope ${t.awayAngle.toFixed(2)} > ${K.awaySlopeDegrees} (${t.awayAngleOver} columns)`,
    );
  if (t.zoneAngleOver > 0)
    misses.push(
      `(3) zone slope ${t.zoneAngle.toFixed(2)} > ${K.zoneSlopeDegrees} (${t.zoneAngleOver} columns)`,
    );
  if (t.zoneHeightOver > 0)
    misses.push(
      `(3) zone height ${t.zoneHeightMm.toFixed(3)} mm > ${10 * K.zoneHeightCm} (${t.zoneHeightOver} columns)`,
    );
  if (r.flips.conv > r.flips.orig || r.flips.colsMore > 0 || r.flips.wrong > 0)
    misses.push(`(4) flips ${r.flips.conv} against ${r.flips.orig}, wrong-sense ${r.flips.wrong}`);
  if (r.zeroReach > 0)
    misses.push(`(5) zero rows reach the feature by ${r.zeroReach.toFixed(3)} cm`);
  return { pass: misses.length === 0, misses };
}

function linesOf(
  tag: string,
  fit: BroadFit,
  r: BroadRead,
  base: { u: number; w: number },
): string[] {
  const v = verdictOf(r);
  const n = r.controls.u * r.controls.w;
  const n0 = base.u * base.w;
  const L = [
    `### ${tag}`,
    '',
    ...fit.log.map((l) => `- ${l}`),
    '',
    '| quantity | value | tag |',
    '| --- | ---: | --- |',
    `| controls U x W / base | ${r.controls.u} x ${r.controls.w} = ${n} / ${base.u} x ${base.w} = ${n0} (+${n - n0}; W ${(r.controls.w / base.w).toFixed(2)}x, U ${(r.controls.u / base.u).toFixed(2)}x) | M |`,
    `| run time: fit ${(fit.ms / 1000).toFixed(1)} s (${fit.passes} passes), criterion ${(r.msJudge / 1000).toFixed(1)} s | | M |`,
    `| local W span at the jump lines (cm of y), min / max | ${r.spans.min.toFixed(3)} / ${r.spans.max.toFixed(3)} | M |`,
    `| closed form: peak |c_ref| (relief only, /cm) | ${r.cRefPeak.toFixed(4)} | M |`,
  ];
  for (const f of r.features)
    L.push(
      `| ${f.kind}: gate on the term / limit; total / B alone against the panel (cm) | ${e2(f.gateTerm)} / ${f.gateLimit}: ${f.gateTerm <= f.gateLimit ? 'MET' : 'NOT MET'} (at ${f.gateTermAt}); ${e2(f.gateTotal)} / ${e2(f.baseAlone)} | M |`,
      `| ${f.kind}: found peak |S - B| against authored ${f.peak} / law fit error (peak 1) | ${f.found.toFixed(4)} (${(f.found - f.peak).toExponential(2)}) / ${e2(f.lawFit)} | M |`,
      `| ${f.kind}: extent across at x ${f.xPeak.toFixed(1)} (cm, both sides) / W controls across it | ${f.extent.toFixed(1)} / ${f.wControlsAcross} (${(f.wControlsAcross / f.extent).toFixed(2)} per cm) | M |`,
    );
  const row = (name: string, t: BroadRead['term']): string =>
    `| ${name} | away c ${t.awayC.toFixed(4)} /cm (x ${t.awayCX.toFixed(1)}; ${t.awayCOver} over), away slope ${t.awayAngle.toFixed(3)} deg (${t.awayAngleOver} over), zone slope ${t.zoneAngle.toFixed(3)} deg (${t.zoneAngleOver} over), zone height ${t.zoneHeightMm.toFixed(4)} mm (${t.zoneHeightOver} over), lobe ${t.lobe.toFixed(4)} /cm, B alone vs panel ${t.baseC.toFixed(4)} /cm (x ${t.baseCX.toFixed(1)}), zone half-width up to ${t.zoneHalfMax.toFixed(2)} cm, stray jumps ${t.strayJumps}, widest sample gap ${t.maxGap.toFixed(4)} cm | M |`;
  L.push(
    row('criterion on the TERM (limits 0.5 /cm, 1 deg, 7 deg, 0.05 mm)', r.term),
    row('criterion on the TOTAL (base fill included)', r.total),
    `| flips at about 0.014 cm across: converted ${r.flips.conv}, closed form ${r.flips.orig} (${r.flips.pairs} pairs; columns with more ${r.flips.colsMore}); wrong-sense ${r.flips.wrong} | | M |`,
    `| zero rows: Greville of row 2 less the near edge (cm, negative: inside) | ${Number.isFinite(r.zeroReach) ? r.zeroReach.toFixed(3) : 'n/a (vee: no zero rows)'} | M |`,
    '',
    `Verdict: ${v.pass ? 'PASS' : 'MISS: ' + v.misses.join('; ')}`,
    '',
  );
  return L;
}

study("rung R6-lite: broad bottom features on the bottom's own grid", () => {
  it('fish concave, swallow vee, double concave, both', () => {
    expect(FEATURES_STUDY, 'run with CONVERT_FEATURES=1').toBe(true);
    const T0 = performance.now();
    const names = JSON.parse(
      env('BROAD_CASES', JSON.stringify(CASES.map((c) => c.name))),
    ) as string[];
    const loop = env('BROAD_LOOP', '1') === '1';
    const runs = new Map<string, { run: BoardRun; base: Heights }>();
    const trips: string[] = [];
    const o = (wFactor: number, refine: boolean): BroadOptions => ({
      wFactor,
      refine,
      cap: 3,
      q: Number(env('CONVERT_Q', '4')),
      pad: Number(env('CONVERT_PAD', '8')),
      zeroRows: 3,
    });
    for (const c of CASES.filter((x) => names.includes(x.name))) {
      let got = runs.get(c.board);
      if (got === undefined) {
        const run = boardRunOf(c.board);
        got = { run, base: heightsOf(run.band, run.rr.pb.O, run.base('bottom')) };
        runs.set(c.board, got);
      }
      const { run, base } = got;
      const features = run.board.features.filter((f) => f.enabled && c.pick(f));
      const b0 = { u: base.surface.u.count, w: base.surface.v.count };
      emit(
        'broad.md',
        `## ${c.name}: ${c.board}, base bottom ${b0.u} x ${b0.w} = ${b0.u * b0.w} controls; features ${features.map((f) => f.kind).join(' + ')}\n`,
      );
      let first: string | null = null;
      for (const f of [1, 2, 3]) {
        const fit = fitBroad(base, run.rr.pb.O, features, run.sec.width, o(f, false));
        const r = measureBroad(run, fit, features);
        emit('broad.md', linesOf(`${c.name}, plain W x${f}`, fit, r, b0).join('\n'));
        if (verdictOf(r).pass) {
          first = `W x${f}: ${r.controls.u} x ${r.controls.w} = ${r.controls.u * r.controls.w} controls`;
          break;
        }
        if (f === 1) trips.push(`${c.name}: base grid misses: ${verdictOf(r).misses.join('; ')}`);
      }
      if (first === null) trips.push(`${c.name}: no pass up to W x3`);
      emit('broad.md', `${c.name}: first pass at ${first ?? 'none up to W x3'}\n`);
      if (loop && features.length === 1) {
        const fit = fitBroad(base, run.rr.pb.O, features, run.sec.width, o(1, true));
        const r = measureBroad(run, fit, features);
        emit('broad.md', linesOf(`${c.name}, fitFill loop (cap 3)`, fit, r, b0).join('\n'));
      }
    }
    emit(
      'broad.md',
      `trips: ${trips.length === 0 ? 'none' : '\n- ' + trips.join('\n- ')}\n\ntotal ${((performance.now() - T0) / 1000).toFixed(0)} s`,
    );
  }, 7_200_000);
});
