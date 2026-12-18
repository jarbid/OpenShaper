// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Stage S4 (round n3) of docs/design/convert-decisions-1.md, B4: the wing interior and the walls of both notched boards
 * (fish-shortboard, swallow-shortboard) against `CONVERSION_BUDGET` (0.3 cm max, 0.1 cm p95). The fills are S3's final ones
 * (own corners, least squares, the K spans bisected by the seam angle, test-support/notch-own-bisect.ts). Run only if S3 held.
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm exec vitest run src/study/notch-own-s4.measure.test.ts
 *
 * Samples: each fill (deck, bottom) at u over the last 20 cm of outline before its tail edge (120 values, denser near the
 * edge), w in (0, 0.5) (199 values): about 24 000 points per fill. The deviation is the fill's height less the
 * reference's at the point's plan position, in cm (a vertical difference; on these slopes it bounds the normal distance
 * from above). Regions: WALLS = within 3 cm of outline of the tail edge (the notch's wing-tip fillet, wall and crotch
 * strips; the table also splits them by the ring's stretch kind at that w), WING = 3 to 20 cm from it. The ring's own
 * faces and the corner-zone strips (within `cornerZone` of a fill corner) are included in the samples (the corner zones
 * are not excluded here); the ring is not re-measured (its deviation both ways is the conversion report's).
 * Reference (convert-features.md owner call 2): the authored panel plus relief inside the stations' x range, today's mesh
 * rays (the 1/8 view mesh, `run.rays()`) outside it. These boards carry no enabled feature, so the relief is 0. Both
 * pure references are reported too: (a) the authored panel everywhere (outside the stations a quintic extrapolation), (b)
 * the rays everywhere (a plan point the mesh does not cover is counted as `off`, not read). On fish and swallow the first
 * station is at the crotch, so the whole wing and notch zone lies outside the stations' range and the gated reference is
 * the rays there. Folds: gated = plan-wrong plus normal flips outside the corner zones (`foldsOf`); corner-zone normal
 * flips are reported, not gated.
 *
 * WRITTEN BEFORE THE FIRST RUN (committed first).
 *
 * PREDICTIONS (A, from S1: ours less today's rays within 2.8e-2 (fish) and 2.3e-2 (swallow) on the ring only; R5b: the
 * extrapolated panel already misses 0.3 by up to 0.19 on these two):
 *  P1 against the call-2 reference (the rays here) every region of both fills is inside 0.3 max and 0.1 p95; the walls
 *     are the larger: max 0.02 to 0.15, p95 under 0.05; the wing interior max under 0.05.
 *  P2 against the authored panel everywhere (a), some region misses 0.3 (the extrapolation), as R5b found: reported only.
 *  P3 no gated fold; corner-zone normal flips reported (S1: 0).
 * FALSIFIER (stop at the first trip; report the numbers; tune nothing): any region (wing or walls, deck or bottom, either
 * board) over 0.3 max or 0.1 p95 against the call-2 reference, or a gated fold.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { surfacePoint } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { stats } from './test-support/boards';
import { CONVERSION_BUDGET } from './test-support/clean-budget';
import { stretchesOf } from './test-support/clean-ends';
import { foldsOf, study } from './test-support/clean-gates';
import { boardRunOf } from './test-support/clean-run';
import { bisectTail } from './test-support/notch-own-bisect';
import type { Which } from './test-support/notch-trim';

const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const NAMES = JSON.parse(
  process.env.NOTCH_OWN_BOARDS ?? '["swallow-shortboard","fish-shortboard"]',
) as string[];
const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));
const f = (x: number, d = 3): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));
const WINDOW_CM = 20;
const WALL_CM = 3;
const NU = 120;
const NW = 199;

interface Acc {
  readonly a: number[];
  readonly b: number[];
  readonly c: number[];
  off: number;
}
const acc = (): Acc => ({ a: [], b: [], c: [], off: 0 });
const row = (name: string, x: Acc): string => {
  const [sa, sb, sc] = [stats(x.a), stats(x.b), stats(x.c)];
  const ok =
    sc.max <= CONVERSION_BUDGET.maxDeviation && sc.p95 <= CONVERSION_BUDGET.typicalDeviation;
  return `| ${name} | ${sc.n} | ${f(sc.max, 4)} | ${f(sc.p95, 4)} | ${ok ? 'met' : 'NOT met'} | ${f(sa.max, 4)} / ${f(sa.p95, 4)} | ${f(sb.max, 4)} / ${f(sb.p95, 4)} (${x.off} off) |`;
};

