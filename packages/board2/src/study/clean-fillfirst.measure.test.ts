// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The fill-first premise (docs/design/clean-ends-formulation.md, section 9; part `fillfirst`): the
 * heights-only fill tied to the ring by G0 only (`HeightsOptions.ties: 'g0'`, test-support/clean-heights.ts),
 * on the three round boards, read against the authored panel and against the ring's slope laws. The ring
 * is the device ring of clean-run.ts, with today's K (CLEAN_GROW unset: arm `off`) or the R1-grown K
 * (CLEAN_GROW=1: arm `on`). Pinned as R1: native route, step 0.1, spacing 0.05, k 'rail', minData 2,
 * FILL_BLEND 6, refine nose 4 / tail 2, reach 3. A study, run on demand, one arm per process:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_GROW=1] [FILLFIRST_BOARDS='["funboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-fillfirst.measure.test.ts
 *
 * Per board (COMPILE_OUT): fillfirst-<board>-<arm>.txt (the report), rows-<board>-<arm>.json (the gate rows of
 * both fills), and summary-<arm>.txt (the headline lines of every board). The slope readers are
 * test-support/clean-fillfirst.ts; the gate rows are clean-rows.ts's.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { lawError } from './test-support/clean-curves';
import { RING_LINES, runRing } from './test-support/clean-ends';
import { DEVICE, OUT, e2, emit, f, foldsOf, study } from './test-support/clean-gates';
import type { GateRow } from './test-support/clean-gates';
import { againstAuthored, heightOver } from './test-support/clean-gates-authored';
import { GROW } from './test-support/clean-knots';
import { FILL_REFINE_REACH } from './test-support/clean-fills';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import {
  endCurvature,
  fitSlope,
  footReader,
  footSeries,
  maxStep,
  ownKnots,
  sAtX,
  stripMisses,
  tauReads,
  xLine,
} from './test-support/clean-fillfirst';
import type { FootRead } from './test-support/clean-fillfirst';
import { boardRunOf, msgOf, seamsCacheOf, sinkOf, vizGroups } from './test-support/clean-run';
import type { BoardRun } from './test-support/clean-run';
import { fillRows, pairRows } from './test-support/clean-rows';

const NAMES = JSON.parse(
  process.env.FILLFIRST_BOARDS ?? '["funboard","shortboard","longboard"]',
) as string[];
const ARM = GROW.grow === true ? 'on' : 'off';
type Which = 'deck' | 'bottom';
const SIDES: readonly Which[] = ['deck', 'bottom'];
/** The foot's x (cm) of the tail table. */
const TAIL_X = [0.32, 0.5, 1, 2, 3];
/** Where the foot crosses an authored station's crease (agent A's rounds/a/t1 and t2); `extra` is not in the brief's list. */
const CROSSINGS: Record<string, { which: Which; x: number; extra?: true }[]> = {
  shortboard: [
    { which: 'deck', x: 0.77 },
    { which: 'deck', x: 9.5 },
    { which: 'bottom', x: 33.5 },
    { which: 'bottom', x: 158.7 },
  ],
  funboard: [
    { which: 'bottom', x: 34.3 },
    { which: 'bottom', x: 226.4 },
    { which: 'deck', x: 226.4, extra: true },
    { which: 'deck', x: 0.865, extra: true },
  ],
  longboard: [
    { which: 'bottom', x: 34.2 },
    { which: 'deck', x: 272.15 },
  ],
};

const build = (run: BoardRun, which: Which, refine?: number): Heights =>
  heightsOf(run.band, run.rr.pb.O, {
    ...run.base(which),
    ties: 'g0',
    ...(refine === undefined ? {} : { refine: { factor: refine, reach: FILL_REFINE_REACH } }),
  });

study(`fill-first, ties 'g0' (arm ${ARM})`, () => {
  for (const name of NAMES)
    it(`${name}: the fills at G0, the foot slopes, the rows`, () => {
      const out: string[] = [];
      const say = (l: string): void => void out.push(l);
      const sum: string[] = [];
      const head = (l: string): void => {
        say(l);
        sum.push(l);
      };
      const rows: GateRow[] = [];
      const finish = (): void => {
        emit(`summary-${ARM}.txt`, sum.join('\n'));
        if (OUT !== undefined) {
          mkdirSync(OUT, { recursive: true });
          writeFileSync(join(OUT, `fillfirst-${name}-${ARM}.txt`), out.join('\n') + '\n');
          writeFileSync(join(OUT, `rows-${name}-${ARM}.json`), JSON.stringify(rows, null, 1));
        } else console.log(out.join('\n'));
        expect(out.length).toBeGreaterThan(2);
      };
      const run = boardRunOf(name);
      const pb = run.rr.pb;
      const T = pb.today;
      const todayK =
        GROW.grow === true
          ? runRing({ board: name, ...RING_LINES, contours: 'lines', ...DEVICE }).pb.K
          : pb.K;
      head(
        `# ${name}, arm ${ARM}, ties g0. Ring K ${pb.K.count} controls (today's K ${todayK.count}); half outline ${f(run.half, 2)} cm; first station x ${f(Math.min(...run.board.stations.map((s) => s.x)), 4)}`,
      );
      const fills = {} as Record<Which, Heights>;
      for (const w of SIDES) {
        try {
          fills[w] = build(run, w);
        } catch (e) {
          head(`${w} fill REFUSED: ${msgOf(e)}`);
        }
      }
      if (fills.deck === undefined || fills.bottom === undefined) {
        finish();
        return;
      }
      for (const w of SIDES) {
        const F = fills[w];
        head(
          `${w}: ${F.surface.u.count} x ${F.surface.v.count} controls, corners s ${f(F.sN, 5)} / ${f(F.sT, 5)}; column solve rank ${F.columns.rank} of ${F.columns.rows} rows, residual ${e2(F.columns.residual)}; extra row w ${f(F.extraRow!.w, 5)}: law fit ${e2(F.extraRow!.fit)}, held-out ${e2(F.extraRow!.held)} cm; ${f(F.ms, 0)} ms`,
        );
      }

      // the gate rows (clean-rows.ts), and the Shortboard's grouping
      const sink = sinkOf(rows);
      const seamsFor = seamsCacheOf();
      for (const w of SIDES) fillRows(run, fills[w], seamsFor, sink);
      pairRows(run, fills.deck, fills.bottom, seamsFor, sink);
      const groups = vizGroups(rows).filter((g) => g.met !== null);
      const notMet = groups.filter((g) => g.met === false).map((g) => g.name);
      head(
        `rows (the Shortboard's grouping): ${groups.length - notMet.length} of ${groups.length} met; not met: ${notMet.join(', ') || 'none'}`,
      );
      const pick = (re: RegExp): void =>
        rows
          .filter((r) => re.test(r.name))
          .forEach((r) =>
            head(
              `  ${r.name}: ${r.value} (budget ${r.budget}, ${r.met === null ? 'reported' : r.met ? 'met' : 'NOT MET'})`,
            ),
          );
      pick(
        /side-seam G1 outside cornerZone|end-seam G1|curvature jump peak outside cornerZone, u=s|G0 along the foot|^\w+ body|stringer G1/,
      );
      for (const w of SIDES) say(`  ${w}${foldsOf(fills[w], run.half).line}`);
      for (const r of rows) say(`  ROW ${r.name} | ${r.value} | ${r.budget} | ${r.met}`);

      // the foot reads: every 0.01 cm of outline, and at today's entries
      const read = { deck: footReader(run, fills.deck), bottom: footReader(run, fills.bottom) };
      const ser = {
        deck: footSeries(read.deck, run.half),
        bottom: footSeries(read.bottom, run.half),
      };
      const at = {
        deck: heightOver(fills.deck.surface, [fills.deck.sN, fills.deck.sT, 0, 0.5]),
        bottom: heightOver(fills.bottom.surface, [fills.bottom.sN, fills.bottom.sT, 0, 0.5]),
      };

      head(
        `## tail table (foot x cm): foot less panel e, E6 and x-line (plan x = const, 61 points inside both fills) deck / bottom / thickness less panels, first strip (d: plan distance to the first interior control line; r: fill less panel there), slopes`,
      );
      for (const w of SIDES) {
        const F = fills[w];
        const A = againstAuthored(F, run.heightOf(w), run.to, run.half, TAIL_X);
        for (const x of TAIL_X) {
          const s = sAtX(ser[w], x);
          if (s === null) {
            head(`${w} x ${x}: no foot point`);
            continue;
          }
          const r = read[w](s);
          const E6 = A.stations.find((st) => st.name === `tail x ${x}`)!.max;
          const L = xLine(run, at, x);
          head(
            `${w} x ${x} (${r.side ? 'side' : 'end'} edge, ${f(r.corner, 2)} cm from a corner${x < 0.9525 ? ', below the first station: panel extrapolated' : ''}): e ${e2(r.e)}; E6 ${e2(E6)}; x-line ${L.n} pts deck ${e2(L.deck)} bottom ${e2(L.bottom)} thickness ${e2(L.thickness)}; d ${f(r.d, 4)} r ${e2(r.r)} (r-e)/d ${e2((r.r - r.e) / r.d)}; sigma_fill ${f(r.fill, 4)} law ${f(r.law, 4)} panel ${f(r.panel, 4)}: fill-law ${e2(r.fill - r.law)} fill-panel ${e2(r.fill - r.panel)}`,
          );
        }
      }

      head(
        '## sigma_fill beside the panel and the law: largest change per 0.02 cm of outline, within 0.5 cm of the foot x of each crossing, and the fill less panel along its iso-w lines there',
      );
      const wsLines = [0, fills.deck.extraRow!.w, 0.025, 0.05];
      for (const w of SIDES) {
        const st = (pickFn: (r: FootRead) => number): string => {
          const m = maxStep(ser[w], pickFn, null);
          return `${e2(m.step)} (foot x ${f(m.x, 2)})`;
        };
        head(
          `${w}, whole foot outside cornerZone: panel ${st((r) => r.panel)}; law ${st((r) => r.law)}; fill ${st((r) => r.fill)}`,
        );
      }
      for (const c of CROSSINGS[name] ?? []) {
        const rs = ser[c.which];
        const m = (p: (r: FootRead) => number): string => e2(maxStep(rs, p, c.x).step);
        const inWin = rs.filter((r) => Math.abs(r.x - c.x) <= 0.5 && r.side);
        const miss =
          inWin.length > 1
            ? stripMisses(run, fills[c.which], inWin[0]!.s, inWin[inWin.length - 1]!.s, wsLines)
                .map(e2)
                .join(' / ')
            : 'end edge';
        const near = Math.min(...rs.filter((r) => Math.abs(r.x - c.x) <= 0.5).map((r) => r.corner));
        head(
          `${c.which} x ${c.x}${c.extra ? ' (extra)' : ''} (${f(near, 2)} cm from a corner): panel ${m((r) => r.panel)}, law ${m((r) => r.law)}, fill ${m((r) => r.fill)}; fill less panel at w 0 / gw1 / 0.025 / 0.05: ${miss}`,
        );
      }

      head(
        "## sigma_fill fitted on K at today's entries (fitLaw, reading only) against lawFit; the ring's own law against its data beside it",
      );
      const cross = (w: Which): number[] =>
        (CROSSINGS[name] ?? []).filter((c) => c.which === w).map((c) => c.x);
      for (const w of SIDES) {
        const key = w === 'deck' ? 'sigD' : 'sigB';
        const entries = Array.from(T.s, (s) => read[w](s));
        const all = Array.from({ length: T.s.length }, (_, e) => e);
        const own = lawError(pb.laws[key], T.laws[key], T, all);
        head(
          `${w}: the ring's ${key} law against its data: max ${e2(own.max)} (${f(own.max / CLEAN_BUDGET.lawFit, 1)} x lawFit) at foot x ${f(entries[T.s.indexOf(own.at)]!.x, 2)}`,
        );
        const arms: [string, Parameters<typeof fitSlope>[2]][] = [["today's K", todayK]];
        if (GROW.grow === true) arms.push(['the grown K', pb.K]);
        arms.push(["the fill's own knots", ownKnots(pb.K, fills[w], T.s)]);
        for (const [label, K] of arms) {
          const r = fitSlope(run, entries, K, cross(w));
          head(
            r.error !== undefined
              ? `${w} sigma_fill on ${label}: REFUSED ${r.error}`
              : `${w} sigma_fill on ${label}: max error ${e2(r.max)} (${f(r.max / CLEAN_BUDGET.lawFit, 2)} x lawFit), ${r.over} of ${r.entries} entries over lawFit`,
          );
          for (const p of r.places) say(`    ${p}`);
        }
      }

      head(
        "## the rail numbers if the ring took the fill's slope (foot heights unchanged), outline x 0.1 to 3 cm, outside cornerZone",
      );
      const tau = tauReads(run, ser.deck, ser.bottom);
      const win = tau.filter((t) => t.x >= 0.1 && t.x <= 3);
      const ok = win.filter((t) => t.corner >= CLEAN_BUDGET.cornerZone);
      const top = (k: 'dtau' | 'dza' | 'dD' | 'dB', v: typeof ok): string => {
        const m = v.reduce((a, t) => (Math.abs(t[k]) > Math.abs(a[k]) ? t : a), v[0]!);
        return `${e2(m[k])} at outline x ${f(m.x, 2)}`;
      };
      head(
        ok.length === 0
          ? 'no sample outside cornerZone'
          : `d(tauD - tauB) max ${top('dtau', ok)} against endThickness ${CLEAN_BUDGET.endThickness}; d(za) max ${top('dza', ok)}; fill - sigD max ${top('dD', ok)}; fill - sigB max ${top('dB', ok)}; (${ok.length} of ${win.length} samples outside cornerZone)`,
      );
      for (const x of [0.1, 0.5, 1, 2, 3]) {
        const t = win.reduce((a, c) => (Math.abs(c.x - x) < Math.abs(a.x - x) ? c : a), win[0]!);
        say(
          `    outline x ${f(t.x, 2)}: fill - sigD ${e2(t.dD)}, fill - sigB ${e2(t.dB)}, d(tauD - tauB) ${e2(t.dtau)}, d(za) ${e2(t.dza)}${t.corner < CLEAN_BUDGET.cornerZone ? ' (inside cornerZone)' : ''}`,
        );
      }
      for (const w of SIDES) {
        const tail = ser[w].filter((r) => r.x <= 3 && r.corner >= CLEAN_BUDGET.cornerZone);
        const m = tail.reduce(
          (a, r) => (Math.abs(r.fill - r.law) > Math.abs(a.fill - a.law) ? r : a),
          tail[0]!,
        );
        head(
          `${w} tail (foot x <= 3, outside cornerZone): max |sigma_fill - law| ${tail.length === 0 ? 'n/a' : `${e2(Math.abs(m.fill - m.law))} at foot x ${f(m.x, 2)}`}`,
        );
      }

      head(
        "## the fills' own normal curvature along u at u = sN / u = sT, outside cornerZone (largest over w, per cm), uniform refinement within the reach",
      );
      for (const factor of [1, 2, 4])
        for (const w of SIDES) {
          try {
            const [n, t] = endCurvature(build(run, w, factor));
            head(`${w} x${factor}: nose ${e2(n)}, tail ${e2(t)}`);
          } catch (e) {
            head(`${w} x${factor}: REFUSED ${msgOf(e)}`);
          }
        }
      finish();
    }, 7_200_000);
});
