// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Round A, T4 and T5: the fills' tail rows read against the authored panels AND today's 1/8 view mesh
 * (its rays), for the arm the environment sets (CLEAN_GROW=1, CLEAN_CARRY=sigD,sigB: the slope laws carried
 * over from today's K by exact knot insertion while every other law is refit on the grown K). Per board:
 * the ring's K, the slope laws' held-out errors, the fold scan of each fill, and at x 0.5 / 1 / 2 / 3 from
 * the tail tip (61 points across, inside both fills) the deck fill less the authored deck and less the
 * rays' top, the bottom likewise, and the thickness against both. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_GROW=1 [CLEAN_CARRY=sigD,sigB]] [TAIL_BOARDS='["funboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-steps-tail.measure.test.ts
 *
 * Output (COMPILE_OUT): tail-<arm>.txt.
 */
import { expect, it } from 'vitest';
import { heightOver } from './test-support/clean-gates-authored';
import { e2, emit, foldsOf, f, study } from './test-support/clean-gates';
import { heightsOf } from './test-support/clean-heights';
import { GROW } from './test-support/clean-knots';
import { boardRunOf, widthAt } from './test-support/clean-run';

const NAMES = JSON.parse(
  process.env.TAIL_BOARDS ?? '["funboard","shortboard","longboard"]',
) as string[];
const ARM =
  GROW.grow !== true ? 'off' : GROW.carry !== undefined ? `carry-${GROW.carry.join('-')}` : 'on';
const FILE = `tail-${ARM}.txt`;

study('round A, T4/T5: the fills at the tail against the panels and the rays', () => {
  for (const name of NAMES)
    it(`${name} (${ARM})`, () => {
      const run = boardRunOf(name);
      const { rr, sec } = run;
      const say = (l: string): void => emit(FILE, l);
      const g = rr.pb.grow;
      say(
        `# ${name}, arm ${ARM}: K interior ${g === undefined ? 'today' : `${g.start} -> ${g.end} (${g.status}; ${g.placed.length} placed, ${g.refused.length} refused)`}`,
      );
      for (const r of rr.pb.reports)
        if (r.name === 'sigD' || r.name === 'sigB' || r.name === 'zqd' || r.name === 'zqb')
          say(
            `  ${r.name}: held-out max ${e2(r.max)} (${f(r.max / r.tol, 1)} x tol) at s ${f(r.at, 4)}`,
          );
      const [deck, bottom] = (['deck', 'bottom'] as const).map((w) =>
        heightsOf(rr.ring.band, rr.pb.O, run.base(w)),
      ) as [ReturnType<typeof heightsOf>, ReturnType<typeof heightsOf>];
      for (const F of [deck, bottom])
        say(
          `  ${F.which} fill ${F.surface.u.count} x ${F.surface.v.count};${foldsOf(F, run.half).line}`,
        );
      const zD = heightOver(deck.surface, [deck.sN, deck.sT, 0, 0.5]);
      const zB = heightOver(bottom.surface, [bottom.sN, bottom.sT, 0, 0.5]);
      const R = run.rays();
      const rays = R.caster;
      if (rays === null) say(`  rays: ${R.error}`);
      const d = rr.half.dense;
      const xTail = Math.min(...d.x);
      const worst = (a: number, b: number): number => (Math.abs(b) > Math.abs(a) ? b : a);
      for (const dx of [0.5, 1, 2, 3]) {
        const x = xTail + dx;
        const wd = widthAt(d, x);
        const m = { dP: 0, dR: 0, bP: 0, bR: 0, tP: 0, tR: 0, n: 0, at: 0 };
        for (let k = 0; k <= 60; k++) {
          const y = ((wd - 0.1) * k) / 60;
          const [td, tb] = [zD(x, y), zB(x, y)];
          if (td === null || tb === null) continue;
          m.n++;
          const [pd, pb] = [sec.height('deck', x, y), sec.height('bottom', x, y)];
          const dP = td - pd;
          if (Math.abs(dP) > Math.abs(m.dP)) m.at = y;
          m.dP = worst(m.dP, dP);
          m.bP = worst(m.bP, tb - pb);
          m.tP = worst(m.tP, td - tb - (pd - pb));
          const t = rays?.(x, y) ?? null;
          if (t !== null) {
            m.dR = worst(m.dR, td - t.top);
            m.bR = worst(m.bR, tb - t.bottom);
            m.tR = worst(m.tR, td - tb - (t.top - t.bottom));
          }
        }
        say(
          `  x ${dx} (${m.n} points inside both fills): deck less panel ${e2(m.dP)} (at y ${f(m.at, 2)}), less rays ${e2(m.dR)}; bottom less panel ${e2(m.bP)}, less rays ${e2(m.bR)}; thickness less panels ${e2(m.tP)}, less rays ${e2(m.tR)}`,
        );
      }
      expect(deck.surface.u.count).toBeGreaterThan(0);
    }, 3_600_000);
});
