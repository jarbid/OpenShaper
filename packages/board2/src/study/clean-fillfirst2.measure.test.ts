// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rung 2a, the fill-first deck fill with free ends (docs/design/clean-ends-spec.md section 8; rounds/i). Pinned as R1:
 * native route, step 0.1, spacing 0.05, k 'rail', minData 2, FILL_BLEND 6; the ring is the grown one (CLEAN_GROW=1).
 *
 * ROW 0 (M, Funboard on the grown ring, rays = today's 1/8 view mesh, first station x 0.9525, last 226.06, nose tip 228.6;
 * rounds/i/row0/row0.txt). Max |rays - extrapolated panel| over the plan inside the fill's foot loop: DECK tail strip
 * (x < 0.9525) 9.60e-3 at x 0.423, y 1.857 (1.9 x curveFit), 7.19e-3 in the next 1 cm (the gap crosses the station: it is
 * not an artefact of the extrapolation), 7.3e-4 at x 1.95-3.95; BOTTOM tail strip 1.70e-3. NOSE: deck +2.90e-2 and bottom
 * -2.93e-2 (thickness 5.8e-2) in the strip, 1.38e-2 / 1.41e-2 three cm before the last station. A fit that reproduced the
 * panel EXACTLY would score, against the rays, a 0.25 cm secant at foot x 0.32 / 0.5 / 1 of 5.7e-3 / 6.3e-3 / 3.8e-3 (deck;
 * bottom 4.0e-3 / 4.1e-3 / 2.7e-3): the data choice costs at most 0.016 of the 0.04 budget of row 1.
 *
 * PREDICTION (A, written before any fit). Run 1a (strip data = the extrapolated panel), judged against the rays at the tail:
 * row 1 secant <= 0.02 plus the panel's own 6.3e-3, so <= 0.03 (budget 0.04, met); row 3 E6 against the rays at x 0.5 / 1
 * <= 9.6e-3 + the fit's own <= 5e-3, so <= 1.5e-2, at x 2 / 3 <= 6e-3 (budget 0.03, met); row 2 within curveFit outside
 * refused spans with the refusals at the 1/8-mesh scale only in 1b; row 9 within 20 U / 6 W pairs. Run 1b (strip data =
 * rays) differs from 1a by at most the gap above (<= 1e-2 at the tail) in heights and by facet noise in slopes. At the nose
 * (not a 2a row, reported): 1a against the rays misses by the 2.9e-2 gap, so the nose thickness (5.8e-2) cannot meet 0.03 on
 * panel data: an owner-level consequence of decision (1) for the 2b ring, not a fill defect.
 *
 * FALSIFIER (the spec's, restated with numbers). Row 1b: the pointwise edge slope error (fill less panel, along -n) at foot
 * x 0.32 / 0.5 / 1 rising by more than 10 % over the last two refinement passes, or above 0.04 at the last pass (F's floor:
 * 0.059 / 0.162 / 0.279 at F 16 / 32 / 48): the end column is then still an independent datum and the free boundary is the
 * cause (the spec's formulation is dead; return to its author, do not tune). Row 2: a residual that does not fall with h at
 * the edge while the interior's does (F2, beta 0.1x / 10x moving the edge by more than curveFit / 10), or a refusal inside
 * the authored range (A1 false: a jump in the panel, or F1).
 *
 *   COMPILE_STUDY=1 CLEAN_GROW=1 COMPILE_OUT=<dir> FF2_PART=row0 [FF2_BOARDS='["funboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-fillfirst2.measure.test.ts
 */
import { curveLength, surfaceDerivatives } from '@openshaper/geom';
import { it } from 'vitest';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { LAW_BEND } from './test-support/clean-curves';
import { RING_LINES, runRing } from './test-support/clean-ends';
import { fitFill } from './test-support/clean-fillfirst2';
import { endRuleOf } from './test-support/clean-fillfirst2-e2';
import { authoredPointsOf, outlineOf, reservedOf } from './test-support/clean-fillfirst2-rail';
import { footReader } from './test-support/clean-fillfirst';
import { locateFolds } from './test-support/clean-fold-locate';
import { depthReader } from './test-support/clean-fillfirst-ladder';
import { DEVICE, e2, emit, f, foldsOf, planSign, study, uGrid } from './test-support/clean-gates';
import { againstAuthored, heightOver } from './test-support/clean-gates-authored';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { GROW } from './test-support/clean-knots';
import { boardRunOf, widthAt } from './test-support/clean-run';
import type { BoardRun } from './test-support/clean-run';
import {
  footS,
  gapRead,
  raysAt,
  secantOf,
  stationRange,
} from './test-support/clean-fillfirst2-rows';
import type { Which } from './test-support/clean-fillfirst2-rows';

const NAMES = JSON.parse(process.env.FF2_BOARDS ?? '["funboard"]') as string[];
const PART = process.env.FF2_PART ?? 'row0';
const RUNS = JSON.parse(process.env.FF2_RUNS ?? '["1a"]') as string[];
/** The foot x (cm) of the end-slope rows; the plan x of the E6 stations. */
const FOOT_X = [0.32, 0.5, 1, 2];
const STATION_X = [0.32, 0.5, 1, 2, 3];
const OWNS = 0.25;
/** Rung 2b-1 (additive): FF2_WHICH=bottom fits the bottom fill; FF2_E2=1 turns the end-span rule E2 of spec 10.2 on (default: 2a exactly). */
const WHICH = (process.env.FF2_WHICH ?? 'deck') as Which;
const E2ON = process.env.FF2_E2 === '1';
const SUFFIX = `${WHICH === 'deck' ? '' : '-' + WHICH}${E2ON ? '-e2' : ''}`;

/** Run 1d's ring: the same board at sample step 0.05 (the rest of the run, its rays and panel, does not depend on it). */
function runAtStep(run: BoardRun, step: number): BoardRun {
  const rr = runRing({
    board: run.name,
    ...RING_LINES,
    contours: 'lines',
    ...DEVICE,
    ...GROW,
    step,
  });
  const half = curveLength(rr.pb.O).value;
  return {
    ...run,
    rr,
    half,
    band: rr.ring.band,
    base: (w) => ({ ...run.base(w), halfLength: half }),
  };
}

/** Rung 2b-1: the authored-side points moved to clean-fillfirst2-rail.ts (shared with clean-fillfirst2b.measure.test.ts), unchanged. */
const authoredPoints = authoredPointsOf;

study(`fill-first 2a, part ${PART}`, () => {
  if (PART === 'row0')
    for (const name of NAMES)
      it(`${name}: row 0, rays less the extrapolated panel inside the foot loop`, () => {
        const run = boardRunOf(name);
        const [x0, x1] = stationRange(run);
        emit(
          'row0.txt',
          `# ${name}: authored stations x ${f(x0, 4)} to ${f(x1, 4)}, nose tip x ${f(run.to, 3)}; ring K ${run.rr.pb.K.count} controls; rays ${run.rays().error ?? 'built'} (${f(run.rays().ms, 0)} ms)`,
        );
        for (const which of ['deck', 'bottom'] as Which[]) {
          const F0 = heightsOf(run.band, run.rr.pb.O, {
            ...run.base(which),
            ties: 'g0',
            refine: 'off',
          });
          const { reads, uncovered } = gapRead(run, F0, which);
          emit(
            'row0.txt',
            `${which}: fill corners s ${f(F0.sN, 5)} / ${f(F0.sT, 5)}; plan points without a mesh cover: ${uncovered}`,
          );
          for (const r of reads)
            emit(
              'row0.txt',
              `  ${which} ${r.name}: ${r.n} points, max |rays - panel| ${e2(r.max)} (signed ${e2(r.signed)}) at x ${f(r.x, 3)}, y ${f(r.y, 3)}`,
            );
          // what a fit that reproduced the panel exactly would score against the rays at row 1 (secant over 0.25 cm)
          const H = run.heightOf(which);
          const xs = [0.32, 0.5, 1];
          footS(run, F0, xs).forEach((s, k) => {
            if (s === null) return emit('row0.txt', `  ${which} foot x ${xs[k]}: no foot point`);
            const r = secantOf(
              F0.surface,
              F0,
              s,
              0.25,
              (x, y) => (raysAt(run, which, x, y) ?? NaN) - H(x, y),
            );
            emit(
              'row0.txt',
              `  ${which} foot x ${xs[k]}: the panel's own secant error against the rays over 0.25 cm ${e2(r.secant)} (gap at the edge ${e2(r.edge)}, 0.25 in ${e2(r.inner)})`,
            );
          });
        }
      }, 600_000);

  if (PART === 'fit')
    for (const name of NAMES)
      for (const tag of RUNS)
        it(`${name} deck: run ${tag}`, () => {
          const out: string[] = [];
          const say = (l: string): void => void out.push(l);
          const t0 = performance.now();
          let run = boardRunOf(name);
          if (tag === '1d') run = runAtStep(run, 0.05);
          const [x0, x1] = stationRange(run);
          const which: Which = WHICH;
          const F0 = heightsOf(run.band, run.rr.pb.O, {
            ...run.base(which),
            ties: 'g0',
            refine: 'off',
          });
          const panel = run.heightOf(which);
          const near = outlineOf(run);
          const endRule = endRuleOf(
            panel,
            (x, y) => near(x, y).d,
            CLEAN_BUDGET.endThickness / 2,
            CLEAN_BUDGET.cornerZone,
          );
          const strip = (x: number): boolean => x < x0 || x > x1;
          const gate = (x: number, y: number): number =>
            strip(x) ? (raysAt(run, which, x, y) ?? panel(x, y)) : panel(x, y);
          const data = tag === '1b' ? gate : panel;
          const beta = LAW_BEND * (tag === '1c-lo' ? 0.1 : tag === '1c-hi' ? 10 : 1);
          say(
            `# ${name} ${which}${E2ON ? ' with the end-span rule E2' : ''}, run ${tag}: data ${tag === '1b' ? 'the rays in the strips (x < ' + f(x0, 4) + ' or > ' + f(x1, 4) + '), the panel elsewhere' : 'the extrapolated panel'}; beta ${beta}; ring K ${run.rr.pb.K.count} controls, plan net ${F0.surface.u.count} x ${F0.surface.v.count}`,
          );
          // row 5, first: the stringer plan is square (x_i,c-1 = x_i,c)
          const [nu, nw] = [F0.surface.u.count, F0.surface.v.count];
          let sq = 0;
          for (let i = 0; i < nu; i++)
            sq = Math.max(
              sq,
              Math.abs(
                F0.surface.cw[4 * (i * nw + (nw - 1) / 2 - 1)]! -
                  F0.surface.cw[4 * (i * nw + (nw - 1) / 2)]!,
              ),
            );
          say(`row 5 (first): max |x_i,c-1 - x_i,c| over ${nu} columns = ${e2(sq)}`);
          const ss = footS(run, F0, FOOT_X);
          const edge = (net: Heights['surface']): number[] =>
            ss.map((s) =>
              s === null
                ? NaN
                : (({ fill, panel: p }) => fill - p)(footReader(run, { ...F0, surface: net })(s)),
            );
          const series: number[][] = [];
          const ladder: number[][] = [];
          const res = fitFill(
            F0,
            {
              data,
              beta,
              extra: Number(process.env.FF2_EXTRA ?? 0),
              points: authoredPoints(run),
              ...(E2ON ? { end: endRule } : {}),
              reserved: reservedOf(run, which, 10),
              onPass: (_, net, forced) => (forced ? ladder : series).push(edge(net)),
            },
            say,
          );
          const Fw: Heights = { ...F0, surface: res.net };
          const net = res.net;
          const last = res.passes[res.passes.length - 1]!;
          const hcm =
            (net.u.knots[net.u.knots.length - 4]! - net.u.knots[net.u.knots.length - 5]!) *
            run.half;
          say(
            `passes ${res.passes.length}; controls ${res.nu0} x ${res.nw0} -> ${net.u.count} x ${net.v.count}; refused spans ${res.refused.length}`,
          );
          for (const r of res.refused.slice(0, 12))
            say(
              `  refused: error ${e2(r.err)} at x ${f(r.x, 2)}, y ${f(r.y, 2)}, spans ${e2(r.uSpan)} (u) x ${e2(r.wSpan)} (w)`,
            );
          // corners, from geom's own derivatives (independent of the rows' coefficients), and the stringer
          const [sN, sT] = [F0.sN, F0.sT];
          for (const [nm, u, lam, sg] of [
            ['nose', sN, 1 / (2 * sN), 1],
            ['tail', sT, 1 / (2 * (1 - sT)), -1],
          ] as const) {
            const d = surfaceDerivatives(net, u, 0, 2);
            say(
              `corner ${nm}+: C1 ${e2(d.Su.z + sg * lam * d.Sv.z)} (Z_u ${e2(d.Su.z)}, lam Z_w ${e2(lam * d.Sv.z)}); C2 ${e2(d.Suu.z - lam * lam * d.Svv.z)} (Z_uu ${e2(d.Suu.z)}, lam^2 Z_ww ${e2(lam * lam * d.Svv.z)})`,
            );
          }
          let st = 0;
          for (const u of uGrid(sN, sT, 400))
            st = Math.max(st, Math.abs(surfaceDerivatives(net, u, 0.5, 1, { v: 'left' }).Sv.z));
          say(`stringer: max |Z_w(u, 1/2-)| ${e2(st)} (z_y = 0 there, x_w = 0)`);
          // rows 1, 1b, 4: the end slope at the foot
          const ser = FOOT_X.map((_, k) => series.map((v) => v[k]!));
          const dep = depthReader(run, Fw);
          const read = footReader(run, Fw);
          const g1 = (x: number, y: number, z: number): number => z - gate(x, y);
          const g2 = (x: number, y: number, z: number): number => z - panel(x, y);
          const rowFail: string[] = [];
          FOOT_X.forEach((fx, k) => {
            const s = ss[k];
            if (s === null || s === undefined) return say(`foot x ${fx}: no foot point`);
            const r = read(s);
            const [a, b] = [secantOf(net, Fw, s, OWNS, g1), secantOf(net, Fw, s, OWNS, g2)];
            const [d1, d2] = [dep(s, 0.25), dep(s, 0.5)];
            const hist = ser[k]!.map(e2).join(' -> ');
            say(
              `foot x ${fx}: edge slope error (fill less panel, along -n) ${e2(r.fill - r.panel)}; passes ${hist}; 0.25 in ${e2(d1.fill - d1.panel)}, 0.5 in ${e2(d2.fill - d2.panel)}; secant over 0.25: vs gate ${e2(a.secant)} (edge ${e2(a.edge)}, in ${e2(a.inner)}), vs panel ${e2(b.secant)}; foot e ${e2(r.e)}; nearest fill corner ${f(r.corner, 2)} cm; Markov indicator 18 delta / h ${e2((18 * last.outside) / hcm)} (delta ${e2(last.outside)}, h ${f(hcm, 4)} cm)`,
            );
            if (k < 3) {
              if (!(Math.abs(a.secant) <= 0.04)) rowFail.push(`1 (secant at x ${fx})`);
              const p = ser[k]!;
              const [l1, l2] = [Math.abs(p[p.length - 1]!), Math.abs(p[p.length - 2] ?? NaN)];
              if (!(l1 <= 0.04) || (p.length > 1 && l1 > 1.1 * l2))
                rowFail.push(`1b (x ${fx}: ${e2(l2)} -> ${e2(l1)})`);
            }
            if (!(Math.abs(d1.fill - d1.panel) <= 7e-3) && k < 3)
              rowFail.push(`4 (0.25 in at x ${fx})`);
            if (!(Math.abs(d2.fill - d2.panel) <= 7e-3) && k < 3)
              rowFail.push(`4 (0.5 in at x ${fx})`);
          });
          // DIAGNOSTIC (not a row): the slope error's profile in from the edge, and the forced end-span ladder
          FOOT_X.slice(0, 3).forEach((fx, k) => {
            const s = ss[k];
            if (s === null || s === undefined) return;
            const prof = [0.02, 0.05, 0.1, 0.25, 0.5].map((d) => {
              const q = dep(s, d);
              return `${d}: ${e2(q.fill - q.panel)}`;
            });
            say(`diagnostic, slope error in from the edge at foot x ${fx}: ${prof.join(', ')}`);
          });
          if (res.forced.length > 0) {
            const lastU = (n: Heights['surface']): number =>
              (n.u.knots[n.u.knots.length - 4]! - n.u.knots[n.u.knots.length - 5]!) * run.half;
            say(
              `diagnostic, forced bisections of the last tail u span (edge slope error at foot x ${FOOT_X.join(' / ')}); formal last pass: ${series[series.length - 1]!.map(e2).join(' / ')}, last span ${f(lastU(net), 4)} cm of outline`,
            );
            res.forced.forEach((n, e) =>
              say(
                `  forced ${e + 1}: ${ladder[e]!.map(e2).join(' / ')}; last span ${f(lastU(n), 4)} cm; foot e ${FOOT_X.map((_, k) => (ss[k] == null ? 'n/a' : e2(footReader(run, { ...F0, surface: n })(ss[k]!).e))).join(' / ')}`,
              ),
            );
          }
          // row 3: E6 against the panel, and against the gate (rays in the strips) along plan lines x = const
          const E6 = againstAuthored(Fw, panel, run.to, run.half, STATION_X);
          const at = heightOver(net, [sN, sT, 0, 0.5]);
          const line = (x: number, tgt: (x: number, y: number) => number): number => {
            let m = 0;
            for (let k = 0; k <= 60; k++) {
              const y = ((widthAt(run.rr.half.dense, x) - 0.1) * k) / 60;
              const z = at(x, y);
              if (z !== null && Math.abs(z - tgt(x, y)) > Math.abs(m)) m = z - tgt(x, y);
            }
            return m;
          };
          for (const x of STATION_X) {
            const [vp, vg] = [
              E6.stations.find((q) => q.name === `tail x ${x}`)?.max ?? NaN,
              line(x, gate),
            ];
            say(
              `E6 at tail x ${x}: against the panel ${e2(vp)}; x-line against the gate ${e2(vg)}; against the panel x-line ${e2(line(x, panel))}`,
            );
            if (x >= 0.5 && x <= 3 && !(Math.abs(vg) <= CLEAN_BUDGET.endThickness))
              rowFail.push(`3 (x ${x})`);
          }
          const fold = foldsOf(Fw, run.half);
          say(
            `row 6: ${fold.line.trim()}; gated (plan-wrong anywhere, flips outside the corner zones) ${fold.outside}`,
          );
          if (fold.outside > 0) rowFail.push('6');
          if (fold.cornerReach > 1.1e-2)
            rowFail.push(`6 (corner flips reach ${e2(fold.cornerReach)} cm of outline)`);
          if (process.env.FF2_FOLDS === '1')
            locateFolds(
              {
                net,
                sN: Fw.sN,
                sT: Fw.sT,
                half: run.half,
                planSign: planSign(net),
                outline: run.rr.half.dense,
              },
              say,
            );
          if (sq > 0) rowFail.push('5');
          if (!(last.outside <= CLEAN_BUDGET.curveFit))
            rowFail.push(`2 (${e2(last.outside)} outside refused spans at x <= 10)`);
          if (net.u.count - res.nu0 > 20 || (net.v.count - res.nw0) / 2 > 6)
            rowFail.push(`9 (${net.u.count - res.nu0} U, ${(net.v.count - res.nw0) / 2} W pairs)`);
          // rung 2b-1 rows: B1 (no refusal inside the authored range), B2 (E2 met at the tail end span; no F9)
          for (const r of res.refused)
            if (r.x >= x0 && r.x <= x1)
              rowFail.push(`B1 (refusal inside the authored range at x ${f(r.x, 2)})`);
          const tailE = last.ends?.tail;
          const lim = CLEAN_BUDGET.endThickness / 2;
          if (tailE !== undefined && !(tailE.e2 <= lim))
            rowFail.push(`B2 (E2 ${e2(tailE.e2)} at the tail end span over ${lim})`);
          if (res.stop === 'F9')
            rowFail.push('B2 (F9 signature: E2 rose while the edge height fell: STOP)');
          say(
            `2b-1: U ${res.nu0} -> ${net.u.count} (${net.u.count - res.nu0} inserted), W pairs ${(net.v.count - res.nw0) / 2}; tail E2 at the stop ${tailE === undefined ? 'n/a (rule off)' : e2(tailE.e2) + ' at x ' + f(tailE.x, 2) + ', y ' + f(tailE.y, 2) + ' (inside the corner zone ' + e2(tailE.e2In) + ')'}; E2 refusals ${res.e2Refused.length}${res.e2Refused.map((s) => '; ' + s).join('')}; guard-blocked ${res.guarded.length}${res.guarded
              .slice(0, 4)
              .map((s) => '; ' + s)
              .join('')}; loop stop ${res.stop}`,
          );
          for (const [k, v] of Object.entries(last.reserved))
            say(
              `reserved ${k} (not chased): largest residual ${e2(v.max)} at x ${f(v.x, 2)}, y ${f(v.y, 2)}`,
            );
          const ms = res.passes.reduce((a, p) => a + p.ms.data + p.ms.prep + p.ms.solve, 0);
          say(
            `row 8: ${res.passes.length} passes, fit time (data + prepare + solve) ${f(ms, 0)} ms in the vitest runner (about 5x inflated); last pass: data ${f(last.ms.data, 0)}, prepare ${f(last.ms.prep, 0)}, solve ${f(last.ms.solve, 0)} ms; whole test ${f(performance.now() - t0, 0)} ms`,
          );
          say(`ROWS NOT MET: ${rowFail.length === 0 ? 'none' : rowFail.join('; ')}`);
          emit(`fit-${name}-${tag}${SUFFIX}.txt`, out.join('\n'));
          emit(
            `summary-${tag}${SUFFIX}.txt`,
            out
              .filter((l) => /^(#|passes|row|foot x|E6|corner|ROWS|2b-1|reserved)/.test(l))
              .map((l) => `${name}: ${l}`)
              .join('\n'),
          );
        }, 3_600_000);
});
