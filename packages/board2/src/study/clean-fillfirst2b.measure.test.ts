// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rung 2b-1 (docs/design/clean-ends-spec.md 10.2, 10.4, 10.6; rounds/j): row 0', the bottom fill, the end-span rule E2.
 * Pinned as 2a (R1 pins: native, step 0.1, spacing 0.05, k 'rail', minData 2, FILL_BLEND 6; grown ring CLEAN_GROW=1; Funboard;
 * tail window 10 cm). Predictions below are written BEFORE the first run (A = argued from code and the 2a numbers).
 *
 * ROW 0' = B4. PREDICTION (A, spec 10.4). The study's rays are board2's trim mesh, whose rail is TODAY's (`lawsFromKeys` over the
 * raw rail keys with the engine's limiter, `clean-run.ts` raysOf), while the clean fill's data are the panel and its foot is the
 * clean ring's yielded band (deck) or tuck (bottom). So at every row-0 maximum of rounds/i/row0 (tail strip x 0.423 deck / 0.548
 * bottom; the last station x 226.06, +2.15e-2 deck / -2.19e-2 bottom; the nose strip x 227.6, y 3.4 to 6.8) and at EVERY plan point
 * of the fill with |rays - panel| above curveFit (0.005): the plan distance d to the outline lies between today's band edge b_T and
 * the clean foot b_C (deck: band, bottom: tuck), within the dense outline's spacing 0.05 cm: min(b_C, b_T) - 0.05 <= d <=
 * max(b_C, b_T) + 0.05. At the nose I expect b_C < b_T (the clean foot outboard of today's band edge: the yield narrows the width
 * where the plan turns). FALSIFIER: (1) one point with |gap| > curveFit and d outside that interval, above all d > b_T + 0.05
 * (the gap sits in panel data, where both rules equal the station); (2) at the nose-strip maximum b_C >= b_T (equal or wider
 * clean foot: no rail difference can explain 2.9e-2). Then the nose gap has another cause (strip data, the panel grid): look
 * before choosing option (A) or (B) of 10.4, which are the owner's anyway.
 *
 * B1 (bottom fill, 2a's loop, `which: 'bottom'`, tuck for band_end). PREDICTION: at the last pass the residual at x <= 10 outside
 * refused spans and outside the owner-reserved features (the stringer vee: the W span that touches the stringer; the 0.15 cm
 * tuck-foot strip) is within curveFit, at most 3e-3 (the deck's was 2.0e-3); no refusal at x >= 0.9525 (the authored range);
 * the reserved features' residuals are printed with places (the vee about 1e-2, the strip about 7e-3, A). FALSIFIER: a pair above
 * curveFit outside refused and reserved at the last pass, or a refusal inside the authored range (A1 false or F1).
 *
 * B2 (rule E2, spec 10.2; marks the end u-spans when E2 = band_end |sigma_fill - s_target| > endThickness / 2 = 0.015; s_target =
 * the target's secant over band_end from two heights, along -n in plan; the guard: once E2 and curveFit are met in every pair of
 * an end column that column is never split in u again, a later mark from an interior residual goes to W if r_w dominates, else
 * is reported). PREDICTION: E2 met (<= 0.015 outside cornerZone) at the last pass at both fills' tail end spans; no extra split
 * on the deck (U 66 -> 69 as 2a: its E2 at foot x 0.32 is about 0.130 x 0.107 = 1.4e-2, 7 % under the allocation: tight); at
 * most 2 extra U splits on the bottom (its tuck 0.050 is 2.6 times thinner than the band: I expect 0). The Markov indicator
 * 18 delta / h is printed beside the pointwise edge slope. FALSIFIER: E2 > 0.015 anywhere outside cornerZone at the stop; more
 * than 2 extra splits on the bottom or any on the deck; the F9 signature (E2 rising on a pass that follows a split of the end span
 * while the end column's height residual falls): STOP, the weight floor (d) is a design question, not a tuning.
 *
 * B3 (thickness, deck fill less bottom fill, plan lines x = 0.5 / 1 / 2 / 3, against the target: the panels' difference inside the
 * authored range x >= 0.9525, today's rays as a GATE only in the strip x < 0.9525). PREDICTION: within 0.03 at the four x, at
 * most 1.2e-2 (the deck's E6 against the gate was 9.3e-3 at x 0.5; the bottom's panel gap to the rays is 1.7e-3). FALSIFIER: any
 * of the four above 0.03: STOP, report, do not tune.
 *
 * B5: flag off: sha256 of the clean-hash dump equals 9da3f92116c4e75b6eef76493d9a1b707cf70ee30c3db28d88b7f21c8272ce93 before and
 * after (no default path is changed; the additive options of fitFill and gapRead are off by default).
 *
 *   COMPILE_STUDY=1 CLEAN_SOURCE=native CLEAN_GROW=1 COMPILE_OUT=<dir> FF2B_PART=row0p \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-fillfirst2b.measure.test.ts
 */
import { it } from 'vitest';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { e2, emit, f, study } from './test-support/clean-gates';
import { heightsOf } from './test-support/clean-heights';
import { heightOver } from './test-support/clean-gates-authored';
import { boardRunOf, widthAt } from './test-support/clean-run';
import { fitFill } from './test-support/clean-fillfirst2';
import { endRuleOf } from './test-support/clean-fillfirst2-e2';
import {
  authoredPointsOf,
  outlineOf,
  reservedOf,
  ringRails,
  todayRails,
} from './test-support/clean-fillfirst2-rail';
import type { Rails } from './test-support/clean-fillfirst2-rail';
import { gapRead, raysAt, stationRange } from './test-support/clean-fillfirst2-rows';
import type { Which } from './test-support/clean-fillfirst2-rows';

const NAMES = JSON.parse(process.env.FF2B_BOARDS ?? '["funboard"]') as string[];
const PART = process.env.FF2B_PART ?? 'row0p';
/** The slack of the interval test: the dense outline's spacing (cm). */
const SLACK = 0.05;

study(`fill-first 2b-1, part ${PART}`, () => {
  if (PART === 'row0p')
    for (const name of NAMES)
      it(`${name}: row 0', the gap against the two rails`, () => {
        const run = boardRunOf(name);
        const [x0, x1] = stationRange(run);
        const [near, clean, today] = [outlineOf(run), ringRails(run), todayRails(run)];
        const bins: [string, number, number][] = [
          ['tail strip', -Infinity, x0],
          ['tail range 1 cm', x0, x0 + 1],
          ['tail range 1-3 cm', x0 + 1, x0 + 3],
          ['nose range 3-1 cm', x1 - 3, x1 - 1],
          ['nose range 1 cm', x1 - 1, x1],
          ['nose strip', x1, Infinity],
        ];
        const binOf = (x: number): number => bins.findIndex(([, lo, hi]) => x >= lo && x < hi);
        const out = (l: string): void => emit('row0p.txt', l);
        out(`# ${name}: row 0', stations x ${f(x0, 4)} to ${f(x1, 4)}; interval slack ${SLACK} cm`);
        const verdict: string[] = [];
        for (const which of ['deck', 'bottom'] as Which[]) {
          const F0 = heightsOf(run.band, run.rr.pb.O, {
            ...run.base(which),
            ties: 'g0',
            refine: 'off',
          });
          const edge = (r: Rails): number => (which === 'deck' ? r.band : r.tuck);
          const rowOf = (x: number, y: number) => {
            const n = near(x, y);
            const [bT, bC] = [edge(today(n.ox, n.oy)), edge(clean(n.ox, n.oy))];
            const [lo, hi] = [Math.min(bT, bC) - SLACK, Math.max(bT, bC) + SLACK];
            const cls = n.d < lo ? 'outboard' : n.d > hi ? 'inboard' : 'between';
            return { n, bT, bC, cls };
          };
          type Acc = {
            n: number;
            between: number;
            inboard: number;
            outboard: number;
            worst: string;
          };
          const acc: Acc[] = bins.map(() => ({
            n: 0,
            between: 0,
            inboard: 0,
            outboard: 0,
            worst: '',
          }));
          const worstIn = bins.map(() => 0);
          const reach = bins.map(() => 0);
          const { reads } = gapRead(run, F0, which, 1500, (x, y, g) => {
            if (!(Math.abs(g) > CLEAN_BUDGET.curveFit)) return;
            const k = binOf(x);
            const [r, a] = [rowOf(x, y), acc[k]!];
            a.n++;
            reach[k] = Math.max(reach[k]!, r.n.d - r.bC);
            a[r.cls as 'between' | 'inboard' | 'outboard']++;
            if (r.cls !== 'between' && Math.abs(g) > worstIn[k]!) {
              worstIn[k] = Math.abs(g);
              a.worst = `${r.cls}: gap ${e2(g)} at x ${f(x, 3)}, y ${f(y, 3)}, d ${f(r.n.d, 3)} vs today ${f(r.bT, 3)} / clean ${f(r.bC, 3)}`;
            }
          });
          reads.forEach((rd, k) => {
            const a = acc[k]!;
            const r = Number.isNaN(rd.x) ? null : rowOf(rd.x, rd.y);
            out(
              `${which} ${rd.name}: max |rays - panel| ${e2(rd.max)} (signed ${e2(rd.signed)}) at x ${f(rd.x, 3)}, y ${f(rd.y, 3)}` +
                (r === null
                  ? ''
                  : `; d to outline ${f(r.n.d, 3)} (outline point x ${f(r.n.ox, 3)}, y ${f(r.n.oy, 3)}); today ${which === 'deck' ? 'band' : 'tuck'} ${f(r.bT, 3)} (other ${f(which === 'deck' ? today(r.n.ox, r.n.oy).tuck : today(r.n.ox, r.n.oy).band, 3)}); clean ${which === 'deck' ? 'band' : 'tuck'} ${f(r.bC, 3)} (other ${f(which === 'deck' ? clean(r.n.ox, r.n.oy).tuck : clean(r.n.ox, r.n.oy).band, 3)}); ${r.cls}`),
            );
            out(
              `  points above curveFit ${a.n}: between ${a.between}, inboard of both ${a.inboard}, outboard of both ${a.outboard}${a.worst === '' ? '' : '; worst outside: ' + a.worst}; the gap exceeds curveFit up to ${f(reach[k]!, 3)} cm inboard of the clean foot`,
            );
            const nose = bins[k]![0] === 'nose strip' && r !== null;
            if (nose && !(r.bC < r.bT))
              verdict.push(
                `${which}: nose-strip maximum has b_C ${f(r.bC, 3)} >= b_T ${f(r.bT, 3)}`,
              );
            if (a.inboard + a.outboard > 0)
              verdict.push(
                `${which} ${bins[k]![0]}: ${a.inboard + a.outboard} of ${a.n} points outside the interval`,
              );
          });
        }
        out(
          `B4 ${verdict.length === 0 ? "PREDICTION HOLDS: every |rays - panel| above curveFit lies between today's band edge and the clean foot" : 'FALSIFIED: ' + verdict.join('; ')}`,
        );
      }, 900_000);

  if (PART === 'thick')
    for (const name of NAMES)
      it(`${name}: B3, the thickness of the two fills at the tail`, () => {
        const run = boardRunOf(name);
        const [x0] = stationRange(run);
        const near = outlineOf(run);
        const E2ON = process.env.FF2B_E2 !== '0';
        const out = (l: string): void => emit(`thick${E2ON ? '-e2' : ''}.txt`, l);
        const at: Record<Which, (x: number, y: number) => number | null> = {
          deck: () => null,
          bottom: () => null,
        };
        for (const which of ['deck', 'bottom'] as Which[]) {
          const F0 = heightsOf(run.band, run.rr.pb.O, {
            ...run.base(which),
            ties: 'g0',
            refine: 'off',
          });
          const panel = run.heightOf(which);
          const res = fitFill(
            F0,
            {
              data: panel,
              points: authoredPointsOf(run),
              ...(E2ON
                ? {
                    end: endRuleOf(
                      panel,
                      (x, y) => near(x, y).d,
                      CLEAN_BUDGET.endThickness / 2,
                      CLEAN_BUDGET.cornerZone,
                    ),
                  }
                : {}),
              reserved: reservedOf(run, which, 10),
            },
            () => undefined,
          );
          at[which] = heightOver(res.net, [F0.sN, F0.sT, 0, 0.5]);
          const last = res.passes[res.passes.length - 1]!;
          out(
            `# ${which}: E2 ${E2ON ? 'on' : 'off'}, ${res.passes.length} passes, U ${res.nu0} -> ${res.net.u.count}, stop ${res.stop}, residual at x <= 10 outside refused and reserved ${e2(last.outside)}, tail E2 ${last.ends === null ? 'n/a' : e2(last.ends.tail.e2)}`,
          );
        }
        const target = (x: number, y: number): number | null => {
          if (x >= x0) return run.heightOf('deck')(x, y) - run.heightOf('bottom')(x, y);
          const [a, b] = [raysAt(run, 'deck', x, y), raysAt(run, 'bottom', x, y)];
          return a === null || b === null ? null : a - b;
        };
        const verdict: string[] = [];
        for (const x of [0.5, 1, 2, 3]) {
          let [worst, wy, n] = [0, NaN, 0];
          for (let k = 0; k <= 60; k++) {
            const y = ((widthAt(run.rr.half.dense, x) - 0.1) * k) / 60;
            const [zd, zb, t] = [at.deck(x, y), at.bottom(x, y), target(x, y)];
            if (zd === null || zb === null || t === null) continue;
            n++;
            if (Math.abs(zd - zb - t) > Math.abs(worst)) [worst, wy] = [zd - zb - t, y];
          }
          out(
            `thickness at tail x ${x} (${x >= x0 ? 'target: the panels' : 'target: the rays, a gate'}): fill less target ${e2(worst)} at y ${f(wy, 2)} over ${n} points, budget 0.03, predicted at most 1.2e-2`,
          );
          if (!(Math.abs(worst) <= CLEAN_BUDGET.endThickness)) verdict.push(`x ${x}: ${e2(worst)}`);
        }
        out(`B3 ${verdict.length === 0 ? 'MET' : 'NOT MET: ' + verdict.join('; ')}`);
      }, 900_000);
});