study('notch own corners, S4: the wing interior and walls against CONVERSION_BUDGET', () => {
  for (const name of NAMES)
    it(`${name}: wing and walls, deck and bottom`, () => {
      const lines: string[] = [];
      const say = (l: string): void => {
        lines.push(l);
        console.log(l);
      };
      const run0 = boardRunOf(name);
      const B = bisectTail(run0);
      const run = B.run;
      const st = stretchesOf(run.rr.half);
      const xs = run.board.stations.map((s) => s.x);
      const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
      const R = run.rays();
      say(
        `\n## ${name}: stations x ${f(x0, 2)} to ${f(x1, 2)}; rays ${R.caster === null ? `NOT BUILT (${R.error})` : `built in ${f(R.ms, 0)} ms`}; S3 met ${B.met}, W controls ${B.deck.wControls}`,
      );
      say(
        '| region | n | call-2: max (cm) | p95 (cm) | CONVERSION_BUDGET | authored panel: max / p95 | rays: max / p95 |',
      );
      say('| --- | --- | --- | --- | --- | --- | --- |');
      let tripped = false;
      for (const which of ['deck', 'bottom'] as Which[]) {
        const nf = which === 'deck' ? B.deck : B.bottom;
        const F = nf.F;
        const aT = 1 - F.sT;
        const regions = new Map<string, Acc>(
          ['walls', 'wing', 'walls: corner', 'walls: wall', 'walls: crotch'].map((k) => [k, acc()]),
        );
        let signedMax = { v: 0, at: '' };
        for (let i = 0; i < NU; i++) {
          // denser near the tail edge: u = sT - WINDOW * (i / NU)^2
          const d = WINDOW_CM * (i / (NU - 1)) ** 2;
          const u = F.sT - d / run.half;
          const region = d <= WALL_CM ? 'walls' : 'wing';
          for (let j = 1; j <= NW; j++) {
            const w = (0.5 * j) / (NW + 1);
            const p = surfacePoint(F.surface, u, w);
            const kind =
              st.find((x) => F.sT + 2 * aT * w >= x.s0 && F.sT + 2 * aT * w <= x.s1)?.kind ??
              'rail';
            const auth = run.sec.height(which, p.x, Math.abs(p.y));
            const ray = R.caster?.(p.x, Math.abs(p.y)) ?? null;
            const rz = ray === null ? null : which === 'deck' ? ray.top : ray.bottom;
            const inside = p.x >= x0 && p.x <= x1;
            const put = (a: Acc): void => {
              a.a.push(Math.abs(p.z - auth));
              if (rz === null) a.off++;
              else a.b.push(Math.abs(p.z - rz));
              const c = inside ? Math.abs(p.z - auth) : rz === null ? NaN : Math.abs(p.z - rz);
              a.c.push(c);
            };
            put(regions.get(region)!);
            if (region === 'walls' && ['corner', 'wall', 'crotch'].includes(kind))
              put(regions.get(`walls: ${kind}`)!);
            const sd = rz === null ? NaN : p.z - rz;
            if (Math.abs(sd) > Math.abs(signedMax.v))
              signedMax = {
                v: sd,
                at: `x ${f(p.x, 2)} y ${f(p.y, 2)} (u ${f(u, 4)}, w ${f(w, 4)})`,
              };
          }
        }
        for (const [k, a] of regions) {
          if (a.a.length === 0) continue;
          say(row(`${which} ${k}`, a));
          if (!k.includes(':')) {
            const sc = stats(a.c);
            if (
              sc.max > CONVERSION_BUDGET.maxDeviation ||
              sc.p95 > CONVERSION_BUDGET.typicalDeviation
            )
              tripped = true;
            if (sc.far > 0) say(`  (${sc.far} samples had no reference and are not read)`);
          }
        }
        const folds = foldsOf(F, run.half);
        if (folds.outside > 0 || folds.cornerPlanWrong > 0) tripped = true;
        say(
          `${which}: largest signed (ours less rays) ${e2(signedMax.v)} at ${signedMax.at}; folds gated ${folds.outside} (corner-zone plan-wrong ${folds.cornerPlanWrong}), corner-zone normal flips ${folds.cornerFlips} (reported, not gated)`,
        );
      }
      say(`VERDICT ${name}: ${tripped ? 'TRIPS (see above)' : 'holds'}`);
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `notch-own-s4-${name}.md`), lines.join('\n') + '\n');
      expect(lines.length).toBeGreaterThan(0);
    }, 3_600_000);
});
