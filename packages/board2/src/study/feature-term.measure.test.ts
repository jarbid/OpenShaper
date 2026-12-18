// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rung F1 of docs/design/bottom-features-authoring.md (section 5, "the cheapest kill"): can ONE depth law and ONE preset
 * profile, a handful of handles, reproduce the fish concave, the swallow vee and the swallow double concave (and the vee
 * plus double together) within FEATURE_GATE, when the stored term is the exact tensor a(u) p(w)? A study, run on demand:
 *
 *   COMPILE_STUDY=1 CLEAN_SOURCE=native CONVERT_FEATURES=1 COMPILE_OUT=<dir> [F1_CASES='["fish-concave",...]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/feature-term.measure.test.ts
 *
 * ===== Prediction and falsifier (written before the first run) =====
 * What. On the fish and swallow bottom fills (the R6-lite harness: boardRunOf, heightsOf, measureBroad), per feature:
 *   law:     a cubic B-spline in the fill's own u, n_law FREE controls (n_law + 3 spans, flat C2 ends), its knots a subset of
 *            the fill's U knots (the fill knot nearest each of n_law + 4 targets equally spaced in x over the authored
 *            support widened by 10 % at each end); fitted ONCE (geom's least squares, test-support/feature-term.ts) to the
 *            keyed depth at 6000 samples of u;
 *   profile: a cubic B-spline in w (even about 1/2; s = |1 - 2 w| is the share of the foot half width), FREE controls
 *            counted over the full width, fitted ONCE to the authored relief at the column of greatest depth. Presets:
 *            concave single: one lobe centred on the stringer, 7 free controls (10 spans), edges at the relief's nonzero
 *              edges at that column widened by 10 %;  concave double: two mirrored lobes, 3 free controls each (6 spans;
 *              6 in all), each lobe's edges widened by 10 % of its width;  vee: open, 7 controls, interior knots at the
 *              stringer and at the keel radius (share s_r = stringerRadius * w(x) / y_foot at that column) each side.
 *   The stored term is the exact product (exactTermNet): no fit of the net. A "light" configuration (law 4, profile 3 /
 *   3 per lobe / 5) is reported beside the verdict configuration (law 6, profiles as above: the caps of the rung).
 * Deviation is read by measureBroad over the UNION of the authored support and the law's own (wider) support, over the
 * whole width, on the term alone (S - B put back on the authored panel); the profile's own wider support is across, which
 * the full-width read covers. Reported against three levels: 0.05 mm, 0.3 mm (the FEATURE_GATE cm 0.03; per feature the
 * gate is min(0.1 peak, 0.03): fish 0.03, vee 0.02, double 0.03) and 0.5 mm (the owner's spoken mark).
 * Prediction (A, scratch arithmetic from the closed forms, the frame ratio measured by a probe: y_foot / w(x) is 0.917 to
 * 0.923 over the fish concave's x 50 to 140 and 0.916 to 0.925 over the swallow's, a drift of 0.5 % and 0.2 %, so the
 * frame drift moves an edge by about 0.04 cm and the depth by about 1e-3 cm; the profile and law fits dominate):
 *   - law fit error (cm): the authored law has flat value and slope at its keys but curvature 8e-4 (fish) / 3e-4 (vee) /
 *     1.7e-3 (double); a C2-flat spline cannot follow that step: error about J h^2 / 24 x 0.6, fish 1e-3 to 6e-3,
 *     vee 1e-3 to 4e-3, double 1e-3 to 4e-3.
 *   - profile fit error (cm): the bump's curvature step at its edges, doc table (1-D, section 2): 3 controls 2.3 % of the
 *     peak, scaled by (spans)^-2 for 7 controls: fish about 3e-3 (1 %); double 3 controls per lobe 5e-3 to 9e-3 (0.3 x
 *     2.3 %); vee 4e-4 to 2e-3 (the keel's curvature step is small and a knot sits on it).
 *   - deviation e_max over the union, term alone (cm): fish 3e-3 to 1e-2; vee 1.5e-3 to 6e-3; double 7e-3 to 1.5e-2;
 *     vee + double at most 1.5e-2 (the two live on different support).
 *     Hence: the 0.5 mm and 0.3 mm levels and FEATURE_GATE are MET by all four cases; the 0.05 mm level is MISSED by the
 *     fish and the double concave and is a coin flip for the vee. These are predictions, not tolerances.
 *   - peak found against the authored relief's own maximum on the fill: within 3 % (the vee's foot lies inboard of the
 *     outline, so against the nominal 0.2 it is 9.7 % low: that is why the comparison is against the relief's maximum).
 *   - criterion on the term (limits 0.5 /cm, 1 deg, 7 deg, 0.05 mm): away curvature under 0.1 /cm, slopes under 1 deg;
 *     zone height: fish and vee under 0.03 mm; THE DOUBLE CONCAVE'S ZONE HEIGHT IS THE ITEM I EXPECT NEAR ITS LIMIT
 *     (0.02 to 0.08 mm: the doc's 2.3 % bump miss spreads over a zone of two W spans).
 *   - extra W rows: fish single +10 (75 to 85), swallow double +12, vee +2; U unchanged; handle count fish 6 + 7 = 13 (4
 *     independent profile controls under the mirror), vee 6 + 7, double 6 + 6.
 * Falsifier (the rung stops and reports; nothing is tuned and the light row does not rescue a trip): for any case, at the
 * verdict configuration, (1) a feature's term deviation over its FEATURE_GATE limit; or (2) its peak found more than 10 %
 * off the authored relief's maximum; or (3) the criterion's zone-height item over 0.05 mm on the term (R6-lite's binding
 * item). The other criterion items are reported, not falsifiers (the note's falsifier column names only the zone height).
 * Not tested here: the vee's ring lift (rung F4) and the ties of the foot rows (the vee's term is nonzero at the foot).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { surfacePoint } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { compileRelief } from '../trim/relief';
import type { BottomFeature } from '../types';
import { CHANNEL_CRITERION as K, FEATURE_GATE } from './test-support/clean-budget';
import { measureBroad } from './test-support/broad-features';
import type { BroadFit, BroadRead } from './test-support/broad-features';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { FEATURES_STUDY } from './test-support/clean-native';
import { boardRunOf } from './test-support/clean-run';
import type { BoardRun } from './test-support/clean-run';
import { featureLaw } from './test-support/convert-features';
import type { FeatureLaw } from './test-support/convert-features';
import {
  exactTermNet,
  fitLocal,
  freeCount,
  lobedLayout,
  openLayout,
  refinedControls,
} from './test-support/feature-term';
import type { FeatureTerm, LocalFit, LocalLayout } from './test-support/feature-term';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const OUT = process.env.COMPILE_OUT;
const env = (n: string, d: string): string => process.env[n] ?? d;

function emit(file: string, text: string): void {
  if (OUT !== undefined) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, file), text + '\n', { flag: 'a' });
  } else console.log(text);
}

interface Case {
  readonly name: string;
  readonly board: string;
  readonly pick: (f: BottomFeature) => boolean;
}

const CASES: readonly Case[] = [
  { name: 'fish-concave', board: 'fish', pick: (f) => f.kind === 'concave' },
  { name: 'swallow-vee', board: 'swallow', pick: (f) => f.kind === 'vee' },
  { name: 'swallow-double', board: 'swallow', pick: (f) => f.kind === 'concave' },
  { name: 'swallow-both', board: 'swallow', pick: () => true },
];

/** The two configurations: the rung's caps (the verdict) and a light one (information only). */
interface Config {
  readonly name: string;
  readonly law: number;
  /** Free controls of a single concave's lobe. */
  readonly single: number;
  /** Free controls of each lobe of a double concave. */
  readonly lobe: number;
  /** The vee's interior knots: 'keel' = stringer and keel radius each side (7 controls); 'plain' = stringer only (5). */
  readonly vee: 'keel' | 'plain';
}
const CAP: Config = { name: 'cap', law: 6, single: 7, lobe: 3, vee: 'keel' };
const LIGHT: Config = { name: 'light', law: 4, single: 3, lobe: 3, vee: 'plain' };

/** Widening of a law's support and of a lobe's edges, a share of the extent (a preset, fixed before the run). */
const WIDEN = 0.1;
/** Samples of the fits. */
const LAW_SAMPLES = 6000;
const PROFILE_SAMPLES = 2001;

const mm = (cm: number): string => (10 * cm).toFixed(3);
const e2 = (v: number): string => v.toExponential(2);
const centred = (c: number, half: number, spans: number): number[] =>
  Array.from({ length: spans + 1 }, (_, i) => c + half * ((2 * i) / spans - 1));
const uniform = (a: number, b: number, spans: number): number[] =>
  Array.from({ length: spans + 1 }, (_, i) => a + ((b - a) * i) / spans);

/** The u at which x first falls to `x` (x decreases with u over the body). */
function uOfX(S: Heights['surface'], x: number): number {
  const [d, e] = [S.u.knots[0]!, S.u.knots[S.u.knots.length - 1]!];
  let prev = d;
  for (let i = 1; i <= 4000; i++) {
    const u = d + ((e - d) * i) / 4000;
    if (surfacePoint(S, u, 0).x <= x) {
      let [a, b] = [prev, u];
      for (let k = 0; k < 60; k++) {
        const m = (a + b) / 2;
        if (surfacePoint(S, m, 0).x > x) a = m;
        else b = m;
      }
      return (a + b) / 2;
    }
    prev = u;
  }
  throw new Error(`x ${x} is not on the fill`);
}

interface Built {
  readonly feature: BottomFeature;
  readonly term: FeatureTerm;
  readonly law: FeatureLaw;
  /** The law widened to its own support (x, cm). */
  readonly union: FeatureLaw;
  readonly lawFit: LocalFit;
  readonly profFit: LocalFit;
  readonly xPk: number;
  readonly notes: string[];
}

function buildTerm(run: BoardRun, base: Heights, f: BottomFeature, cfg: Config): Built {
  const S = base.surface;
  const wOf = run.sec.width;
  const law = featureLaw(f, wOf);
  const notes: string[] = [];
  const [d, e] = [S.u.knots[0]!, S.u.knots[S.u.knots.length - 1]!];
  // the depth law
  const ext = WIDEN * (law.to - law.from);
  const nL = cfg.law;
  const interior = Array.from(S.u.knots).slice(4, S.u.knots.length - 4);
  const picked: number[] = [];
  for (let j = 0; j <= nL + 3; j++) {
    const x = law.to + ext - ((law.to - law.from + 2 * ext) * j) / (nL + 3);
    const u = uOfX(S, x);
    let best = interior[0]!;
    for (const k of interior) if (Math.abs(k - u) < Math.abs(best - u)) best = k;
    picked.push(best);
  }
  for (let j = 1; j < picked.length; j++)
    if (!(picked[j]! > picked[j - 1]!)) throw new Error('law knots collapsed onto one fill knot');
  const lawLayout = lobedLayout(d, e, [picked]);
  const ts = Float64Array.from(
    { length: LAW_SAMPLES },
    (_, i) => d + ((e - d) * i) / (LAW_SAMPLES - 1),
  );
  const ys = Float64Array.from(ts, (u) => law.depth(surfacePoint(S, u, 0).x));
  const lawFit = fitLocal(lawLayout, ts, ys);
  const xs = [surfacePoint(S, picked[picked.length - 1]!, 0).x, surfacePoint(S, picked[0]!, 0).x];
  const union: FeatureLaw = { ...law, from: xs[0]!, to: xs[1]! };
  notes.push(
    `law knots x ${xs[0]!.toFixed(2)} .. ${xs[1]!.toFixed(2)} (authored ${law.from} .. ${law.to})`,
  );
  // the profile at the column of greatest depth
  let xPk = law.from;
  let best = -1;
  for (let i = 0; i <= 2000; i++) {
    const x = law.from + ((law.to - law.from) * i) / 2000;
    if (Math.abs(law.depth(x)) > best) [best, xPk] = [Math.abs(law.depth(x)), x];
  }
  const dPk = law.depth(xPk);
  const uPk = uOfX(S, xPk);
  const relief = compileRelief([f], [wOf, wOf])!;
  const o3 = new Float64Array(3);
  const half = (PROFILE_SAMPLES - 1) / 2;
  const half01 = Float64Array.from({ length: half + 1 }, (_, i) => {
    const p = surfacePoint(S, uPk, (0.5 * i) / half);
    relief(p.x, p.y, o3);
    return o3[0]! / dPk;
  });
  const wsAll = Float64Array.from({ length: PROFILE_SAMPLES }, (_, i) => i / (PROFILE_SAMPLES - 1));
  const psAll = Float64Array.from({ length: PROFILE_SAMPLES }, (_, i) =>
    i <= half ? half01[i]! : half01[PROFILE_SAMPLES - 1 - i]!,
  );
  const thr = 1e-12 * Math.max(...half01.map(Math.abs));
  const nz = Array.from(half01, (v) => Math.abs(v) > thr);
  const first = nz.indexOf(true);
  const last = nz.lastIndexOf(true);
  const wOfI = (i: number): number => (0.5 * i) / half;
  let layout: LocalLayout;
  if (f.kind === 'vee') {
    if (cfg.vee === 'keel') {
      const yf = Math.abs(surfacePoint(S, uPk, 0).y);
      const sr = (f.stringerRadius * wOf(xPk)) / yf;
      layout = openLayout(0, 1, [0.5 - sr / 2, 0.5, 0.5 + sr / 2]);
      notes.push(`keel radius as a share of the foot half width ${sr.toFixed(4)}`);
    } else layout = openLayout(0, 1, [0.5]);
  } else if (f.kind === 'concave' && f.layout === 'single') {
    const halfW = (1 + WIDEN) * (0.5 - wOfI(first));
    layout = lobedLayout(0, 1, [centred(0.5, halfW, cfg.single + 3)]);
    notes.push(
      `lobe edges (share s) at the relief ${(1 - 2 * wOfI(first)).toFixed(4)}, widened to ${(2 * halfW).toFixed(4)}`,
    );
  } else if (f.kind === 'concave') {
    const [a, b] = [wOfI(first), wOfI(last)];
    const pad = WIDEN * (b - a);
    const A = uniform(a - pad, b + pad, cfg.lobe + 3);
    layout = lobedLayout(0, 1, [A, A.map((t) => 1 - t).reverse()]);
    notes.push(`lobe w ${a.toFixed(4)} .. ${b.toFixed(4)} widened by ${pad.toFixed(4)}`);
  } else throw new Error('channels are not part of rung F1');
  const profFit = fitLocal(layout, wsAll, psAll);
  return {
    feature: f,
    term: { law: lawFit.spline, profile: profFit.spline },
    law,
    union,
    lawFit,
    profFit,
    xPk,
    notes,
  };
}

interface FeatureRow {
  readonly kind: string;
  readonly dev: number;
  readonly devAt: string;
  readonly limit: number;
  readonly foundTerm: number;
  readonly foundRef: number;
  readonly peak: number;
}

/** The term alone against the relief alone on a grid over the union support: found peak and the authored relief's own max. */
function peaks(
  run: BoardRun,
  S: Heights['surface'],
  net: ReturnType<typeof exactTermNet>,
  built: Built[],
  k: number,
) {
  const relief = compileRelief([built[k]!.feature], [run.sec.width, run.sec.width])!;
  const o3 = new Float64Array(3);
  const T = net.terms[k]!;
  const [d, e] = [T.u.knots[0]!, T.u.knots[T.u.knots.length - 1]!];
  let foundTerm = 0;
  let foundRef = 0;
  for (let i = 0; i < 600; i++) {
    const u = d + ((e - d) * i) / 599;
    for (let j = 0; j <= 400; j++) {
      const q = surfacePoint(T, u, (0.5 * j) / 400);
      foundTerm = Math.max(foundTerm, Math.abs(q.z));
      relief(q.x, q.y, o3);
      foundRef = Math.max(foundRef, Math.abs(o3[0]!));
    }
  }
  void S;
  return { foundTerm, foundRef };
}

function verdictOf(rows: readonly FeatureRow[], r: BroadRead): { pass: boolean; misses: string[] } {
  const misses: string[] = [];
  for (const f of rows) {
    if (f.dev > f.limit) misses.push(`(1) ${f.kind} gate ${e2(f.dev)} > ${f.limit} at ${f.devAt}`);
    if (Math.abs(f.foundTerm - f.foundRef) > 0.1 * f.foundRef)
      misses.push(
        `(2) ${f.kind} peak found ${f.foundTerm.toFixed(4)} against relief max ${f.foundRef.toFixed(4)}`,
      );
  }
  if (r.term.zoneHeightMm > 10 * K.zoneHeightCm)
    misses.push(`(3) zone height ${r.term.zoneHeightMm.toFixed(4)} mm > ${10 * K.zoneHeightCm} mm`);
  return { pass: misses.length === 0, misses };
}

study('rung F1: one depth law and one profile, the exact tensor term', () => {
  it('fish concave, swallow vee, double concave, both', () => {
    expect(FEATURES_STUDY, 'run with CONVERT_FEATURES=1').toBe(true);
    const T0 = performance.now();
    const names = JSON.parse(env('F1_CASES', JSON.stringify(CASES.map((c) => c.name)))) as string[];
    const runs = new Map<string, { run: BoardRun; base: Heights }>();
    const trips: string[] = [];
    for (const c of CASES.filter((x) => names.includes(x.name))) {
      let got = runs.get(c.board);
      if (got === undefined) {
        const run = boardRunOf(c.board);
        got = { run, base: heightsOf(run.band, run.rr.pb.O, run.base('bottom')) };
        runs.set(c.board, got);
      }
      const { run, base } = got;
      const features = run.board.features.filter((f) => f.enabled && c.pick(f));
      const b0 = { u: base.surface.u.count, w: base.surface.v.count };
      emit(
        'f1.md',
        `## ${c.name}: ${c.board}, base bottom ${b0.u} x ${b0.w} = ${b0.u * b0.w} controls; ${features.map((f) => f.kind).join(' + ')}\n`,
      );
      for (const cfg of [CAP, LIGHT]) {
        const t1 = performance.now();
        const built = features.map((f) => buildTerm(run, base, f, cfg));
        const net = exactTermNet(
          base.surface,
          built.map((b) => b.term),
        );
        const t2 = performance.now();
        const fit: BroadFit = {
          S: net.S,
          B: net.B,
          terms: built.map((b, k) => ({
            law: b.union,
            H: net.terms[k]!,
            a: refinedControls(b.term.law, base.surface.u.knots),
            lawFit: b.lawFit.maxError / b.law.peak,
          })),
          log: [],
          passes: 0,
          ms: t2 - t1,
        };
        const r = measureBroad(run, fit, features);
        const rows: FeatureRow[] = r.features.map((f, k) => {
          const p = peaks(run, base.surface, net, built, k);
          return {
            kind: f.kind,
            dev: f.gateTerm,
            devAt: f.gateTermAt,
            limit: f.gateLimit,
            foundTerm: p.foundTerm,
            foundRef: p.foundRef,
            peak: f.peak,
          };
        });
        const v = verdictOf(rows, r);
        const L: string[] = [
          `### ${c.name}, ${cfg.name} configuration`,
          '',
          '| quantity | value | tag |',
          '| --- | ---: | --- |',
          `| net U x W: base ${b0.u} x ${b0.w}; with the terms ${r.controls.u} x ${r.controls.w} = ${r.controls.u * r.controls.w} (+${r.controls.w - b0.w} W rows) | | M |`,
          `| build ${((t2 - t1) / 1000).toFixed(2)} s (fits and exact term), read ${(r.msJudge / 1000).toFixed(1)} s | | M |`,
        ];
        built.forEach((b, k) => {
          const row = rows[k]!;
          const fr = r.features[k]!;
          const lawN = freeCount(b.term.law.layout);
          const profN = freeCount(b.term.profile.layout);
          L.push(
            `| ${row.kind}: handles law ${lawN} + profile ${profN} (full width; ${b.feature.kind === 'concave' && b.feature.layout === 'double' ? profN / 2 : Math.ceil(profN / 2)} independent under the mirror) | ${lawN + profN} | M |`,
            `| ${row.kind}: law fit error / profile fit error (cm); pinned residual law / profile | ${e2(b.lawFit.maxError)} / ${e2(b.profFit.maxError)}; ${e2(b.lawFit.pinResidual)} / ${e2(b.profFit.pinResidual)} | M |`,
            `| ${row.kind}: term deviation over the union support (cm), at | ${e2(row.dev)} = ${mm(row.dev)} mm (${row.devAt}) | M |`,
            `| ${row.kind}: 0.05 mm / 0.3 mm / 0.5 mm / FEATURE_GATE limit ${row.limit} (${mm(row.limit)} mm) | ${row.dev <= 0.005 ? 'MET' : 'MISSED'} / ${row.dev <= 0.03 ? 'MET' : 'MISSED'} / ${row.dev <= 0.05 ? 'MET' : 'MISSED'} / ${row.dev <= row.limit ? 'MET' : 'MISSED'} | M |`,
            `| ${row.kind}: peak found (term) / authored relief max on the fill / nominal ${row.peak.toFixed(4)} | ${row.foundTerm.toFixed(4)} / ${row.foundRef.toFixed(4)} (${(100 * (row.foundTerm / row.foundRef - 1)).toFixed(2)} %) / ${(100 * (row.foundTerm / row.peak - 1)).toFixed(2)} % | M |`,
            `| ${row.kind}: total against the closed form / B alone against the panel (cm) | ${e2(fr.gateTotal)} / ${e2(fr.baseAlone)} | M |`,
            `| ${row.kind}: notes | ${b.notes.join('; ')} | M |`,
          );
        });
        const t = r.term;
        L.push(
          `| criterion on the TERM (limits 0.5 /cm, 1 deg, 7 deg, 0.05 mm) | away c ${t.awayC.toFixed(4)} /cm (${t.awayCOver} over), away slope ${t.awayAngle.toFixed(3)} deg (${t.awayAngleOver} over), zone slope ${t.zoneAngle.toFixed(3)} deg (${t.zoneAngleOver} over), zone height ${t.zoneHeightMm.toFixed(4)} mm (${t.zoneHeightOver} over), lobe ${t.lobe.toFixed(4)} /cm, stray jumps ${t.strayJumps} | M |`,
          `| flips converted ${r.flips.conv} against closed form ${r.flips.orig}, wrong-sense ${r.flips.wrong} | | M |`,
          '',
          `Verdict (${cfg.name}${cfg === CAP ? ', the rung' : ', information only'}): ${v.pass ? 'PASS' : 'MISS: ' + v.misses.join('; ')}`,
          '',
        );
        emit('f1.md', L.join('\n'));
        if (cfg === CAP && !v.pass) trips.push(`${c.name}: ${v.misses.join('; ')}`);
      }
    }
    void FEATURE_GATE;
    emit(
      'f1.md',
      `trips: ${trips.length === 0 ? 'none' : '\n- ' + trips.join('\n- ')}\n\ntotal ${((performance.now() - T0) / 1000).toFixed(0)} s`,
    );
  }, 7_200_000);
});
