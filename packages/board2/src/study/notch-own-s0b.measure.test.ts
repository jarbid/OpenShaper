// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Stage S0b of docs/design/convert-decisions-1.md section B4: the nose side-seam G1 of 0.15 / 0.10 degrees on both notched
 * boards (clean-ends.md 13.6: "same on two tails and three blends, so not the notch; cause not found") against 3.4e-2 / 2.4e-2
 * on the Shortboard. Measurement only; nothing here changes a fill. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/notch-own-s0b.measure.test.ts
 *
 * WRITTEN BEFORE THE FIRST RUN (committed first).
 *
 * What is read. The plus side seam (the fill's w = 0 edge against the ring's foot row) near the NOSE corner, G1 outside
 * cornerZone (geom's boundaryContinuity, 16 Gauss samples per span), for shortboard, fish-shortboard, swallow-shortboard,
 * deck and bottom, in three settings: the default tail corner (the outline's last 45-degree point, no notch plan map), the
 * notched tail (own corner at -135 degrees, blend 3 notch depths: clean-ends 13.6's own-3), and the notched tail with the
 * nose's U refined more (FILL_REFINE nose 4 -> 8 -> 16, reach 3 cm, same plan, exact insertion). Where the maximum lies
 * (cm from the nose corner, x) and the profile by distance from the corner (bins 1-3, 3-6, 6-12, 12-25 cm).
 *
 * PREDICTIONS (A, before any run).
 *  P1 The cause is the board's nose, not the tail: the default-tail fill on fish and swallow has the same nose G1 as the
 *     notched one, within +-30 %, and both are 2 to 8 times the Shortboard's.
 *  P2 The cause is U resolution at the nose (the seam's tangent plane is collocated at Greville points, the wave goes with
 *     the span squared): doubling the nose refinement (4 -> 8) lowers the maximum by 2.5 to 5 times on fish and swallow.
 *  P3 The maximum lies within 3 cm of the nose corner on the fish and swallow (the nose strip is where the rail's band
 *     narrows), not along the body.
 *
 * FALSIFIERS. P1: default-tail nose G1 below 0.06 on either board (then the tail couples to the nose seam and the claim
 * "not the notch" is wrong). P2: the 4 -> 8 refinement lowers the maximum by less than 1.3 times (then it is not U
 * resolution at the nose; report the profile and stop: nothing is tuned and no other cause is searched for). A trip of
 * either is reported with its numbers; S1 to S4 do not depend on the outcome (the nose seam is gated separately from the notch).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { DEG, seamOf, study } from './test-support/clean-gates';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { footCorner, wingCorner } from './test-support/clean-notch';
import { boardRunOf } from './test-support/clean-run';
import type { BoardRun } from './test-support/clean-run';
import { surfacePoint } from '@openshaper/geom';

const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const NAMES = JSON.parse(
  process.env.NOTCH_OWN_S0B ?? '["shortboard","fish-shortboard","swallow-shortboard"]',
) as string[];
const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));
const f = (x: number, d = 3): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));
const FOOT = { deck: 1, bottom: 3 } as const;
const BINS = [1, 3, 6, 12, 25] as const;

/** The nose end of the plus side seam: max outside cornerZone and where, and the profile by distance bins. */
function noseRead(run: BoardRun, F: Heights): string {
  const S = seamOf(F, 'w=0 / ring +', 'v0', F.mid);
  let [best, bestAt, bestX] = [NaN, NaN, NaN];
  const bin = BINS.map(() => -1);
  for (let i = 0; i < S.profile.t.length; i++) {
    if (S.end[i] !== 0) continue;
    const a = S.profile.normalAngle[i]! * DEG;
    const d = S.dist[i]!;
    if (d >= CLEAN_BUDGET.cornerZone && !(a <= best)) {
      best = a;
      bestAt = d;
      bestX = surfacePoint(F.surface, S.profile.t[i]!, 0).x;
    }
    for (let b = 0; b < BINS.length; b++)
      if (d >= BINS[b]! && d < (BINS[b + 1] ?? Infinity)) bin[b] = Math.max(bin[b]!, a);
  }
  void run;
  return `nose + G1 outside cornerZone ${e2(best)} deg at ${f(bestAt, 2)} cm from the nose corner (x ${f(bestX, 2)}); bins ${BINS.map((lo, b) => `${lo}-${BINS[b + 1] ?? '+'} cm: ${bin[b]! < 0 ? '-' : e2(bin[b]!)}`).join(' / ')}`;
}

study('notch own corners, S0b: the nose side-seam G1', () => {
  it('shortboard, fish and swallow: default tail, notched tail, nose refinement', () => {
    const lines: string[] = [];
    const say = (l: string): void => {
      lines.push(l);
      console.log(l);
    };
    for (const name of NAMES) {
      const run = boardRunOf(name);
      const { band } = run;
      const O = run.rr.pb.O;
      const notched = name !== 'shortboard';
      const wc = notched ? wingCorner(O, run.rr.half) : null;
      say(`\n## ${name}: half outline ${f(run.half, 2)} cm; K ${run.rr.pb.K.count} controls`);
      const ks = [...new Set(Array.from(band.u.knots))].sort((a, b) => a - b);
      say(
        `ring K spans from the nose, first 8 (cm of outline): ${ks
          .slice(0, 9)
          .map((k, i) => (i === 0 ? '' : f((k - ks[i - 1]!) * run.half, 2)))
          .filter((x) => x !== '')
          .join(' ')}`,
      );
      for (const which of ['deck', 'bottom'] as const) {
        const settings: [string, () => Heights][] = [
          ['default tail', () => heightsOf(band, O, run.base(which))],
        ];
        if (notched) {
          const s = footCorner(band, FOOT[which], wc!.s0, wc!.s1, (-3 * Math.PI) / 4);
          const d =
            surfacePoint(band, 1, FOOT[which]).x - surfacePoint(band, s, FOOT[which]).x;
          for (const nose of [4, 8, 16])
            settings.push([
              `notched own-3, nose refine ${nose}`,
              () =>
                heightsOf(band, O, {
                  ...run.base(which),
                  tailCorner: s,
                  tailBlend: 3 * d,
                  refine: { factor: { nose, tail: 2 }, reach: 3 },
                }),
            ]);
        } else
          for (const nose of [8, 16])
            settings.push([
              `default tail, nose refine ${nose}`,
              () =>
                heightsOf(band, O, {
                  ...run.base(which),
                  refine: { factor: { nose, tail: 2 }, reach: 3 },
                }),
            ]);
        for (const [tag, build] of settings)
          try {
            say(`- ${which}, ${tag}: ${noseRead(run, build())}`);
          } catch (e) {
            say(`- ${which}, ${tag}: REFUSED ${e instanceof Error ? e.message : String(e)}`);
          }
      }
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'notch-own-s0b.md'), lines.join('\n') + '\n');
    expect(lines.length).toBeGreaterThan(0);
  }, 3_600_000);
});
