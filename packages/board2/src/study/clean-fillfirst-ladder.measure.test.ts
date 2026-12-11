// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Funboard tail end: fill resolution or a formulation gap? (rounds/f, after rounds/e; part `ladder`.) The fills are
 * E's `ties: 'g0'` fills (clean-fillfirst.measure.test.ts) on the device ring of clean-run.ts: today's K (ring `d`) or,
 * with CLEAN_GROW=1, the R1-grown K (ring `g`). One ring per process:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_GROW=1] [LADDER_BOARDS='["funboard"]'] [LADDER_RUNGS='[2,48]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-fillfirst-ladder.measure.test.ts
 *
 * Every board, at the default refinement (tail 2): the fit of the fill's slope on K scored at each of agent A's
 * crossings. The Funboard also: today's ring-only thickness less the mesh rays (the owner's target), and the tail
 * ladder, F = 2 .. 48, arm A (the existing option: knot insertion into laws fitted on U0) and arm B (the same knots
 * inserted into the ring band first: laws refit on the refined U; test-support/clean-fillfirst-ladder.ts), each with
 * the slope error at the end edge and 0.25 and 0.5 cm in, E6 and thickness against the panels and d(tauD - tauB).
 * Reading only. Raw: ladder-<board>-<ring>.txt and summary-<ring>.txt in COMPILE_OUT.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { RING_LINES, runRing } from './test-support/clean-ends';
import { DEVICE, OUT, e2, emit, f, study } from './test-support/clean-gates';
import type { GateRow } from './test-support/clean-gates';
import { againstAuthored, heightOver } from './test-support/clean-gates-authored';
import { GROW } from './test-support/clean-knots';
import {
  fitSlope,
  footReader,
  footSeries,
  ownKnots,
  sAtX,
  tauReads,
  xLine,
} from './test-support/clean-fillfirst';
import {
  CROSSINGS,
  crossingScores,
  depthReader,
  ladderFills,
} from './test-support/clean-fillfirst-ladder';
import type { Which } from './test-support/clean-fillfirst-ladder';
import { boardRunOf, msgOf, seamsCacheOf, sinkOf } from './test-support/clean-run';
import { pairRows } from './test-support/clean-rows';

const NAMES = JSON.parse(
  process.env.LADDER_BOARDS ?? '["funboard","shortboard","longboard"]',
) as string[];
const RUNGS = JSON.parse(process.env.LADDER_RUNGS ?? '[2,4,8,16,32,48]') as number[];
const RING = GROW.grow === true ? 'g' : 'd';
const SIDES: readonly Which[] = ['deck', 'bottom'];
/** The foot's x (cm) of the slope table; the plan x of the E6 and thickness stations; the outline x of the rail shift. */
const SLOPE_X = [0.32, 0.5, 1, 2];
const STATION_X = [0.32, 0.5, 1, 2, 3];
const TAU_X = [0.1, 0.5, 1, 2];
const RAYS_X = [0.1, 0.5, 1];
const DEPTHS = [0.25, 0.5];
/** The tail's length of outline (cm) the ladder reads the foot over. */
const TAIL_CM = 8;

