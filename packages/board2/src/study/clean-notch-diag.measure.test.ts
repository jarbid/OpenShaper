// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Diagnostics for clean-notch-fill.measure.test.ts: where along the notch edge the G1 angle peaks against the
 * knots of w, and the fill less the authored panel across y at some stations behind the crotch. Not a gate.
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_NOTCH='["fish-shortboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-notch-diag.measure.test.ts
 */
import { surfacePoint } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { OUT, DEG, emit, f, e2, seamsOf, study } from './test-support/clean-gates';
import { heightsOf } from './test-support/clean-heights';
import { footCorner, wingCorner } from './test-support/clean-notch';
import { boardRunOf } from './test-support/clean-run';

const NAMES = JSON.parse(process.env.CLEAN_NOTCH ?? '["fish-shortboard"]') as string[];
const K = Number(process.env.CLEAN_NOTCH_K ?? '3');
const FILE = 'notch-diag.txt';

study('notch diagnostics', () => {
  for (const name of NAMES)
    it(`${name}: the G1 profile along the notch edge, the fill across y`, () => {
      const run = boardRunOf(name);
      const { band } = run;
      const wc = wingCorner(run.rr.pb.O, run.rr.half);
      for (const which of ['deck', 'bottom'] as const) {
        const v = which === 'deck' ? 1 : 3;
        const s = footCorner(band, v, wc.s0, wc.s1, (-3 * Math.PI) / 4);
        const d = surfacePoint(band, 1, v).x - surfacePoint(band, s, v).x;
        const F = heightsOf(band, run.rr.pb.O, {
          ...run.base(which),
          tailCorner: s,
          tailBlend: K * d,
        });
        const S = seamsOf(F)[3]!;
        emit(
          FILE,
          `\n## ${name} ${which}: corner s ${f(s, 5)}, d ${f(d, 3)}, l ${f(K * d, 2)}; W ${F.surface.v.count} controls`,
        );
        const knots = Array.from(F.surface.v.knots).filter(
          (k, i, a) => k <= 0.5 && a.indexOf(k) === i,
        );
        emit(FILE, `W knots up to 1/2 (${knots.length}): ${knots.map((k) => f(k, 4)).join(' ')}`);
        const P = S.profile;
        const rows: string[] = [];
        for (let i = 0; i < P.t.length; i++) {
          const w = P.t[i]!;
          if (w > 0.5) continue;
          const q = surfacePoint(F.surface, F.sT, w);
          rows.push(`${f(w, 4)} (${f(q.x, 2)}, ${f(q.y, 2)}) ${e2(P.normalAngle[i]! * DEG)}`);
        }
        emit(
          FILE,
          `G1 along the tail seam, w <= 1/2 (w (x, y) deg), ${rows.length} samples:\n${rows.join('\n')}`,
        );
        const H = run.heightOf(which);
        // seeds over the fill's plus half, once; the nearest seed to a plan point, refined by a local scan
        const seeds: number[] = [];
        for (let i = 0; i <= 1500; i++)
          for (let j = 0; j <= 100; j++) {
            const uu = F.sN + ((F.sT - F.sN) * i) / 1500;
            const ww = (0.5 * j) / 100;
            const p = surfacePoint(F.surface, uu, ww);
            seeds.push(uu, ww, p.x, p.y, p.z);
          }
        for (const x of [8, 10.55, 12, 15, 20, 40]) {
          const line: string[] = [];
          for (const y of [0, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6]) {
            let best = Infinity;
            let at = 0;
            for (let k = 0; k < seeds.length; k += 5) {
              const dd = (seeds[k + 2]! - x) ** 2 + (seeds[k + 3]! - y) ** 2;
              if (dd < best) [best, at] = [dd, k];
            }
            // the seed's own error against the authored panel at the seed's plan point (no Newton: the seeds are 0.1 cm apart)
            const px = seeds[at + 2]!;
            const py = seeds[at + 3]!;
            line.push(`y ${y}: ${e2(seeds[at + 4]! - H(px, py))} (at ${f(px, 2)}, ${f(py, 2)})`);
          }
          emit(FILE, `${which} fill less the authored panel at x ${x}: ${line.join('; ')}`);
        }
      }
      expect(OUT === undefined || true).toBe(true);
    }, 1_800_000);
});
