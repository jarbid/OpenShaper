// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Stage 2 of the compile study (docs/design/compile-study.md): the Shortboard's deck and bottom
 * panels as exact B-spline surfaces from its document, against the kernel's loft. Printed, not
 * asserted.
 *
 *   COMPILE_STUDY=1 pnpm --filter @openshaper/board2 exec vitest run src/study/panels.measure.test.ts
 *
 * With `COMPILE_OUT` set to a directory, the tables are also written there.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { curvePoint, knotContinuity, surfacePoint } from '@openshaper/geom';
import type { ClampedBasis, NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { buildRails } from '../trim/native';
import type { RailsBoard, RailsStation } from '../trim/board';
import { mm, stats, studyBoard } from './test-support/boards';
import type { Stats } from './test-support/boards';
import { chainCurve, interiorBreaks } from './test-support/bspline-ops';
import { knotLines, panelDeviation, stringerAngle, vOf } from './test-support/compare';
import type { Polygon } from './test-support/compare';
import { alongFits, buildPanels, documentLaws, netSize } from './test-support/panels';
import type { AlongFits, Blend, PanelOptions } from './test-support/panels';
import { builtPlace, kernelOf } from './test-support/strip';
import type { Kernel } from './test-support/strip';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');

const BOARD = 'shortboard';
/** The outer length (cm) of each end left out of the body, as in stage 1 and the Board Lab. */
const END = 5;
/** Interval counts of the W, R, T interpolants tried, and the one the panels are built with. */
const FIT_COUNTS = [8, 16, 32, 64, 128] as const;
const FIT = 64;
/** Points along the board (spacing, cm) and across the panel the deviation is read at. */
const X_STEP = 0.5;
const T_COUNT = 81;
/** Bisection steps of the inverse t(y): 2^-50 of the panel's parameter. */
const BISECT = 50;
/** Warm-up and timed runs of a build. */
const WARM = 5;
const RUNS = 30;
/** The station edited to measure reach, the knot moved, and how far (in v, the normalised height). */
const EDIT_STATION = 2;
const EDIT_KNOT = 1;
const EDIT_DV = 0.02;
/** Points along each station interval and across the panel at which an edit's reach is read. */
const REACH_X = 40;
const REACH_T = 41;
/** Iso-curves read for knot-line continuity. */
const LINES = 41;

const VARIANTS: readonly PanelOptions[] = [
  { blend: 'skin', c1: false, fitSamples: FIT },
  { blend: 'skin', c1: true, fitSamples: FIT },
  { blend: 'quintic', c1: false, fitSamples: FIT },
  { blend: 'quintic', c1: true, fitSamples: FIT },
];

const label = (o: PanelOptions): string => `${o.blend}${o.c1 ? ' C1' : ''}`;

/** The kernel's band edges of both panels as polygons in plan. */
function bandRegions(k: Kernel): { deck: Polygon; bottom: Polygon } {
  const n = k.mesh.loop.n;
  const deck = new Float64Array(2 * n);
  const bottom = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    const s = k.strips.section(builtPlace(k, i));
    deck[2 * i] = s.deck.qx;
    deck[2 * i + 1] = s.deck.qy;
    bottom[2 * i] = s.tuck.qx;
    bottom[2 * i + 1] = s.tuck.qy;
  }
  return { deck, bottom };
}

/** Milliseconds of `f`, warm: the median and the 95th percentile of `RUNS` runs after `WARM`. */
function timeIt(f: () => void): { median: number; p95: number } {
  for (let i = 0; i < WARM; i++) f();
  const ms: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const t0 = performance.now();
    f();
    ms.push(performance.now() - t0);
  }
  ms.sort((a, b) => a - b);
  return { median: ms[Math.floor(RUNS / 2)]!, p95: ms[Math.floor(0.95 * (RUNS - 1))]! };
}

/** The board with one station's deck knot moved up by `dv` in v (with its handles). */
function edited(board: RailsBoard, station: number, knot: number, dv: number): RailsBoard {
  const stations = board.stations.map((s, i): RailsStation => {
    if (i !== station) return s;
    const knots = s.plus.deck.knots.map((kn, j) =>
      j !== knot
        ? kn
        : {
            ...kn,
            p: [kn.p[0], kn.p[1] + dv] as const,
            in: [kn.in[0], kn.in[1] + dv] as const,
            out: [kn.out[0], kn.out[1] + dv] as const,
          },
    );
    return { ...s, plus: { ...s.plus, deck: { knots } } };
  });
  return { ...board, stations };
}

