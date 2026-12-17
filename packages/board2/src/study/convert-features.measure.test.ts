// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rungs R0 and R1 of docs/design/convert-features.md (section 6). A study, run on demand, one part at a time:
 *
 *   COMPILE_STUDY=1 CLEAN_SOURCE=native CONVERT_PART=<report|channels> COMPILE_OUT=<dir> \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/convert-features.measure.test.ts
 *
 * ===== R0, part `report` (written before the first run) =====
 * What: the report harness (convert/convert-report.ts) on Shortboard, Funboard, Longboard, no new geometry. The ring's
 * deviation from today's mesh is read on the ring convert-k2.md read (clean-ends.measure.test.ts defaults: footTie g2,
 * no foot tangent) and again on the device ring the fills use (footTie g1, foot tangent); the fills are the family run's
 * (`boardRunOf`, `base(which)`, defaults).
 * Prediction (A): the harness calls the same code as the two older tests (the ring-mesh helpers were moved unchanged
 * into test-support/clean-ring-mesh.ts), so every number is reproduced to the digits printed.
 * Falsifier (the note's, section 6, R0): the run fails if any of these is not reproduced to 3 digits.
 *   - Ring rows, region `all` (cm, max / p95): Funboard ring to mesh 0.0532 / 0.0041 and mesh to ring 0.0495 / 0.0046;
 *     Longboard ring to mesh 0.0610 / 0.0047 and mesh to ring 0.0698 / 0.0038; the other regions of convert-k2.md (B).
 *   - Default clean-family body against the authored panel (cm): Shortboard deck -2.71e-3 bottom -6.37e-3;
 *     Funboard deck -7.80e-3 bottom -2.50e-2; Longboard deck -1.12e-2 bottom -8.33e-3.
 * On a miss: stop and report, tune nothing.
 *
 * ===== R1, part `channels` (written before the first run; CONVERT_FEATURES=1 CONVERT_PART=channels) =====
 * What: the asymmetric board's plus half as a mirror board (`mirrorPlusOf`), its two channels (count 2, width 0.8, pitch
 * 1.2, railInset 3, depth 0.3 over x 70 to 150) as the term diag(a) H of the bottom net (convert/convert-features.ts):
 * B = today's bottom fill; H fitted by `fitFill` (geom's solver) to the channels' shape at the authored peak depth with the
 * first three W rows at each foot held at zero; W refined at the foot and over the swept band before the fit, at the
 * spacings of CONVERT_SPACINGS (cm of y, default 0.4, 0.2, 0.1); a the depth law fitted by `approximateCurve` on U.
 * The original is the authored panel plus today's relief (`compileRelief`, the engine's own, as the oracle).
 * Prediction (A, the note's section 2): the channel bump has a curvature step of 15 /cm at each edge, so a W span h rounds
 * it by about J h^2 / 24: 0.1 at h 0.4, 0.025 at 0.2, 0.006 at 0.1 cm. The feature gate (0.1 of the 0.3 peak, so 0.03 cm)
 * is therefore not met at 0.4, is met at 0.2 to 0.1, with the W count between 2x and 3x of today's at 0.1 (about 30 extra W
 * spans per side) and 4k to 7k more controls. The found peak depth equals the authored 0.3 to within the gate. No flip.
 * The curvature sign changes in the feature band: no more than the closed form's, whose count I do not predict.
 * Falsifier (the note's, R1): the run STOPS and reports if any of these holds.
 *   - the feature gate is unmet at every spacing whose W count is within 3x of today's (owner call 4 then decides);
 *   - the zero rows reach the channel: the Greville abscissa of the third W control (row 2) lies farther from the foot,
 *     in cm of y, than the channel's near edge does, at any x of the support;
 *   - the fill ripples: more curvature sign changes in the feature band than the closed form's, in any column.
 * Nothing is tuned: a miss is reported with its numbers.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { compileRelief } from '../trim/relief';
import { registerStudyBoard, stats, studyBoard } from './test-support/boards';
import { CONVERSION_BUDGET, FEATURE_GATE } from './test-support/clean-budget';
import { FEATURES_STUDY } from './test-support/clean-native';
import { channelsReach, featureLaw, fitTerm, mirrorPlusOf } from './test-support/convert-features';
import type { FittedTerm } from './test-support/convert-features';
import { RING_LINES, runRing } from './test-support/clean-ends';
import type { RingRun } from './test-support/clean-ends';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { boardRunOf, seamsCacheOf } from './test-support/clean-run';
import { e2, foldsOf } from './test-support/clean-gates';
import { kernelOf } from './test-support/strip';
import { fillReport, renderReport, ringDeviation } from './test-support/convert-report';
import type { ConvertReport, CornerS } from './test-support/convert-report';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const PART = process.env.CONVERT_PART ?? 'report';
const OUT = process.env.COMPILE_OUT;
const env = (n: string, d: string): string => process.env[n] ?? d;

function emit(file: string, text: string): void {
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, file), text + '\n', { flag: 'a' });
  } else console.log(text);
}

