// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rungs R0 and R1 of docs/design/convert-features.md (section 6). A study, run on demand, one part at a time:
 *
 *   COMPILE_STUDY=1 CLEAN_SOURCE=native CONVERT_PART=<report|channels|channels-criterion> COMPILE_OUT=<dir> \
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
 *
 * ===== R1c, part `channels-criterion` (written before the first run; CONVERT_FEATURES=1 CONVERT_PART=channels-criterion) =====
 * What: the same term as R1 (B + diag(a) H, W refined only, to CONVERT_SPACINGS, default 0.1 and for comparison 0.2; U not
 * refined) judged by the criterion of docs/design/convert-decisions-1.md section A with the owner's answers of section D
 * (CHANNEL_CRITERION in test-support/clean-budget.ts, proposed values), per column (500 columns over the support, 1601
 * samples across, at most 0.03 cm apart in the band) across the band, against the closed form (authored panel plus the
 * engine's own relief). c_ref is the closed form's curvature along the same column; the converted bottom and the closed form
 * are read by the same 3-point formulas. The jump lines of c_ref are a channel's edges, at distances railInset + width/2 +
 * k pitch -+ width/2 from the outline (3.0, 3.8, 4.2, 5.0 cm). A zone is within 2 local W spans (cm of y) of a line.
 *   1. the height gate: |converted - original| <= min(0.1 peak, 0.03 cm) over the support;
 *   2. outside the zones: |c - c_ref| <= 0.5 /cm and the slope angle differs by <= 1 degree;
 *   3. inside the zones: slope angle <= 7 degrees, height wiggle <= 0.005 cm (the deviation less its straight trend across
 *      the run of zone samples);
 *   4. reported: lobe amplitude (/cm, zone samples at least half a span from the line), zone width (cm), the farthest
 *      distance from a line at which |c - c_ref| > 0.5, both wiggles, B alone against the panel outside the zones.
 * Also: control count against today's, run time, normal flips and wrong-sense normals by the closed-form comparison (the
 * converted count against the closed form's, at the same 0.02 cm sampling; foldScan's count is not used), the term's miss
 * H against its own data past the support's ends (the 3.7e-2 of R1 near x 150.7 to 151.2: reported, not a gate inside the
 * support), and the depth edits: the law's end control moved (end key s 150 to 153 and to 156; the 130 key dragged to
 * 150 with the end at 156; the start key 70 to 64; the 100 key dragged to 70 with the start at 64), a refitted on the same
 * U, H not refitted, the gate re-read against the edited closed form over the edited support.
 * Prediction (A):
 *   - gate (1) met at 0.1 (about 2.3e-2, R1's number) and at 0.2 (about 2.5e-2), the term alone (the base is 4e-3 off).
 *   - the lobes beside each line are 2 to 4 /cm (H1) and decay by about 0.27 per span: the zone slope wiggle is 4 to 7
 *     degrees at 0.1 and the height wiggle 0.02 to 0.04 mm, so item 3 is met, narrowly on the slope. The farthest distance
 *     from a line at which |c - c_ref| > 0.5 is about one span (0.1), inside the zone, in the columns away from the ramps.
 *   - Item 2 is the one I expect to trip, in the columns where the depth law bends (the ramps and their ends, x about 95 to
 *     140): the column-scaling product error (R1: 2e-2 at x 133, 7 per cent of the 0.3 peak) is a smooth multiple of the
 *     channel shape, so it adds about 7 per cent of 7.5 to 15 /cm = 0.5 to 1 /cm of curvature and up to 7 per cent of the
 *     49 degree flank slope = 3 to 4 degrees at the flanks (they lie 0.17 from an edge: inside the zone at 0.1, outside at
 *     0.05; so the slope miss lands in the zone bound of 7, and the 1 degree bound is tripped by the same error in the
 *     flat-to-flank stretch beyond 2 spans). I predict item 2 fails (curvature up to about 1 /cm, slope a few degrees) at
 *     x about 125 to 140 and passes at the others; I do not predict where else.
 *   - zero rows and zero extra normal flips as R1 (the third W control 0.8 to 1.0 cm inside the near edge; no wrong-sense
 *     normal; no more flips than the closed form).
 *   - depth edits: the end key moved to 153 or 156 keeps the gate (a is under 0.1 where H misses by 3.7e-2, so the added
 *     miss is under 4e-3); dragging the 130 key to 150 (the plateau reaching the end) puts a near 1 over x 150 to 151.2 where
 *     H misses by 3.7e-2, so the gate FAILS there (about 3e-2 to 3.7e-2): U refinement near the support's end is needed for
 *     that edit and not for the simple end move. The start end: not predicted (H was fitted with the same taper).
 * Falsifier (the run STOPS and reports, nothing tuned):
 *   - the gate is unmet at 0.1;
 *   - any column has an outside-zone sample with |c - c_ref| > 0.5 or a slope difference > 1 degree;
 *   - any column has an in-zone slope difference > 7 degrees or a height wiggle > 0.005 cm;
 *   - the converted surface has more flips than the closed form, or a wrong-sense normal, or the zero rows reach the channel;
 *   - a depth edit fails the gate (reported as the answer to the U question, not as a stop of the rung).
 * By my prediction the falsifier trips on item 2: the numbers are the result.
 *
 * ===== P1, part `channel-plan` (docs/design/convert-channel-patch.md, rung P1; CONVERT_FEATURES=1 CONVERT_PART=channel-plan) =====
 * Written before the first run. What: the plan map alone (no heights) of the R1 board (the asymmetric board's plus half as a
 * mirror board), with the inset field E(u, w) of the note's section 4, built in test-support/channel-plan.ts: today's plan
 * with W refined by the four lip knots (and mirrors) by geom's knot insertion, and per column the controls of
 * `columnE` blended by a C2 step sigma(x) (1 on x 55 to 160, 0 beyond x 40 and 168; the end blends start beyond x 12 and 172).
 * The lip-1 law e_1(u) = 3.0 - gap(u) is fitted onto U by geom's approximateCurve; lips 2 to 4 are parallel (3.8, 4.2, 5.0).
 * Free choices, fixed here by one rule and not changed after the run: the lip band must fall inside ONE knot-free interval
 * of today's W, so that every strip and flat is one W span (the note's one-Bezier-span claim): today's W has knots at
 * 0.05 and 0.10 and none between (the ring's end stretches put them there), so the band is centred in it: w_1 = 0.055 and a
 * constant slope dE/dw = 50 cm per unit w, which puts the lips at w 0.055, 0.071, 0.079, 0.095. (Today's own natural w of
 * lip 1 at the support's middle, 3.0 - 1.87 = 1.13 cm over 2 y_f = 43, is 0.026, which lies at today's knots 0.025 to 0.0389:
 * that rule would make the strips several spans wide, against the note.) Outboard rows: today's knots 0.0125, 0.025, 0.0389,
 * 0.05 (5 spans from the foot to lip 1; none inserted). The free controls follow `columnE`'s straight-line rules.
 * Prediction (A):
 *   - E's rows are monotone in every sigma > 0 column, and the plan's det J has no sample at or below 0 outside the four corner
 *     zones (cornerZone 1 cm), with today's map's own count of such samples (0) unchanged: E_w > 0 follows from a positive
 *     first band control (e_1 - 50 (0.055 - G) with e_1 >= 1.1 on this half: at least 0.7 cm) and a positive foot-to-stringer rise.
 *   - the lips lie within 5e-4 cm of d_k over the support x 70 to 150 (the 1-D law's fit error; R1c measured 8e-4 cm for the depth
 *     law on the same U, and this law is smoother), so the 1e-3 bound holds, with less margin than I would like.
 *   - the map is bit-identical to today's refined plan in every sigma = 0 column (controls: 0 differing bits; by construction),
 *     and its evaluations differ from today's unrefined plan by at most 1e-12 cm there (knot insertion is exact).
 *   - at least 5 W spans lie between the foot and lip 1 at every column.
 *   - d is linear in s on every strip and flat, and across the whole group, to 1e-10 (construction: Greville-linear controls).
 *   - the fold scan (clean-gates foldScan, zones as foldsOf) finds 0 plan-wrong samples outside the corner zones.
 *   - reported, not gated: the outboard rows 0.0125 and 0.025 sit 0.4 to 0.8 of today's distance from the foot at the narrowest
 *     columns (the outboard slope falls to e_1 / w_1, 20 to 30 against today's 43), so the tie rows' y room shrinks.
 * Falsifier (the rung STOPS and reports, nothing tuned): det J at or below 0 outside the four corners, or E's rows
 * non-monotone; a lip's distance off d_k by more than 1e-3 on the support; the map where sigma = 0 not bit-identical to today's;
 * fewer than 3 W spans between the foot and lip 1 at any column; d not linear in s on a strip to 1e-10; fold scan not 0.
 * On a trip I say which clause and by how much, and whether another narrow-band rule could be the cause. The plus half's gap
 * is 1.2 to 1.9 cm, so its outboard band is 1.2 to 1.8 cm: the note's worst case (0.66, the minus side) is NOT exercised here.
 *
 * Extra named condition (owner requirement, coordinator message 2026-12-19: channels run all the way out to the board outline,
 * including oblique exits through the rail), part `channel-plan`, reported after the core clauses and gated separately: the same
 * map with the lips on a line that meets the outline at 15 degrees: d_1(x) = 3.0 - tan 15 deg rho(x - 100), rho a C-infinity
 * ramp (0.5 (t + sqrt(t^2 + 4))), the other lips parallel in y. Prediction (A): it trips. In a column where e_1 = d_1 - gap falls
 * below slope (w_1 - G) = 50 (0.055 - 0.048) = 0.35 cm the first band control is not positive, E's rows turn non-monotone, E_w
 * changes sign inside the outboard band and det J <= 0 there: first at x about 105 to 107 (d_1 = 1.5 to 1.9 = the gap), before the
 * lip reaches the foot (e_1 = 0) and before it reaches the outline (x 111). Beyond e_1 = 0 the lip would lie outside the fill
 * (past the foot, in the ring), which the plan map does not cover. This conflicts with decision 7 and section 5 (channels that
 * reach the foot are refused) and I report it and invent no fix. Falsifier of the prediction: no trip.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { compileRelief } from '../trim/relief';
import { registerStudyBoard, stats, studyBoard } from './test-support/boards';
import { CHANNEL_CRITERION, CONVERSION_BUDGET, FEATURE_GATE } from './test-support/clean-budget';
import { judgeColumn, slopeCurv, stepLinesOf } from './test-support/channels-criterion';
import type { ColumnInput } from './test-support/channels-criterion';
import type { ColumnVerdict } from './test-support/channels-criterion';
import { FEATURES_STUDY } from './test-support/clean-native';
import {
  channelsReach,
  depthColumns,
  featureLaw,
  fitTerm,
  mirrorPlusOf,
  sumNet,
} from './test-support/convert-features';
import type { FittedTerm } from './test-support/convert-features';
import { RING_LINES, runRing } from './test-support/clean-ends';
import type { RingRun } from './test-support/clean-ends';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { boardRunOf, seamsCacheOf } from './test-support/clean-run';
import { e2, foldsOf } from './test-support/clean-gates';
import { kernelOf } from './test-support/strip';
import { planWithLips } from './test-support/channel-plan';
import type { PlanBuild, PlanOptions } from './test-support/channel-plan';
import {
  controlsMeeting,
  detScan,
  monotoneRows,
  planSign,
  uGrid,
  vGrid,
} from './test-support/channel-plan-scan';
import { grevilleOf } from './test-support/channel-patch';
import { FILL_BLEND } from './test-support/clean-fills';
import { foldScan } from './test-support/clean-tips';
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
  it.runIf(PART === 'channels-criterion')(
    'R1c: the channel criterion (decisions note 1, sections A and D) on the W-refined term',
    () => {
      expect(FEATURES_STUDY, 'run with CONVERT_FEATURES=1').toBe(true);
      const K = CHANNEL_CRITERION;
      const T0 = performance.now();
      registerStudyBoard('asym-plus', mirrorPlusOf(studyBoard('asymmetric'), 'asym-plus'));
      const run = boardRunOf('asym-plus');
      const board = run.board;
      const feature = board.features.find((f) => f.enabled && f.kind === 'channels')!;
      if (feature.kind !== 'channels') throw new Error('no channels');
      const wOf = run.sec.width;
      const law = featureLaw(feature, wOf);
      const reliefOf = (fs: typeof board.features) => {
        const r = compileRelief(fs, [wOf, wOf])!;
        const o = new Float64Array(3);
        return {
          z: (x: number, y: number): number => (r(x, y, o), o[0]!),
          g: (x: number, y: number): [number, number] => (r(x, y, o), [o[1]!, o[2]!]),
        };
      };
      const rel0 = reliefOf(board.features);
      const panel = (x: number, y: number): number => run.sec.height('bottom', x, y);
      const base = heightsOf(run.band, run.rr.pb.O, run.base('bottom'));
      const W0 = base.surface.v.count;
      const U0 = base.surface.u.count;
      const edges: number[] = [];
      for (let k = 0; k < feature.count; k++) {
        const c = feature.railInset + feature.width / 2 + k * feature.pitch;
        edges.push(c - feature.width / 2, c + feature.width / 2);
      }
      const dLo = feature.railInset - 0.3;
      const dHi = channelsReach(feature) + 0.3;
      const gateOf = (peak: number): number => Math.min(FEATURE_GATE.share * peak, FEATURE_GATE.cm);
      emit(
        'channels-criterion.md',
        `## R1c channel criterion: asym-plus\n\nToday's bottom fill ${U0} x ${W0} controls; authored peak ${law.peak}, support x ${law.from} to ${law.to}; jump lines at ${edges.join(', ')} cm from the outline; criterion (proposed): away ${K.awayCurvature} /cm and ${K.awaySlopeDegrees} deg beyond ${K.zoneSpans} spans, zone ${K.zoneSlopeDegrees} deg and ${(10 * K.zoneHeightCm).toFixed(2)} mm, gate ${gateOf(law.peak)} cm\n`,
      );
      /** The first and last u whose x lies in [x0, x1]. */
      const uSpan = (S: NurbsSurface, x0: number, x1: number): [number, number] => {
        let [lo, hi] = [Infinity, -Infinity];
        const [a, b] = [S.u.knots[0]!, S.u.knots[S.u.knots.length - 1]!];
        for (let i = 0; i <= 4000; i++) {
          const u = a + ((b - a) * i) / 4000;
          const x = surfacePoint(S, u, 0).x;
          if (x >= x0 && x <= x1) {
            lo = Math.min(lo, u);
            hi = Math.max(hi, u);
          }
        }
        return [lo, hi];
      };
      const gp = new Float64Array(3);
      const nrm = (d: ReturnType<typeof surfaceDerivatives>): [number, number, number] => {
        const nx = d.Su.y * d.Sv.z - d.Su.z * d.Sv.y;
        const ny = d.Su.z * d.Sv.x - d.Su.x * d.Sv.z;
        const nz = d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
        const l = Math.hypot(nx, ny, nz);
        return [nx / l, ny / l, nz / l];
      };
      /** the gate of a net S against `original`, over x in [x0, x1], at nu columns and nw samples across */
      const gateScan = (
        S: NurbsSurface,
        original: (x: number, y: number) => number,
        x0: number,
        x1: number,
        nu: number,
        nw: number,
      ): { worst: number; at: string } => {
        const [u0, u1] = uSpan(S, x0, x1);
        let worst = 0;
        let at = '';
        for (let i = 0; i < nu; i++) {
          const u = u0 + ((u1 - u0) * i) / (nu - 1);
          for (let j = 0; j < nw; j++) {
            const q = surfacePoint(S, u, (0.5 * j) / (nw - 1));
            const e = Math.abs(q.z - original(q.x, q.y));
            if (e > worst) [worst, at] = [e, `x ${q.x.toFixed(2)} y ${q.y.toFixed(3)}`];
          }
        }
        return { worst, at };
      };
      const spacings = JSON.parse(env('CONVERT_SPACINGS', '[0.2,0.1]')) as number[];
      const trips: string[] = [];
      for (const spacing of spacings) {
        const tFit = performance.now();
        const T = fitTerm(base, run.rr.pb.O, law, wOf, {
          spacing,
          refine: false,
          cap: 1,
          q: Number(env('CONVERT_Q', '4')),
          margin: Number(env('CONVERT_MARGIN', '0.5')),
          pad: Number(env('CONVERT_PAD', '8')),
          zeroRows: 3,
        });
        const msFit = performance.now() - tFit;
        const S = T.S;
        const [u0, u1] = uSpan(S, law.from, law.to);
        const nu = 500;
        const nw = 1601;
        const tJudge = performance.now();
        const verdicts: { x: number; v: ColumnVerdict }[] = [];
        const flips = { pairs: 0, conv: 0, orig: 0, wrong: 0, colsMore: 0 };
        let zeroReach = -Infinity;
        let worstCol: { v: number; x: number; input: ColumnInput | null } = {
          v: -1,
          x: NaN,
          input: null,
        };
        let gateWorst = 0;
        let gateAt = '';
        for (let i = 0; i < nu; i++) {
          const u = u0 + ((u1 - u0) * i) / (nu - 1);
          const ys = new Float64Array(nw);
          const zs = new Float64Array(nw);
          const os = new Float64Array(nw);
          const zb = new Float64Array(nw);
          const ps = new Float64Array(nw);
          const ds = new Float64Array(nw);
          const ws = new Float64Array(nw);
          let xc = NaN;
          let colGate = 0;
          let prevC: [number, number, number] | null = null;
          let prevO: [number, number, number] | null = null;
          let cConv = 0;
          let cOrig = 0;
          for (let j = 0; j < nw; j++) {
            const w = (0.5 * j) / (nw - 1);
            const dv = surfaceDerivatives(S, u, w, 1);
            const q = dv.S;
            ws[j] = w;
            ys[j] = q.y;
            zs[j] = q.z;
            os[j] = panel(q.x, q.y) + rel0.z(q.x, q.y);
            ps[j] = panel(q.x, q.y);
            zb[j] = surfacePoint(T.B, u, w).z;
            ds[j] = wOf(q.x) - q.y;
            xc = q.x;
            const e = Math.abs(zs[j]! - os[j]!);
            colGate = Math.max(colGate, e);
            if (e > gateWorst) [gateWorst, gateAt] = [e, `x ${q.x.toFixed(2)} y ${q.y.toFixed(3)}`];
            // normals: the converted surface's and the closed form's (gradient of panel plus relief) at the same plan point
            const nC = nrm(dv);
            run.sec.panel('bottom', q.x, q.y, gp);
            const [rx, ry] = rel0.g(q.x, q.y);
            const gx = gp[1]! + rx;
            const gy = gp[2]! + ry;
            const lo2 = Math.hypot(gx, gy, 1);
            const nO: [number, number, number] = [-gx / lo2, -gy / lo2, 1 / lo2];
            if (nC[2] < 0) flips.wrong++;
            if (prevC !== null && prevO !== null) {
              flips.pairs++;
              if (prevC[0] * nC[0] + prevC[1] * nC[1] + prevC[2] * nC[2] < 0) cConv++;
              if (prevO[0] * nO[0] + prevO[1] * nO[1] + prevO[2] * nO[2] < 0) cOrig++;
            }
            prevC = nC;
            prevO = nO;
          }
          flips.conv += cConv;
          flips.orig += cOrig;
          if (cConv > cOrig) flips.colsMore++;
          const steps = stepLinesOf(
            S,
            u,
            edges,
            ds,
            ws,
            ys,
            env('CONVERT_ZONE_SPAN', 'nominal') === 'nominal',
          );
          const input: ColumnInput = { y: ys, z: zs, o: os, zB: zb, p: ps, d: ds, dLo, dHi, steps };
          const v = judgeColumn(input);
          verdicts.push({ x: xc, v });
          if (v.awayC > worstCol.v) worstCol = { v: v.awayC, x: xc, input };
          const g2 = (S.v.knots[3]! + S.v.knots[4]! + S.v.knots[5]!) / 3;
          const reachRow = ys[0]! - surfacePoint(S, u, g2).y;
          zeroReach = Math.max(zeroReach, reachRow - (ys[0]! - (wOf(xc) - feature.railInset)));
        }
        const msJudge = performance.now() - tJudge;
        // aggregate: by 10 cm bins of x, and the worst of each item over the columns
        const binW = 10;
        const bins = new Map<number, ColumnVerdict[]>();
        for (const { x, v } of verdicts) {
          const b = Math.floor(x / binW) * binW;
          bins.set(b, [...(bins.get(b) ?? []), v]);
        }
        const mx = (vs: ColumnVerdict[], f: (v: ColumnVerdict) => number): number =>
          Math.max(...vs.map(f));
        const all = verdicts.map((r) => r.v);
        const rows = [...bins.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(
            ([b, vs]) =>
              `| ${b} to ${b + binW} | ${vs.length} | ${mx(vs, (v) => v.awayC).toFixed(3)} | ${mx(vs, (v) => v.awayAngle).toFixed(2)} | ${mx(vs, (v) => v.zoneAngle).toFixed(2)} | ${(10 * mx(vs, (v) => v.zoneHeight)).toFixed(3)} | ${mx(vs, (v) => v.zoneLobe).toFixed(2)} | ${mx(vs, (v) => v.reach).toFixed(3)} |`,
          );
        const worstOf = (f: (v: ColumnVerdict) => number, at: (v: ColumnVerdict) => number) => {
          let best = verdicts[0]!;
          for (const r of verdicts) if (f(r.v) > f(best.v)) best = r;
          return { value: f(best.v), x: best.x, d: at(best.v) };
        };
        const wC = worstOf(
          (v) => v.awayC,
          (v) => v.awayCAt,
        );
        const wA = worstOf(
          (v) => v.awayAngle,
          (v) => v.awayAngleAt,
        );
        const wZA = worstOf(
          (v) => v.zoneAngle,
          () => NaN,
        );
        const wZH = worstOf(
          (v) => v.zoneHeight,
          () => NaN,
        );
        const xr = (f: (v: ColumnVerdict) => boolean): string => {
          const xs = verdicts.filter((r) => f(r.v)).map((r) => r.x);
          return xs.length === 0
            ? 'none'
            : `${xs.length} columns, x ${Math.min(...xs).toFixed(1)} to ${Math.max(...xs).toFixed(1)}`;
        };
        const gate = gateOf(law.peak);
        const failC = xr((v) => v.awayC > K.awayCurvature);
        const failA = xr((v) => v.awayAngle > K.awaySlopeDegrees);
        const failZA = xr((v) => v.zoneAngle > K.zoneSlopeDegrees);
        const failZH = xr((v) => v.zoneHeight > K.zoneHeightCm);
        const tag = `spacing ${spacing}`;
        if (gateWorst > gate) trips.push(`${tag}: gate ${gateWorst.toExponential(2)} > ${gate}`);
        if (failC !== 'none')
          trips.push(
            `${tag}: away curvature ${wC.value.toFixed(2)} /cm > ${K.awayCurvature} (${failC})`,
          );
        if (failA !== 'none')
          trips.push(
            `${tag}: away slope ${wA.value.toFixed(2)} deg > ${K.awaySlopeDegrees} (${failA})`,
          );
        if (failZA !== 'none')
          trips.push(
            `${tag}: zone slope ${wZA.value.toFixed(2)} deg > ${K.zoneSlopeDegrees} (${failZA})`,
          );
        if (failZH !== 'none')
          trips.push(
            `${tag}: zone height ${(10 * wZH.value).toFixed(3)} mm > ${10 * K.zoneHeightCm} (${failZH})`,
          );
        if (flips.conv > flips.orig || flips.colsMore > 0 || flips.wrong > 0)
          trips.push(
            `${tag}: flips converted ${flips.conv} against closed form ${flips.orig}, wrong-sense ${flips.wrong}`,
          );
        if (zeroReach > 0)
          trips.push(`${tag}: zero rows reach the channel by ${zeroReach.toFixed(3)} cm`);
        const Wn = S.v.count;
        const zones = all.map((v) => v.zoneHalf);
        const lines = [
          `### spacing ${spacing} cm (W only, U not refined)`,
          '',
          ...T.log.map((l) => `- ${l}`),
          '',
          `| quantity | value | tag |`,
          `| --- | ---: | --- |`,
          `| controls U x W / today's | ${S.u.count} x ${Wn} = ${S.u.count * Wn} / ${U0} x ${W0} = ${U0 * W0} (+${S.u.count * Wn - U0 * W0}); W ${(Wn / W0).toFixed(2)}x | M |`,
          `| run time: fit ${(msFit / 1000).toFixed(1)} s (${T.passes} pass), criterion over ${nu} columns ${(msJudge / 1000).toFixed(1)} s | | M |`,
          `| (1) gate: worst of the support, limit ${gate} | ${e2(gateWorst)} at ${gateAt}: ${gateWorst <= gate ? 'MET' : 'NOT MET'} | M |`,
          `| (2) away, curvature: worst |c - c_ref| (/cm), limit ${K.awayCurvature} | ${wC.value.toFixed(3)} at x ${wC.x.toFixed(1)}, ${wC.d.toFixed(2)} cm from the outline; ${failC} | M |`,
          `| (2) away, slope: worst angle (deg), limit ${K.awaySlopeDegrees} | ${wA.value.toFixed(2)} at x ${wA.x.toFixed(1)}, ${wA.d.toFixed(2)} cm; ${failA} | M |`,
          `| decomposition (away zone, worst over columns): curvature of B less the panel's ${mx(all, (v) => v.baseC).toFixed(3)}; of the term (converted - B) less the relief's ${mx(all, (v) => v.awayCTerm).toFixed(3)} (/cm); slope of the term ${mx(all, (v) => v.awayAngleTerm).toFixed(2)} deg away, ${mx(all, (v) => v.zoneAngleTerm).toFixed(2)} deg in the zones | | M |`,
          `| (3) zone, slope wiggle (deg), limit ${K.zoneSlopeDegrees} | ${wZA.value.toFixed(2)} at x ${wZA.x.toFixed(1)}; over the limit: ${failZA} | M |`,
          `| (3) zone, height wiggle (mm), limit ${10 * K.zoneHeightCm} | ${(10 * wZH.value).toFixed(3)} at x ${wZH.x.toFixed(1)}; over the limit: ${failZH} | M |`,
          `| (4) lobe amplitude, worst zone |c - c_ref| at least half a span from a line (/cm) / worst of all zone samples | ${mx(all, (v) => v.zoneLobe).toFixed(2)} / ${mx(all, (v) => v.zoneCurvAll).toFixed(2)} | M |`,
          `| (4) zone half-width, 2 spans (cm), min / max over columns | ${Math.min(...zones).toFixed(3)} / ${Math.max(...zones).toFixed(3)} | M |`,
          `| (4) farthest distance from a jump line at which |c - c_ref| > ${K.awayCurvature} (cm), worst column | ${mx(all, (v) => v.reach).toFixed(3)} | M |`,
          `| B alone against the panel outside the zones: worst |c_B - c_panel| (/cm) | ${mx(all, (v) => v.baseC).toFixed(3)} at x ${worstOf(
            (v) => v.baseC,
            (v) => v.baseCAt,
          ).x.toFixed(1)}, ${worstOf(
            (v) => v.baseC,
            (v) => v.baseCAt,
          ).d.toFixed(2)} cm from the outline | M |`,
          `| assumption checks: widest sample gap in the band (cm; limit ${K.sampleSpacing}) / closed-form curvature jumps not at an analytic line (columns summed) | ${mx(all, (v) => v.maxGap).toFixed(4)} / ${all.reduce((a, v) => a + v.strayJumps, 0)} | M |`,
          `| normal flips at 0.02 cm of y (${flips.pairs} pairs): converted ${flips.conv}, closed form ${flips.orig} (columns with more ${flips.colsMore}); wrong-sense normals ${flips.wrong} | | M |`,
          `| zero rows: Greville of row 2 less the near edge, cm (negative: inside), worst | ${zeroReach.toExponential(2)} | M |`,
          '',
          `Per 10 cm of x, worst over the columns (away /cm, away deg, zone deg, zone height mm, lobe /cm, reach cm):`,
          '',
          '| x | columns | away c | away deg | zone deg | zone mm | lobe | reach |',
          '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
          ...rows,
          '',
        ];
        emit('channels-criterion.md', lines.join('\n'));
        if (worstCol.input !== null) {
          const c = worstCol.input;
          const sc = slopeCurv(c.y, c.z);
          const so = slopeCurv(c.y, c.o);
          const sb = slopeCurv(c.y, c.zB);
          const sp = slopeCurv(c.y, c.p);
          const prof: string[] = [];
          for (let k = 1; k + 1 < c.y.length; k += 4)
            if (c.d[k]! >= c.dLo && c.d[k]! <= c.dHi)
              prof.push(
                `| ${c.d[k]!.toFixed(3)} | ${sc.curv[k]!.toFixed(2)} | ${so.curv[k]!.toFixed(2)} | ${(sb.curv[k]! - sp.curv[k]!).toFixed(2)} | ${(1e3 * (c.z[k]! - c.o[k]!)).toFixed(1)} |`,
              );
          emit(
            'channels-criterion.md',
            [
              `Worst away-curvature column (x ${worstCol.x.toFixed(2)}, spacing ${spacing}): step lines at y ${c.steps.map((s) => s.y.toFixed(3) + ' (span ' + s.span.toFixed(3) + ')').join(', ')}`,
              '',
              '| d | c | c_ref | c_B - c_panel | z - original (um) |',
              '| ---: | ---: | ---: | ---: | ---: |',
              ...prof,
              '',
            ].join('\n'),
          );
        }
        if (spacing === K.spacing) {
          // the term's miss against its own data past the support's ends (H alone, the data of fitTerm)
          const pad = Number(env('CONVERT_PAD', '8'));
          const taper = (x: number): number => {
            const d = x < law.from ? law.from - x : x > law.to ? x - law.to : 0;
            const t = Math.min(1, d / pad);
            return 1 - t * t * t * (10 - 15 * t + 6 * t * t);
          };
          const segs: [string, number, number][] = [
            ['x below start - 3', law.from - pad, law.from - 3],
            ['start - 3 to start', law.from - 3, law.from],
            ['support', law.from, law.to],
            ['end to end + 1', law.to, law.to + 1],
            ['end + 1 to end + 3', law.to + 1, law.to + 3],
            ['end + 3 to end + 8', law.to + 3, law.to + pad],
          ];
          const rs = segs.map(([name, x0, x1]) => {
            const [a, b] = uSpan(T.H, x0, x1);
            let worst = 0;
            let at = '';
            for (let i = 0; i < 300; i++) {
              const u = a + ((b - a) * i) / 299;
              for (let j = 0; j <= 400; j++) {
                const q = surfacePoint(T.H, u, (0.5 * j) / 400);
                if (q.x < x0 || q.x > x1) continue;
                const e = Math.abs(q.z - law.peak * taper(q.x) * law.shape(q.x, q.y));
                if (e > worst) [worst, at] = [e, `x ${q.x.toFixed(2)} y ${q.y.toFixed(3)}`];
              }
            }
            return `| ${name} | ${e2(worst)} at ${at} | M |`;
          });
          emit(
            'channels-criterion.md',
            [
              `### the term H against its own data (cm), spacing ${spacing}: past the support (reported; inside the support the gate above reads it)`,
              '',
              '| segment | worst |H - data| | tag |',
              '| --- | ---: | --- |',
              ...rs,
              '',
            ].join('\n'),
          );
          // depth edits: a refitted on the same U, H and B kept, the gate re-read against the edited closed form
          const keys = feature.depth.keys;
          const k = (s0: number, s1: number, s2: number, s3: number) =>
            [
              { s: s0, value: 0 },
              { s: s1, value: 0.3 },
              { s: s2, value: 0.3 },
              { s: s3, value: 0 },
            ] as const;
          const edits: [string, readonly { s: number; value: number }[]][] = [
            ['authored (70, 100, 130, 150)', keys],
            ['end key 150 to 153', k(70, 100, 130, 153)],
            ['end key 150 to 156', k(70, 100, 130, 156)],
            ['130 key dragged to 150, end 156', k(70, 100, 150, 156)],
            ['start key 70 to 64', k(64, 100, 130, 150)],
            ['100 key dragged to 70, start 64', k(64, 70, 130, 150)],
          ];
          const er = edits.map(([name, ks]) => {
            const f2 = { ...feature, depth: { keys: ks } };
            const law2 = featureLaw(f2, wOf);
            const cols = depthColumns(T.H.u, run.rr.pb.O, law2);
            const S2 = sumNet(T.B, T.H, cols.a);
            const rl = reliefOf([f2]);
            const g = gateScan(
              S2,
              (x, y) => panel(x, y) + rl.z(x, y),
              ks[0]!.s - 2,
              ks[ks.length - 1]!.s + 2,
              400,
              201,
            );
            const lim = gateOf(law2.peak);
            return `| ${name} | ${e2(g.worst)} at ${g.at} | ${lim}: ${g.worst <= lim ? 'MET' : 'NOT MET'} | ${e2(cols.fitMax)} |`;
          });
          emit(
            'channels-criterion.md',
            [
              `### depth edits near the support ends (spacing ${spacing}, U ${S.u.count} unrefined): gate over the edited support plus 2 cm each side`,
              '',
              '| edit | worst |converted - original| | gate | law fit error (peak 1) |',
              '| --- | ---: | --- | ---: |',
              ...er,
              '',
            ].join('\n'),
          );
        }
      }
      emit(
        'channels-criterion.md',
        `trips: ${trips.length === 0 ? 'none' : '\n- ' + trips.join('\n- ')}\n\ntotal ${((performance.now() - T0) / 1000).toFixed(0)} s`,
      );
      expect(trips).toEqual([]);
    },
    7_200_000,
  );
  it.runIf(PART === 'channel-plan')(
    'P1: the plan map with lip rows (docs/design/convert-channel-patch.md, section 4)',
    () => {
      expect(FEATURES_STUDY, 'run with CONVERT_FEATURES=1').toBe(true);
      const T0 = performance.now();
      registerStudyBoard('asym-plus', mirrorPlusOf(studyBoard('asymmetric'), 'asym-plus'));
      const run = boardRunOf('asym-plus');
      const feature = run.board.features.find((f) => f.enabled && f.kind === 'channels')!;
      const wOf = run.sec.width;
      const law = featureLaw(feature, wOf);
      const base = heightsOf(run.band, run.rr.pb.O, run.base('bottom'));
      const plan0 = base.surface;
      if (feature.kind !== 'channels') throw new Error('not channels');
      const d: number[] = [];
      for (let k = 0; k < feature.count; k++) {
        const c = feature.railInset + feature.width / 2 + k * feature.pitch;
        d.push(c - feature.width / 2, c + feature.width / 2);
      }
      const opts: PlanOptions = {
        d,
        lip1: (_x: number) => d[0]!,
        w1: 0.055,
        slope: 50,
        halfWidth: wOf,
        fall: [40, 168],
        plateau: [55, 160],
      };
      const lines: string[] = [];
      const trips: string[] = [];
      const say = (l: string): void => void lines.push(l);
      const [sN, sT] = [plan0.u.knots[0]!, plan0.u.knots[plan0.u.knots.length - 1]!];
      const half = run.half;
      const sign = planSign(plan0);

      const readOut = (
        B: PlanBuild,
        tag: string,
        lip1: (x: number) => number,
        xValid = Infinity,
      ): string[] => {
        const out: string[] = [];
        const bad = (m: string): void => void out.push(m);
        const W = B.plan.v;
        const U = B.plan.u;
        const [nu, nw] = [U.count, W.count];
        say(`### ${tag}`);
        say('');
        say(
          `plan ${nu} x ${nw} controls (today's ${plan0.u.count} x ${plan0.v.count}); lips at w ${B.lips.map((w) => w.toFixed(4)).join(', ')}; band controls ${B.band.from} to ${B.band.to}; d ${d.join(', ')}`,
        );
        // support range in u
        let [uLo, uHi] = [Infinity, -Infinity];
        for (let q = 0; q <= 4000; q++) {
          const u = sN + ((sT - sN) * q) / 4000;
          const x = surfacePoint(B.R, u, 0).x;
          if (x >= law.from && x <= law.to) [uLo, uHi] = [Math.min(uLo, u), Math.max(uHi, u)];
        }
        // (0) sigma covers the support and avoids the end blends
        const meet = controlsMeeting(B.R, uLo, uHi);
        const sigmaMin = Math.min(...meet.map((i) => B.sigma[i]!));
        const reach = FILL_BLEND / half;
        let blendHit = 0;
        for (let i = 0; i < nu; i++) {
          const g = grevilleOf(U, i);
          if (B.sigma[i]! > 0 && (g - sN < reach || sT - g < reach)) blendHit++;
        }
        say(
          `sigma over the support's controls (${meet.length}): min ${sigmaMin}; sigma > 0 columns inside an end blend: ${blendHit}; columns with sigma in (0,1): ${Array.from(B.sigma).filter((s) => s > 0 && s < 1).length}`,
        );
        if (sigmaMin !== 1) bad(`sigma is ${sigmaMin} (not 1) on the support`);
        if (blendHit > 0) bad(`${blendHit} sigma > 0 columns inside an end blend`);
        // (1) rows monotone and det J
        const mono = monotoneRows(B);
        const fb = Array.from(B.firstBand).filter((v) => !Number.isNaN(v));
        const lg = Array.from(B.lastGap).filter((v) => !Number.isNaN(v));
        say(
          `E rows (sigma > 0 columns): ${mono.violations} non-increasing steps, smallest step ${mono.worstStep.toFixed(4)} cm; first band control min ${Math.min(...fb).toFixed(4)} cm (predicted at least 0.7); stringer rise past the band min ${Math.min(...lg).toFixed(3)} cm`,
        );
        if (mono.violations > 0)
          bad(
            `E rows non-monotone: ${mono.violations} steps, first at foot x ${mono.firstX.toFixed(2)}`,
          );
        const us = uGrid(sN, sT, 600);
        const vs = vGrid(B.plan, B.lips, 1500);
        const det = detScan(B.plan, us, vs, sign);
        const det0 = detScan(B.R, us, vs, sign);
        say(
          `det J (sign of today's body): ${det.samples} samples; at or below 0 outside the corner zones: ${det.wrong} (today's refined map: ${det0.wrong}), inside the corner zones ${det.wrongCorner} (today's ${det0.wrongCorner}); smallest ${det.min.toExponential(3)} at (u, w) ${det.minAt.map((v) => v.toFixed(4)).join(', ')} (today's ${det0.min.toExponential(3)})${det.wrong > 0 ? `; first at x ${det.firstX.toFixed(2)}` : ''}`,
        );
        if (det.wrong > 0)
          bad(
            `det J at or below 0 at ${det.wrong} samples outside the corners, first at x ${det.firstX.toFixed(2)} (today's map: ${det0.wrong})`,
          );
        // (2) lip distances on the support
        const lipRows: string[] = [];
        let lipWorst = 0;
        B.lips.forEach((w, k) => {
          let worst = 0;
          let at = NaN;
          for (let q = 0; q <= 4000; q++) {
            const u = uLo + ((uHi - uLo) * q) / 4000;
            const p = surfacePoint(B.plan, u, w);
            if (p.x < law.from || p.x > law.to) continue;
            const target = lip1(p.x) + (d[k]! - d[0]!);
            const err = Math.abs(wOf(p.x) - p.y - target);
            if (err > worst) [worst, at] = [err, p.x];
          }
          lipWorst = Math.max(lipWorst, worst);
          if (k === 0 && Number.isFinite(xValid)) {
            let wv = 0;
            for (let q = 0; q <= 4000; q++) {
              const u = uLo + ((uHi - uLo) * q) / 4000;
              const p = surfacePoint(B.plan, u, w);
              if (p.x < law.from || p.x >= xValid) continue;
              wv = Math.max(wv, Math.abs(wOf(p.x) - p.y - lip1(p.x)));
            }
            say(
              `lip 1 distance error where the target still exceeds the first-band bound (x 70 to ${xValid.toFixed(2)}): ${wv.toExponential(2)} cm`,
            );
          }
          lipRows.push(
            `| ${k + 1} | ${d[k]} | ${w.toFixed(4)} | ${worst.toExponential(3)} | ${at.toFixed(1)} |`,
          );
        });
        say('');
        say('| lip | d (cm) | w | worst distance error on the support (cm) | at x |');
        say('| --- | ---: | ---: | ---: | ---: |');
        lipRows.forEach(say);
        say('');
        // the error's profile along x (reading only): lip 1's distance error and the U span (cm of x) there
        {
          const prof: string[] = [];
          const errs: number[] = [];
          for (let q = 0; q <= 4000; q++) {
            const u = uLo + ((uHi - uLo) * q) / 4000;
            const p = surfacePoint(B.plan, u, B.lips[0]!);
            if (p.x < law.from || p.x > law.to) continue;
            errs.push(Math.abs(wOf(p.x) - p.y - lip1(p.x)));
          }
          errs.sort((a, b) => a - b);
          for (let x = law.from; x <= law.to; x += 10) {
            let [a, b] = [sN, sT];
            for (let it = 0; it < 60; it++) {
              const m = 0.5 * (a + b);
              if (surfacePoint(B.R, m, 0).x > x) a = m;
              else b = m;
            }
            const u = 0.5 * (a + b);
            const p = surfacePoint(B.plan, u, B.lips[0]!);
            let k = 0;
            while (k + 1 < U.knots.length && U.knots[k + 1]! <= u) k++;
            const span = Math.abs(
              surfacePoint(B.R, U.knots[k + 1]!, 0).x - surfacePoint(B.R, U.knots[k]!, 0).x,
            );
            prof.push(
              `x ${x.toFixed(0)}: ${(wOf(p.x) - p.y - lip1(p.x)).toExponential(2)} (U span ${span.toFixed(2)} cm)`,
            );
          }
          say(
            `lip 1 signed distance error along the support: ${prof.join('; ')}; median ${errs[Math.floor(errs.length / 2)]!.toExponential(2)}, p95 ${errs[Math.floor(errs.length * 0.95)]!.toExponential(2)}, max ${errs[errs.length - 1]!.toExponential(2)}`,
          );
        }
        say(
          `the law e_1 fit: largest miss against its target on 2000 samples ${B.fitMax.toExponential(3)} cm`,
        );
        if (lipWorst > 1e-3)
          bad(`a lip's distance is off by ${lipWorst.toExponential(3)} cm (limit 1e-3)`);
        // (3) sigma = 0 columns identical to today's
        let differ = 0;
        let zero = 0;
        for (let i = 0; i < nu; i++) {
          if (B.sigma[i] !== 0) continue;
          zero++;
          for (let j = 0; j < nw; j++)
            for (let a = 0; a < 3; a++)
              if (B.plan.cw[4 * (i * nw + j) + a] !== B.R.cw[4 * (i * nw + j) + a]) differ++;
        }
        // evaluations against the UNREFINED today's plan where every basis function of u has sigma 0
        let evalDiff = 0;
        let evalN = 0;
        for (let q = 0; q <= 3000; q++) {
          const u = sN + ((sT - sN) * q) / 3000;
          const live = B.plan.u.knots.some(
            (_, i) =>
              i < nu && B.plan.u.knots[i]! <= u && u <= B.plan.u.knots[i + 4]! && B.sigma[i]! > 0,
          );
          if (live) continue;
          for (let r = 0; r <= 100; r++) {
            const w = r / 100;
            const [a, b] = [surfacePoint(B.plan, u, w), surfacePoint(plan0, u, w)];
            evalDiff = Math.max(evalDiff, Math.hypot(a.x - b.x, a.y - b.y));
            evalN++;
          }
        }
        say(
          `sigma = 0 columns: ${zero} of ${nu}; control components differing from today's refined net: ${differ}; evaluations against today's unrefined plan over ${evalN} points where no basis function has sigma > 0: worst ${evalDiff.toExponential(2)} cm`,
        );
        if (differ > 0)
          bad(`${differ} control components differ from today's in sigma = 0 columns`);
        if (evalDiff > 1e-12)
          bad(`evaluation differs from today's by ${evalDiff.toExponential(2)} cm`);
        // (4) W spans between the foot and lip 1
        const inner = Array.from(new Set(Array.from(W.knots))).filter(
          (k) => k > 0 && k < B.lips[0]!,
        );
        const spans = inner.length + 1;
        // the y width of the outboard rows at the support's columns, against today's
        const rowsAt = [0.0125, 0.025, 0.0389, 0.05];
        const ratio: string[] = [];
        for (const w of rowsAt) {
          let [mn, mnT] = [Infinity, Infinity];
          for (let q = 0; q <= 400; q++) {
            const u = uLo + ((uHi - uLo) * q) / 400;
            const f = surfacePoint(B.plan, u, 0).y;
            mn = Math.min(mn, f - surfacePoint(B.plan, u, w).y);
            mnT = Math.min(mnT, f - surfacePoint(plan0, u, w).y);
          }
          ratio.push(`w ${w}: ${mn.toFixed(3)} cm (today's ${mnT.toFixed(3)})`);
        }
        say(
          `W spans between the foot and lip 1: ${spans} (knots ${inner.map((k) => k.toFixed(4)).join(', ')}); outboard rows' least y distance from the foot over the support: ${ratio.join('; ')}`,
        );
        if (spans < 3) bad(`only ${spans} W spans between the foot and lip 1`);
        // (5) d linear in s on each strip, each flat and the whole group
        let linWorst = 0;
        const groups: [number, number][] = [];
        for (let k = 0; k + 1 < B.lips.length; k++) groups.push([B.lips[k]!, B.lips[k + 1]!]);
        groups.push([B.lips[0]!, B.lips[B.lips.length - 1]!]);
        for (const [wa, wb] of groups)
          for (let q = 0; q <= 800; q++) {
            const u = uLo + ((uHi - uLo) * q) / 800;
            const [pa, pb] = [surfacePoint(B.plan, u, wa), surfacePoint(B.plan, u, wb)];
            for (let r = 1; r < 16; r++) {
              const w = wa + ((wb - wa) * r) / 16;
              const lin = pa.y + ((pb.y - pa.y) * r) / 16;
              linWorst = Math.max(linWorst, Math.abs(surfacePoint(B.plan, u, w).y - lin));
            }
          }
        say(
          `d linear in s on the strips, flats and the whole group: worst |y - linear| ${linWorst.toExponential(2)} cm`,
        );
        if (linWorst > 1e-10) bad(`d not linear in s: ${linWorst.toExponential(2)} cm`);
        // (6) fold scan, zones as foldsOf
        const zone = (lo: number, hi: number): Float64Array =>
          us.filter((u) => {
            const dd = Math.min(u - sN, sT - u) * half;
            return dd >= lo && dd < hi;
          });
        let foldOut = 0;
        const fparts: string[] = [];
        for (const [name, lo, hi] of [
          ['corner zones', 0, 1],
          ['end blends', 1, FILL_BLEND],
          ['body', FILL_BLEND, Infinity],
        ] as [string, number, number][]) {
          const g = zone(lo, hi);
          const r = foldScan(B.plan, [{ name, v0: 0, v1: 1, planSign: sign }], g)[0]!;
          if (lo > 0) foldOut += r.planWrong;
          fparts.push(`${name}: plan-wrong ${r.planWrong}, flips ${r.flips}`);
        }
        say(
          `fold scan (planSign ${sign}): ${fparts.join('; ')}; outside the corner zones: ${foldOut}`,
        );
        if (foldOut > 0) bad(`fold scan: ${foldOut} plan-wrong samples outside the corner zones`);
        say('');
        return out;
      };

      const core = planWithLips(plan0, opts);
      const coreTrips = readOut(
        core,
        `P1 core: plus half of the asymmetric board, lips parallel to the outline, d ${d.join(', ')}`,
        opts.lip1,
      );
      trips.push(...coreTrips.map((t) => `core: ${t}`));

      // the extra named condition: an oblique exit through the rail outline
      const tau = Math.tan((15 * Math.PI) / 180);
      const rho = (t: number): number => 0.5 * (t + Math.sqrt(t * t + 4));
      const oblique = planWithLips(plan0, { ...opts, lip1: (x) => d[0]! - tau * rho(x - 100) });
      const gFrom = grevilleOf(oblique.plan.v, oblique.band.from);
      const need = opts.slope * (opts.w1 - gFrom);
      say(
        `### extra named condition: oblique exit, d_1(x) = ${d[0]} - tan 15 deg rho(x - 100); predicted trip where e_1 < slope (w_1 - G) = ${need.toFixed(3)} cm`,
      );
      // where the law passes the thresholds (analytic, from the target)
      let xTrip = NaN;
      let xFoot = NaN;
      let xOut = NaN;
      for (let x = 100; x <= 168; x += 0.05) {
        const gap =
          wOf(x) -
          surfacePoint(
            core.R,
            (() => {
              // the u at foot x by bisection on the foot's x (monotone in u)
              let [a, b] = [sN, sT];
              for (let it = 0; it < 60; it++) {
                const m = 0.5 * (a + b);
                if (surfacePoint(core.R, m, 0).x > x) a = m;
                else b = m;
              }
              return 0.5 * (a + b);
            })(),
            0,
          ).y;
        const e1 = d[0]! - tau * rho(x - 100) - gap;
        if (Number.isNaN(xTrip) && e1 < need) xTrip = x;
        if (Number.isNaN(xFoot) && e1 <= 0) xFoot = x;
        if (Number.isNaN(xOut) && d[0]! - tau * rho(x - 100) <= 0) xOut = x;
      }
      say(
        `the law's target passes ${need.toFixed(3)} cm at x ${xTrip.toFixed(2)}, reaches the foot (e_1 = 0) at x ${xFoot.toFixed(2)}, and the outline (d_1 = 0) at x ${xOut.toFixed(2)}`,
      );
      const obLip1 = (x: number): number => d[0]! - tau * rho(x - 100);
      const obTrips = readOut(oblique, 'oblique exit: readings', obLip1, xTrip);
      const obTripsBefore = obTrips.filter(
        (t) => !/lip's distance|det J|non-monotone|fold scan/.test(t),
      );
      void obTripsBefore;
      emit('channel-plan.md', lines.join('\n'));
      emit(
        'channel-plan.md',
        `core trips: ${coreTrips.length === 0 ? 'none' : '\n- ' + coreTrips.join('\n- ')}\n\noblique exit trips (predicted): ${obTrips.length === 0 ? 'none' : '\n- ' + obTrips.join('\n- ')}\n\ntotal ${((performance.now() - T0) / 1000).toFixed(0)} s`,
      );
      expect(trips).toEqual([]);
      expect(
        obTrips,
        'the oblique exit is a named extra condition: a trip is the predicted result and is reported',
      ).toEqual([]);
    },
    1_800_000,
  );
});