/** Max |Δz| between two surfaces at the same (t, v), per station interval, cm. */
function reachOf(
  a: NurbsSurface,
  b: NurbsSurface,
  xs: readonly number[],
  fits: AlongFits,
): number[] {
  const out: number[] = [];
  for (let k = 0; k + 1 < xs.length; k++) {
    let worst = 0;
    for (let i = 0; i <= REACH_X; i++) {
      const v = vOf(xs[k]! + ((xs[k + 1]! - xs[k]!) * i) / REACH_X, fits.x0, fits.x1);
      for (let j = 0; j < REACH_T; j++) {
        const t = j / (REACH_T - 1);
        worst = Math.max(worst, Math.abs(surfacePoint(a, t, v).z - surfacePoint(b, t, v).z));
      }
    }
    out.push(worst);
  }
  return out;
}

study('stage 2: the Shortboard panels, exact', () => {
  it('measures the exact panels against the kernel', () => {
    const board = studyBoard(BOARD);
    const k = kernelOf(board);
    const halfWidth = k.built.halfWidth[0]!;
    const regions = bandRegions(k);
    const stationXs = [...board.stations].map((s) => s.x).sort((a, b) => a - b);
    const print: string[] = [];
    const line = (cells: (string | number)[]): string => `| ${cells.join(' | ')} |`;
    const s = (v: Stats): string =>
      `${mm(v.max)} / ${mm(v.p99)} / ${mm(v.mean)}${v.far > 0 ? ` (${v.far} off)` : ''}`;

    // 1. W, R and T as cubic interpolants in x: their error against the document, off their samples
    const laws = documentLaws(board, halfWidth);
    print.push(
      'Fits of W, R, T: intervals, max error mm over the stations (W, R, T), body only (W, R, T)',
    );
    for (const n of FIT_COUNTS) {
      const f = alongFits(board, halfWidth, n);
      const errs: number[][] = [[], [], [], [], [], []];
      const probes = 4000;
      for (let i = 0; i < probes; i++) {
        const v = (i + 0.5) / probes;
        const x = f.x0 + v * (f.x1 - f.x0);
        const body = x >= END && x <= k.length - END;
        const got = [f.W, f.R, f.T].map((c) => curvePoint(c, v));
        const want = [laws.W(x), laws.R(x), laws.T(x)];
        for (let c = 0; c < 3; c++) {
          const e = Math.abs(got[c]! - want[c]!);
          errs[c]!.push(e);
          if (body) errs[3 + c]!.push(e);
        }
      }
      print.push(line([n, ...errs.map((e) => mm(Math.max(...e)))]));
    }

    const fits = alongFits(board, halfWidth, FIT);
    const xsBody: number[] = [];
    for (let x = END; x <= k.length - END + 1e-9; x += X_STEP) {
      if (!stationXs.some((sx) => Math.abs(sx - x) < 1e-9)) xsBody.push(x);
    }
    const stationsBody = stationXs.filter((x) => x >= END && x <= k.length - END);
    const ts = Array.from({ length: T_COUNT }, (_, j) => j / (T_COUNT - 1));
    const fractions = ts;
    const vLines = Array.from({ length: LINES }, (_, j) => (j + 0.5) / LINES);

    // the station curves' own corner knots are designed creases: their t values, per variant
    const creases = (c1: boolean): Set<number> => {
      const out = new Set<number>();
      for (const st of board.stations) {
        for (const which of ['deck', 'bottom'] as const) {
          const c = chainCurve(st.plus[which], c1);
          for (const b of interiorBreaks(c.basis)) {
            if (knotContinuity(c, b).geometric === 0) out.add(b);
          }
        }
      }
      return out;
    };

    print.push(
      'Variant | panel | control points (across x along = total) | degrees | build ms median/p95 (fits + panels; panels only) | to kernel off stations max/p99/mean | at stations | from kernel | least thickness mm | worst at x, t',
    );
    const continuity: string[] = [];
    for (const opt of VARIANTS) {
      const panels = buildPanels(board, fits, opt);
      const full = timeIt(() => buildPanels(board, alongFits(board, halfWidth, FIT), opt));
      const only = timeIt(() => buildPanels(board, fits, opt));
      const skip = creases(opt.c1);
      for (const [which, surf, region] of [
        [0, panels.deck, regions.deck],
        [1, panels.bottom, regions.bottom],
      ] as const) {
        const dev = panelDeviation(
          surf,
          k.mesh.panels,
          k.built.panels,
          which,
          region,
          fits,
          xsBody,
          stationsBody,
          ts,
          fractions,
          halfWidth,
          BISECT,
        );
        const size = netSize(surf);
        print.push(
          line([
            label(opt),
            which === 0 ? 'deck' : 'bottom',
            `${size.across} x ${size.along} = ${size.across * size.along}`,
            `${size.degreeAcross}, ${size.degreeAlong}`,
            `${full.median.toFixed(2)}/${full.p95.toFixed(2)}; ${only.median.toFixed(2)}/${only.p95.toFixed(2)}`,
            s(stats(dev.toKernel)),
            s(stats(dev.toKernelAtStations)),
            s(stats(dev.fromKernel)),
            mm(dev.leastThickness),
            `${dev.worst.x.toFixed(1)}, ${dev.worst.t.toFixed(2)}`,
          ]),
        );
        const along = knotLines(surf, 'v', ts.slice(1, -1));
        const across = knotLines(surf, 'u', vLines, skip);
        const creaseLines = knotLines(
          surf,
          'u',
          vLines,
          new Set(interiorBreaks(surf.u as ClampedBasis).filter((b) => !skip.has(b))),
        );
        continuity.push(
          line([
            label(opt),
            which === 0 ? 'deck' : 'bottom',
            `${along.lines}: ${along.angleDeg.toExponential(2)} deg, ${along.curvatureJump.toExponential(2)}`,
            `${across.lines}: ${across.angleDeg.toExponential(2)} deg, ${across.curvatureJump.toExponential(2)}`,
            `${creaseLines.lines}: ${creaseLines.angleDeg.toFixed(3)} deg`,
            stringerAngle(surf, vLines).toExponential(2),
          ]),
        );
      }
    }
    print.push(
      'Continuity: variant | panel | knot lines along x: count, max G1 angle, max curvature jump 1/cm | smooth knot lines across t | crease lines across t | stringer G1 deg',
    );
    print.push(...continuity);

    // 3. reach of one station edit, per station interval, mm: both blends and the kernel's loft
    const changed = edited(board, EDIT_STATION, EDIT_KNOT, EDIT_DV);
    print.push(
      `Reach of an edit at station ${EDIT_STATION} (x ${stationXs[EDIT_STATION]}), deck knot ${EDIT_KNOT} raised ${EDIT_DV} in v: max |dz| mm per station interval`,
    );
    for (const blend of ['skin', 'quintic'] as Blend[]) {
      const opt: PanelOptions = { blend, c1: true, fitSamples: FIT };
      const a = buildPanels(board, fits, opt).deck;
      const b = buildPanels(changed, fits, opt).deck;
      print.push(line([label(opt), ...reachOf(a, b, stationXs, fits).map(mm)]));
    }
    const kb = buildRails(changed);
    if (!kb.ok) throw new Error('the edited board does not build');
    const kernelReach: number[] = [];
    for (let s = 0; s + 1 < stationXs.length; s++) {
      let worst = 0;
      for (let i = 0; i <= REACH_X; i++) {
        const x = stationXs[s]! + ((stationXs[s + 1]! - stationXs[s]!) * i) / REACH_X;
        const w = halfWidth(x);
        for (let j = 0; j < REACH_T; j++) {
          const y = (w * j) / (REACH_T - 1);
          worst = Math.max(worst, Math.abs(k.built.panels.deck(x, y) - kb.value.panels.deck(x, y)));
        }
      }
      kernelReach.push(worst);
    }
    print.push(line(['kernel loft', ...kernelReach.map(mm)]));

    console.log(print.join('\n'));
    const dir = process.env.COMPILE_OUT;
    if (dir !== undefined && dir !== '') {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'stage2.md'), print.join('\n'));
    }
    expect(print.length).toBeGreaterThan(0);
  });
});