/** The rows R0 must reproduce: [region, direction] to [max, p95] (convert-k2.md, section B). */
const K2: Record<string, Record<string, [number, number]>> = {
  funboard: {
    'nose|ring to mesh': [0.0304, 0.0267],
    'nose|mesh to ring': [0.0307, 0.029],
    'rails|ring to mesh': [0.0268, 0.0031],
    'rails|mesh to ring': [0.0273, 0.0025],
    'corners|ring to mesh': [0.0225, 0.0184],
    'corners|mesh to ring': [0.0211, 0.0172],
    'tail|ring to mesh': [0.0532, 0.0086],
    'tail|mesh to ring': [0.0495, 0.0084],
    'all|ring to mesh': [0.0532, 0.0041],
    'all|mesh to ring': [0.0495, 0.0046],
  },
  longboard: {
    'nose|ring to mesh': [0.0579, 0.0478],
    'nose|mesh to ring': [0.0698, 0.0575],
    'rails|ring to mesh': [0.061, 0.004],
    'rails|mesh to ring': [0.0684, 0.0025],
    'corners|ring to mesh': [0.055, 0.0436],
    'corners|mesh to ring': [0.0549, 0.0447],
    'tail|ring to mesh': [0.0093, 0.0031],
    'tail|mesh to ring': [0.0069, 0.0011],
    'all|ring to mesh': [0.061, 0.0047],
    'all|mesh to ring': [0.0698, 0.0038],
  },
};

/** The default clean-family body rows (cm, as e2 prints them). */
const FAMILY_BODY: Record<string, [string, string]> = {
  shortboard: ['-2.71e-3', '-6.37e-3'],
  funboard: ['-7.80e-3', '-2.50e-2'],
  longboard: ['-1.12e-2', '-8.33e-3'],
};