study(`tail-end ladder (ring ${RING})`, () => {
  for (const name of NAMES)
    it(`${name}: the crossings${name === 'funboard' ? ', the rays, the ladder' : ''}`, () => {
      const out: string[] = [];
      const sum: string[] = [];
      const say = (l: string): void => void out.push(l);
      const head = (l: string): void => {
        say(l);
        sum.push(l);
      };
      const finish = (): void => {
        emit(`summary-${RING}.txt`, sum.join('\n'));
        if (OUT !== undefined) {
          mkdirSync(OUT, { recursive: true });
          writeFileSync(join(OUT, `ladder-${name}-${RING}.txt`), out.join('\n') + '\n');
        } else console.log(out.join('\n'));
        expect(out.length).toBeGreaterThan(2);
      };
      const run = boardRunOf(name);
      const pb = run.rr.pb;
      const T = pb.today;
      const stations = run.board.stations.map((s) => s.x);
      const todayK =
        GROW.grow === true
          ? runRing({ board: name, ...RING_LINES, contours: 'lines', ...DEVICE }).pb.K
          : pb.K;

      // 1. the fit of sigma_fill on K, at each crossing (rung 2 = the default refinement, arm A)
      const base = ladderFills(run, 'A', 2);
      head(
        `# ${name}, ring ${RING}, ties g0 at the default refinement: authored stations x ${f(Math.min(...stations), 4)} to ${f(Math.max(...stations), 4)}; the fit of sigma_fill on K at each crossing (lawFit ${CLEAN_BUDGET.lawFit})`,
      );
      for (const w of SIDES) {
        const cs = (CROSSINGS[name] ?? []).filter((c) => c.which === w);
        if (cs.length === 0) continue;
        const read = footReader(run, base[w]);
        const entries = Array.from(T.s, (s) => read(s));
        const arms: [string, Parameters<typeof fitSlope>[2]][] = [["today's K", todayK]];
        if (GROW.grow === true) arms.push(['the grown K', pb.K]);
        arms.push(["the fill's own knots", ownKnots(pb.K, base[w], T.s)]);
        for (const [label, K] of arms) {
          const r = fitSlope(
            run,
            entries,
            K,
            cs.map((c) => c.x),
          );
          head(`${w} sigma_fill on ${label}: max error over all entries ${e2(r.max)}`);
          for (const l of crossingScores(entries, r, cs, stations)) head(`  ${l}`);
        }
      }
      if (name !== 'funboard') {
        finish();
        return;
      }

      // 2. today's ring-only thickness less the mesh rays (the ring and the plan only: read once)
      const rows: GateRow[] = [];
      pairRows(run, base.deck, base.bottom, seamsCacheOf(), sinkOf(rows));
      const R = new Map<number, number>();
      for (const dx of RAYS_X) {
        const row = rows.find(
          (r) => r.name === `thickness less the authored panels, tail x ${dx}, ring only (cm)`,
        );
        head(`ring only, tail x ${dx}: ${row?.value ?? 'row missing'}`);
        const m = row === undefined ? null : /the rays (\S+)\)/.exec(row.value);
        if (m !== null) R.set(dx, parseFloat(m[1]!));
      }

      // 3. the ladder
      const s0 = Math.max(0, 1 - TAIL_CM / run.half);
      for (const arm of ['A', 'B'] as const)
        for (const F of RUNGS) {
          const tag = `arm ${arm} F=${F}`;
          let fills: ReturnType<typeof ladderFills>;
          try {
            fills = ladderFills(run, arm, F);
          } catch (e) {
            head(`${tag}: REFUSED ${msgOf(e)}`);
            continue;
          }
          const read = { deck: footReader(run, fills.deck), bottom: footReader(run, fills.bottom) };
          const ser = {
            deck: footSeries(read.deck, run.half, 0.01, s0),
            bottom: footSeries(read.bottom, run.half, 0.01, s0),
          };
          const depth = {
            deck: depthReader(run, fills.deck),
            bottom: depthReader(run, fills.bottom),
          };
          const at = {
            deck: heightOver(fills.deck.surface, [fills.deck.sN, fills.deck.sT, 0, 0.5]),
            bottom: heightOver(fills.bottom.surface, [fills.bottom.sN, fills.bottom.sT, 0, 0.5]),
          };
          const A = {
            deck: againstAuthored(fills.deck, run.heightOf('deck'), run.to, run.half, STATION_X),
            bottom: againstAuthored(
              fills.bottom,
              run.heightOf('bottom'),
              run.to,
              run.half,
              STATION_X,
            ),
          };
          for (const w of SIDES) {
            const Fw = fills[w];
            const U = Fw.surface.u;
            const L = U.knots.length;
            head(
              `${tag} ${w}: ${U.count} x ${Fw.surface.v.count} controls; last u span ${f((U.knots[L - 4]! - U.knots[L - 5]!) * run.half, 4)} cm of outline; laws fit / held ${e2(Fw.law.fit)} / ${e2(Fw.law.held)}, extra row ${e2(Fw.extraRow!.fit)} / ${e2(Fw.extraRow!.held)}; column rank ${Fw.columns.rank} of ${Fw.columns.rows}, residual ${e2(Fw.columns.residual)}; ${f(Fw.ms, 0)} ms`,
            );
            for (const x of SLOPE_X) {
              const s = sAtX(ser[w], x);
              if (s === null) {
                head(`${tag} ${w} foot x ${x}: no foot point`);
                continue;
              }
              const r = read[w](s);
              const inner = DEPTHS.map((d) => {
                const q = depth[w](s, d);
                return q.fill - q.panel;
              });
              head(
                `${tag} ${w} foot x ${x}: slope error (fill less panel, along -n) at the edge ${e2(r.fill - r.panel)}, 0.25 in ${e2(inner[0]!)}, 0.5 in ${e2(inner[1]!)}; first strip d ${f(r.d, 4)}, foot e ${e2(r.e)}, (r - e) / d ${e2((r.r - r.e) / r.d)}`,
              );
            }
          }
          const E6 = (w: Which, x: number): string =>
            e2(A[w].stations.find((st) => st.name === `tail x ${x}`)?.max ?? NaN);
          head(
            `${tag} E6 at tail x ${STATION_X.join(' / ')}: deck ${STATION_X.map((x) => E6('deck', x)).join(' / ')}; bottom ${STATION_X.map((x) => E6('bottom', x)).join(' / ')}`,
          );
          const L3 = STATION_X.map((x) => xLine(run, at, x));
          head(
            `${tag} x-line at x ${STATION_X.join(' / ')}: deck ${L3.map((l) => e2(l.deck)).join(' / ')}; bottom ${L3.map((l) => e2(l.bottom)).join(' / ')}; thickness ${L3.map((l) => e2(l.thickness)).join(' / ')}`,
          );
          const tau = tauReads(run, ser.deck, ser.bottom);
          const near = (x: number): (typeof tau)[number] =>
            tau.reduce((a, c) => (Math.abs(c.x - x) < Math.abs(a.x - x) ? c : a), tau[0]!);
          head(
            `${tag} d(tauD - tauB) at outline x ${TAU_X.join(' / ')} (budget ${CLEAN_BUDGET.endThickness}): ${TAU_X.map((x) => `${e2(near(x).dtau)}${near(x).corner < CLEAN_BUDGET.cornerZone ? '*' : ''}`).join(' / ')} (* inside cornerZone)`,
          );
          head(
            `${tag} predicted thickness less rays R + dtau at outline x ${RAYS_X.join(' / ')}: ${RAYS_X.map((x) => `${e2((R.get(x) ?? NaN) + near(x).dtau)} (R ${e2(R.get(x) ?? NaN)}, |R| + |dtau| ${e2(Math.abs(R.get(x) ?? NaN) + Math.abs(near(x).dtau))})`).join(' / ')}`,
          );
        }
      finish();
    }, 7_200_000);
});