study('conversion rungs R0 and R1 (docs/design/convert-features.md, section 6)', () => {
  it.runIf(PART === 'report')(
    'R0: the report on the boards that already work',
    () => {
      const boards = JSON.parse(
        env('CONVERT_BOARDS', '["shortboard","funboard","longboard"]'),
      ) as string[];
      const misses: string[] = [];
      for (const name of boards) {
        const run = boardRunOf(name);
        const K = kernelOf(studyBoard(name));
        // the default fill's corners, as the ENDS_CONVERT block read them
        const F0 = heightsOf(run.band, run.rr.pb.O, {
          ...run.base('deck'),
          ties: 'g0',
          refine: 'off',
        });
        const cs: CornerS = { sN: F0.sN, sT: F0.sT, half: run.half };
        // the ring as convert-k2 read it (g2 foot, no foot tangent) and the device ring the fills use
        const g2: RingRun = runRing({
          board: name,
          ...RING_LINES,
          contours: 'lines',
          metric: 'scaled',
          skirt: 1,
          footTie: 'g2',
          footTangent: false,
        });
        const seamsFor = seamsCacheOf();
        const fills: Heights[] = (['deck', 'bottom'] as const).map((w) =>
          heightsOf(run.band, run.rr.pb.O, run.base(w)),
        );
        const fillReports = fills.map((F) => fillReport(run, F, seamsFor));
        const reports: [string, ConvertReport][] = [];
        for (const [tag, rr] of [
          ['ring as convert-k2 (g2 foot)', g2],
          ['device ring (g1 foot + tangent), as the fills', run.rr],
        ] as const) {
          const d = ringDeviation({ band: rr.ring.band, half: rr.half, pb: rr.pb }, K, cs);
          reports.push([
            tag,
            {
              board: name,
              ringTag: tag,
              cornerS: cs,
              ring: d.rows,
              meshVertices: d.meshVertices,
              fills: fillReports,
              featureGate: [],
            },
          ]);
        }
        for (const [, r] of reports) emit('report.md', renderReport(r).join('\n'));
        // the falsifier
        const want = K2[name];
        if (want !== undefined)
          for (const x of reports[0]![1].ring) {
            const w = want[`${x.region}|${x.direction}`]!;
            if (Math.abs(x.max - w[0]) > 5e-5 || Math.abs(x.p95 - w[1]) > 5e-5)
              misses.push(`${name} ${x.region} ${x.direction}: ${x.max} / ${x.p95} against ${w}`);
          }
        const fb = FAMILY_BODY[name];
        if (fb !== undefined)
          fillReports.forEach((r, i) => {
            if (e2(r.body) !== fb[i])
              misses.push(`${name} ${r.which} body ${e2(r.body)} against ${fb[i]}`);
          });
      }
      emit('report.md', `R0 misses: ${misses.length === 0 ? 'none' : misses.join('; ')}`);
      expect(misses).toEqual([]);
    },
    3_600_000,
  );
  it.runIf(PART === 'channels')(
    'R1: the asymmetric board plus half, channels as a term of the bottom net',
    () => {
      expect(FEATURES_STUDY, 'run with CONVERT_FEATURES=1').toBe(true);
      const T0 = performance.now();
      const asym = studyBoard('asymmetric');
      registerStudyBoard('asym-plus', mirrorPlusOf(asym, 'asym-plus'));
      const run = boardRunOf('asym-plus');
      const board = run.board;
      const feature = board.features.find((f) => f.enabled && f.kind === 'channels')!;
      const wOf = run.sec.width;
      const law = featureLaw(feature, wOf);
      const relief = compileRelief(board.features, [wOf, wOf])!;
      const rel = new Float64Array(3);
      const reliefAt = (x: number, y: number): number => {
        relief(x, y, rel);
        return rel[0]!;
      };
      const panel = (x: number, y: number): number => run.sec.height('bottom', x, y);
      const original = (x: number, y: number): number => panel(x, y) + reliefAt(x, y);
      const tBase = performance.now();
      const base = heightsOf(run.band, run.rr.pb.O, run.base('bottom'));
      const msBase = performance.now() - tBase;
      const W0 = base.surface.v.count;
      const U0 = base.surface.u.count;
      emit(
        'channels.md',
        `## R1 channels: asym-plus (asymmetric plus half as a mirror board)\n\nToday's bottom fill (B): ${U0} x ${W0} controls (U x W, both sides), build ${msBase.toFixed(0)} ms; ring ${run.rr.ms.native.toFixed(0)} + ${run.rr.ms.ring.toFixed(0)} ms; authored peak ${law.peak}, support x ${law.from} to ${law.to}, channels reach ${channelsReach(feature)} cm from the outline\n`,
      );
      const spacings = JSON.parse(env('CONVERT_SPACINGS', '[0.4,0.2,0.1]')) as number[];
      const refine = env('CONVERT_REFINE', '0') === '1';
      const cap = Number(env('CONVERT_CAP', '1'));
      const uRange = (S: NurbsSurface): [number, number] => {
        let [lo, hi] = [Infinity, -Infinity];
        const [a, b] = [S.u.knots[0]!, S.u.knots[S.u.knots.length - 1]!];
        for (let i = 0; i <= 4000; i++) {
          const u = a + ((b - a) * i) / 4000;
          const x = surfacePoint(S, u, 0).x;
          if (x >= law.from && x <= law.to) {
            lo = Math.min(lo, u);
            hi = Math.max(hi, u);
          }
        }
        return [lo, hi];
      };
      // sign changes of a column's curvature across, in a band, by the same 3-point polyline formula on both surfaces
      const deads = JSON.parse(env('CONVERT_DEAD', '[0.05,0.5,2]')) as number[];
      const changes = (
        pts: [number, number][],
        keep: (y: number) => boolean,
        dead: number,
      ): number => {
        let n = 0;
        let last = 0;
        for (let k = 1; k + 1 < pts.length; k++) {
          const [y0, z0] = pts[k - 1]!;
          const [y1, z1] = pts[k]!;
          const [y2, z2] = pts[k + 1]!;
          if (!keep(y1)) continue;
          const ax = y1 - y0;
          const bx = y2 - y1;
          const slopeA = (z1 - z0) / ax;
          const slopeB = (z2 - z1) / bx;
          const kappa = (slopeB - slopeA) / (0.5 * (ax + bx));
          if (Math.abs(kappa) < dead) continue;
          const sg = Math.sign(kappa);
          if (last !== 0 && sg !== last) n++;
          last = sg;
        }
        return n;
      };
      const measure = (spacing: number, T: FittedTerm): string[] => {
        const S = T.S;
        const [u0, u1] = uRange(S);
        const nu = 500;
        const nw = 1601;
        let worst = 0;
        let worstAt = '';
        let hOnly = 0;
        let bOnly = 0;
        let found = 0;
        const scs = deads.map(() => ({ sc: 0, orig: 0, more: 0, cols: 0, maxS: 0, maxO: 0 }));
        const fine = { pairs: 0, flips: 0, planWrong: 0 };
        const coarse = { pairs: 0, conv: 0, orig: 0 };
        const gp = new Float64Array(3);
        let zeroReach = { worst: -Infinity, at: NaN };
        for (let i = 0; i < nu; i++) {
          const u = u0 + ((u1 - u0) * i) / (nu - 1);
          const pS: [number, number][] = [];
          const pO: [number, number][] = [];
          let x = NaN;
          for (let j = 0; j < nw; j++) {
            const w = (0.5 * j) / (nw - 1);
            const p = surfacePoint(S, u, w);
            const b = surfacePoint(T.B, u, w);
            x = p.x;
            const o = original(p.x, p.y);
            const e = p.z - o;
            if (Math.abs(e) > worst) {
              worst = Math.abs(e);
              worstAt = `x ${p.x.toFixed(2)} y ${p.y.toFixed(3)}`;
            }
            hOnly = Math.max(hOnly, Math.abs(p.z - b.z - reliefAt(p.x, p.y)));
            bOnly = Math.max(bOnly, Math.abs(b.z - panel(p.x, p.y)));
            found = Math.max(found, p.z - b.z);
            pS.push([p.y, p.z]);
            pO.push([p.y, o]);
          }
          const yOut = wOf(x);
          const lo = yOut - channelsReach(feature) - 0.3;
          const hi = yOut - (feature.kind === 'channels' ? feature.railInset : 0) + 0.3;
          const keep = (y: number): boolean => y >= lo && y <= hi;
          // the same count at foldScan's spacing (121 samples across the whole of w): a 0.8 cm channel with a slope of
          // 49 degrees at its edges turns the normal by 98 degrees within 0.4 cm, so the count is read on the closed form too
          {
            let pc: [number, number, number] | null = null;
            let po: [number, number, number] | null = null;
            for (let j = 0; j <= 60; j++) {
              const w = j / 120;
              const d = surfaceDerivatives(S, u, w, 1);
              const nc: [number, number, number] = [
                d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
                d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
                d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
              ];
              const lc = Math.hypot(...nc);
              const nC: [number, number, number] = [nc[0] / lc, nc[1] / lc, nc[2] / lc];
              run.sec.panel('bottom', d.S.x, d.S.y, gp);
              relief(d.S.x, d.S.y, rel);
              const gx = gp[1]! + rel[1]!;
              const gy = gp[2]! + rel[2]!;
              const lo2 = Math.hypot(gx, gy, 1);
              const nO: [number, number, number] = [-gx / lo2, -gy / lo2, 1 / lo2];
              if (pc !== null && po !== null) {
                coarse.pairs++;
                if (pc[0] * nC[0] + pc[1] * nC[1] + pc[2] * nC[2] < 0) coarse.conv++;
                if (po[0] * nO[0] + po[1] * nO[1] + po[2] * nO[2] < 0) coarse.orig++;
              }
              pc = nC;
              po = nO;
            }
          }
          deads.forEach((dead, di) => {
            const sc = scs[di]!;
            const cs = changes(pS, keep, dead);
            const co = changes(pO, keep, dead);
            sc.cols++;
            sc.sc += cs;
            sc.orig += co;
            sc.maxS = Math.max(sc.maxS, cs);
            sc.maxO = Math.max(sc.maxO, co);
            if (cs > co) sc.more++;
          });
          // normal flips and plan sense at a spacing across that resolves the channel (about 0.02 cm of y)
          let prev: [number, number, number] | null = null;
          for (let j = 0; j < nw; j++) {
            const d = surfaceDerivatives(S, u, (0.5 * j) / (nw - 1), 1);
            const nx = d.Su.y * d.Sv.z - d.Su.z * d.Sv.y;
            const ny = d.Su.z * d.Sv.x - d.Su.x * d.Sv.z;
            const nz = d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
            const l = Math.hypot(nx, ny, nz);
            const n: [number, number, number] = [nx / l, ny / l, nz / l];
            if (nz < 0) fine.planWrong++;
            if (prev !== null) {
              fine.pairs++;
              if (prev[0] * n[0] + prev[1] * n[1] + prev[2] * n[2] < 0) fine.flips++;
            }
            prev = n;
          }
          // the zero rows' reach: the Greville abscissa of control 2, in cm of y from the foot, against the channel's near edge
          const g2 = (T.S.v.knots[3]! + T.S.v.knots[4]! + T.S.v.knots[5]!) / 3;
          const yFoot = surfacePoint(S, u, 0).y;
          const reach = yFoot - surfacePoint(S, u, g2).y;
          const nearEdge = yFoot - (yOut - (feature.kind === 'channels' ? feature.railInset : 0));
          if (reach - nearEdge > zeroReach.worst) zeroReach = { worst: reach - nearEdge, at: x };
        }
        // whole fill against the original (both sides; the minus half is the mirror)
        const eAll: number[] = [];
        const eB: number[] = [];
        const [a, b] = [S.u.knots[0]!, S.u.knots[S.u.knots.length - 1]!];
        for (let i = 0; i <= 1200; i++)
          for (let j = 0; j <= 100; j++) {
            const p = surfacePoint(S, a + ((b - a) * i) / 1200, (0.5 * j) / 100);
            const q = surfacePoint(T.B, a + ((b - a) * i) / 1200, (0.5 * j) / 100);
            const o = original(p.x, p.y);
            eAll.push(Math.abs(p.z - o));
            eB.push(Math.abs(q.z - o));
          }
        const stAll = stats(eAll);
        const stB = stats(eB);
        const folds = foldsOf({ ...base, surface: S }, run.half);
        const foldsB = foldsOf({ ...base, surface: T.B }, run.half);
        const gate = Math.min(FEATURE_GATE.share * law.peak, FEATURE_GATE.cm);
        const Wn = S.v.count;
        // the plan is B's: x, y unchanged
        return [
          `### spacing ${spacing} cm${refine ? ` (refine on, cap x${cap})` : ''}`,
          '',
          ...T.log.map((l) => `- ${l}`),
          '',
          `| quantity | value | tag |`,
          `| --- | ---: | --- |`,
          `| W count (both sides) / today's | ${Wn} / ${W0} = ${(Wn / W0).toFixed(2)}x (stop-rule 3x: ${Wn <= 3 * W0 ? 'within' : 'OVER'}) | M |`,
          `| U count / today's | ${S.u.count} / ${U0} | M |`,
          `| controls / today's | ${S.u.count * Wn} / ${U0 * W0} (+${S.u.count * Wn - U0 * W0}) | M |`,
          `| feature gate: worst of |converted - original| over the support (cm) | ${e2(worst)} at ${worstAt}; limit ${gate} (PROPOSED): ${worst <= gate ? 'MET' : 'NOT MET'} | M |`,
          `|   of which the term alone: |S - B - relief| (cm) | ${e2(hOnly)} | M |`,
          `|   of which B alone against the panel (cm) | ${e2(bOnly)} | M |`,
          `| found peak depth S - B (cm) against authored | ${found.toFixed(4)} against ${law.peak} (${(found - law.peak).toExponential(2)}) | M |`,
          `| CONVERSION_BUDGET, whole bottom against panel + relief | max ${stAll.max.toFixed(4)} (<= ${CONVERSION_BUDGET.maxDeviation}: ${stAll.max <= CONVERSION_BUDGET.maxDeviation ? 'yes' : 'NO'}), p95 ${stAll.p95.toFixed(4)} (<= ${CONVERSION_BUDGET.typicalDeviation}: ${stAll.p95 <= CONVERSION_BUDGET.typicalDeviation ? 'yes' : 'NO'}); B alone max ${stB.max.toFixed(4)} p95 ${stB.p95.toFixed(4)} | M |`,
          `| plan-wrong (foldScan, 121 samples across w) / normal flips by its definition (gated, corner zones) | ${folds.cornerPlanWrong} / ${folds.outside} (${folds.cornerFlips}); B alone ${foldsB.outside} (${foldsB.cornerFlips}) | M |`,
          `| the same flip count on 500 columns at foldScan's spacing: converted ${coarse.conv}, closed form ${coarse.orig}, of ${coarse.pairs} pairs | | M |`,
          `| normal flips at about 0.02 cm of y across (${fine.pairs} pairs), wrong-sense normals | ${fine.flips}, ${fine.planWrong} | M |`,
          ...deads.map((dead, di) => {
            const sc = scs[di]!;
            return `| curvature sign changes in the feature band, dead band ${dead} /cm: converted total / closed form total over ${sc.cols} columns (max per column ${sc.maxS} / ${sc.maxO}; columns with more than the closed form ${sc.more}) | ${sc.sc} / ${sc.orig} | M |`;
          }),
          `| zero rows: Greville of row 2 from the foot less the channel's near edge from the foot, cm (negative: inside), worst at x ${zeroReach.at.toFixed(1)} | ${zeroReach.worst.toExponential(2)} | M |`,
          `| depth law a: fit max error (peak 1) / largest control farther than 8 cm outside the support | ${e2(T.lawFit)} / ${e2(T.lawOutside)} | M |`,
          `| run time: fit ${(T.ms.fit / 1000).toFixed(1)} s (${T.passes} passes), sum ${T.ms.sum.toFixed(0)} ms | | M |`,
          '',
        ];
      };
      for (const spacing of spacings) {
        const T = fitTerm(base, run.rr.pb.O, law, wOf, {
          spacing,
          refine,
          cap,
          q: Number(env('CONVERT_Q', '4')),
          margin: Number(env('CONVERT_MARGIN', '0.5')),
          pad: Number(env('CONVERT_PAD', '8')),
          zeroRows: 3,
        });
        const lines = measure(spacing, T);
        emit('channels.md', lines.join('\n'));
        if (T.S.v.count > 3 * W0) break;
      }
      emit('channels.md', `total ${((performance.now() - T0) / 1000).toFixed(0)} s`);
    },
    7_200_000,
  );
});
