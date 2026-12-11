// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the clean model's design curves fitted one by one on a shared knot vector `K`, and
 * the net built from them by the rules of `clean-net.ts` (docs/design/clean-model.md, section 9),
 * from a *source*: a board's outline, its laws and contour drops read at the outline's samples,
 * and the widths of the net's four across ranges. Where the source reads from is not this
 * file's business: `clean-old.ts` reads today's engine, `clean-native.ts` the authored data.
 *
 * `K` is driven by the outline and the rail's band and tuck: each is fitted by itself,
 * adaptively, to its tolerance, and `K` is the union of their knots (`'rail'`), or of every
 * law's (`'all'`), or the outline's alone (`'outline'`). Every other law is then fitted on `K`
 * and reports its own adaptive need beside its error on `K`.
 */
import { makeCurve, refineKnots } from '@openshaper/geom';
import type { ClampedBasis, NurbsCurve, NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import {
  cubicKnots,
  fitEntries,
  fitLaw,
  fitOutline,
  interiorOf,
  LAW_NAMES,
  lawError,
  outlineError,
  stationLaws,
  tolOf,
  unionKnots,
} from './clean-curves';
import type { DenseOutline, LawEnd, LawName, Today } from './clean-curves';
import { acrossOf, buildColumns, builderOf, controlsOf, netOf } from './clean-net';
import type { Across, Builder, Design, PanelAt } from './clean-net';
import { growK } from './clean-knots';
import type { GrowReport, Watched } from './clean-knots';
import type { RailsBoard } from '../../trim/board';

export type KChoice = 'outline' | 'rail' | 'all';
export type ContourKind = 'lines' | 'stations';

export interface ProbeOptions {
  readonly board: string;
  readonly gs: readonly number[];
  readonly railTs: readonly number[];
  readonly tuckTs: readonly number[];
  readonly k: KChoice;
  readonly contours: ContourKind;
  readonly bend?: number;
  /** Spacing (cm) of the dense outline the outline is fitted to (default 0.05). */
  readonly spacing?: number;
  /** Law samples a span of `K` must hold at least (default 0: the laws' bending energy holds a sparse span). */
  readonly minData?: number;
  /** The panel lines' plan rule (clean-net's `panelAt`; default the paper's). */
  readonly panelAt?: PanelAt;
  /** The tip columns' panels held to one point (clean-net's `tipPoles`). */
  readonly tipPoles?: boolean;
  /** Every column's speed at the band and tuck edges set by the panels (clean-net's `edgeSpeed`). */
  readonly edgeSpeed?: boolean;
  /**
   * The tips at which the whole section shrinks to the outline's tip point (0 the nose, 1 the
   * tail): the band and the tuck are zero there and flat, and the four stringer and edge
   * heights meet the apex's height there, each leaving it with its own slope.
   */
  readonly spindle?: readonly (0 | 1)[];
  /** The deck rail's and the tuck's ranges across made this many times longer in v (default 1). */
  readonly railScale?: number;
  /** The tuck's range alone scaled in v, after `railScale` (default 1). */
  readonly tuckScale?: number;
  /**
   * A design rule at the nose: the band and the tuck limited to the share
   * `y^2 / (y^2 + c^2)` of their law near the tip, with `y` the outline's half-width at the
   * column, so the rail shrinks with the section toward the tip point (`c` in cm).
   */
  readonly taperNose?: number;
  /**
   * The contour laws' values at the two crossings (`'lines'` only): `'zero'` (the default) holds
   * them at 0, as a panel that closes on its stringer has them; `'flat'` keeps the data's own end
   * values, flat, for panel lines that do not close there (a ring's skirt, clean-ends.ts).
   */
  readonly contourEnds?: 'zero' | 'flat';
  /**
   * Grow `K` where a law misses its budget (clean-knots.ts, docs/design/clean-ends-resolution.md, Q1; default
   * off, which leaves every number as it was). The grown knots are in `ProbeBase.grow`.
   */
  readonly grow?: boolean;
  /**
   * With `grow`: these laws are not refit on the grown K but carried over from their fit on today's K by exact
   * knot insertion (geom `refineKnots`; today's K must be contained in the grown one). A study's discriminator
   * (round A, T4); default none, which leaves every number as it was.
   */
  readonly carry?: readonly LawName[];
}

/** One design curve's fit: its own adaptive control count and its held-out error on `K`. */
export interface CurveReport {
  readonly name: string;
  readonly tol: number;
  readonly ownCount: number;
  readonly onK: number;
  /** Held-out max error on `K` (cm, or the law's unit), and where (s). */
  readonly max: number;
  readonly p99: number;
  readonly at: number;
  /** The outline only: the loop to the curve and the curve to the loop (cm). */
  readonly both?: readonly [number, number];
}

/**
 * What the fit and the net need of a board, wherever they were read from: the authored board
 * (its outline and corners are what the loop checks use), the outline as a dense polyline, the
 * laws and drops at the outline's samples (`Today`: entry `e` has the parameter `s` and
 * `sample` index whose parity splits the fit from the held-out entries), the cumulative widths
 * of the net's four across ranges in v, and, for the contour kind `'stations'`, the stations'
 * normalised drops at the contour fractions.
 */
export interface ProbeSource {
  readonly board: RailsBoard;
  readonly dense: DenseOutline;
  readonly today: Today;
  /** The five range breaks (cumulative widths) of `acrossOf`. */
  readonly breaks: readonly number[];
  readonly drops: (
    which: 'deck' | 'bottom',
    gs: readonly number[],
  ) => { xs: number[]; drops: number[][] };
}

/** What a fit-and-net run returns, whatever the source. */
export interface ProbeBase {
  /** The board the probe was built for (only its authored data is read from it). */
  readonly k: { readonly board: RailsBoard };
  readonly today: Today;
  /** Held-out entries of `today`, and their loop samples. */
  readonly held: readonly number[];
  readonly heldSamples: readonly number[];
  readonly K: ClampedBasis;
  readonly O: NurbsCurve<2>;
  readonly laws: Readonly<Record<LawName, NurbsCurve<1>>>;
  readonly reports: readonly CurveReport[];
  readonly design: Design;
  readonly across: Across;
  readonly builder: Builder;
  readonly net: NurbsSurface;
  readonly ms: { readonly fits: number; readonly across: number; readonly columns: number };
  /** What `grow` did (only when it was set). */
  readonly grow?: GrowReport;
}

/** Every law and contour law fitted on one `K`. */
interface Fitted {
  readonly laws: Record<LawName, NurbsCurve<1>>;
  readonly lines: { readonly dropD: NurbsCurve<1>[]; readonly riseB: NurbsCurve<1>[] } | null;
}

/** The fits and the net of `src` for the options `o` (`o.board` is not read). */
export function probeFrom(src: ProbeSource, o: ProbeOptions): ProbeBase {
  const { today, dense } = src;
  const { fit, held } = fitEntries(today);
  const t0 = performance.now();

  // the knot vector: each driver fitted alone, adaptively
  const log = (m: string): void => {
    if (process.env.CLEAN_TRACE === '1')
      process.stderr.write(`[probe ${(performance.now() - t0).toFixed(0)} ms] ${m}\n`);
  };
  log('today read');
  const Oown = fitOutline(dense, null);
  log(`outline own ${Oown.basis.count}`);
  const own = new Map<LawName, NurbsCurve<1>>();
  for (const name of LAW_NAMES) {
    own.set(name, fitLaw(today.laws[name], today, fit, null, tolOf(name)));
    log(`${name} own ${own.get(name)!.basis.count}`);
  }
  const drivers: number[][] = [interiorOf(Oown)];
  if (o.k !== 'outline') drivers.push(interiorOf(own.get('band')!), interiorOf(own.get('tuck')!));
  if (o.k === 'all') for (const name of LAW_NAMES) drivers.push(interiorOf(own.get(name)!));
  // every span must hold samples of today's laws: the laws are the sparsest data on K
  const fitParams = fit.map((e) => today.s[e]!);
  const interior0 = unionKnots(drivers, fitParams, o.minData ?? 0);

  // every law and contour law fitted on a `K`: the one fit the ring's curves come from and, with `grow`, the fit the loop reads
  const fitOn = (K: ClampedBasis): Fitted => {
    const laws = Object.fromEntries(
      LAW_NAMES.map((name) => [name, fitLaw(today.laws[name], today, fit, K, tolOf(name))]),
    ) as Record<LawName, NurbsCurve<1>>;
    if (o.spindle !== undefined && o.spindle.length > 0) {
      // today's apex height at a crossing, from today's laws at that entry
      const last = today.s.length - 1;
      const apexAt = (e: number): number => {
        const T = today.laws;
        const tauD = T.zqd[e]! + T.band[e]! * T.sigD[e]!;
        const tauB = T.zqb[e]! + T.tuck[e]! * T.sigB[e]!;
        return tauB + T.apex[e]! * (tauD - tauB);
      };
      const pins = (zero: boolean): Partial<Record<0 | 1, LawEnd>> =>
        Object.fromEntries(
          o.spindle!.map((end) => [
            end,
            zero ? { value: 0, flat: true } : { value: apexAt(end === 0 ? 0 : last), flat: false },
          ]),
        );
      for (const name of ['band', 'tuck'] as const)
        laws[name] = fitLaw(today.laws[name], today, fit, K, tolOf(name), 'flat', pins(true));
      for (const name of ['zd', 'zqd', 'zqb', 'zr'] as const)
        laws[name] = fitLaw(today.laws[name], today, fit, K, tolOf(name), 'flat', pins(false));
    }
    if (o.contours !== 'lines') return { laws, lines: null };
    const ends = o.contourEnds ?? 'zero';
    return {
      laws,
      lines: {
        dropD: today.dropD.map((v) => fitLaw(v, today, fit, K, CLEAN_BUDGET.curveFit, ends)),
        riseB: today.riseB.map((v) => fitLaw(v, today, fit, K, CLEAN_BUDGET.curveFit, ends)),
      },
    };
  };
  const watchOf = (F: Fitted): Watched[] => {
    const all: Watched[] = LAW_NAMES.map((name) => ({
      name,
      tol: tolOf(name),
      values: today.laws[name],
      curve: F.laws[name],
    }));
    const lines = F.lines;
    if (lines !== null)
      o.gs.forEach((g, j) => {
        const tol = CLEAN_BUDGET.curveFit;
        all.push(
          { name: `deck drop g ${g}`, tol, values: today.dropD[j]!, curve: lines.dropD[j]! },
          { name: `bottom rise g ${g}`, tol, values: today.riseB[j]!, curve: lines.riseB[j]! },
        );
      });
    return all;
  };
  let K = cubicKnots(interior0);
  let fitted: Fitted | undefined;
  let grow: GrowReport | undefined;
  if (o.grow === true) {
    if (o.taperNose !== undefined)
      throw new Error('grow: taperNose rescales the laws after the fit the loop reads');
    const r = growK({
      today,
      dense,
      fitParams,
      interior: interior0,
      minData: o.minData ?? 0,
      fitOn,
      watch: watchOf,
    });
    [K, fitted, grow] = [r.K, r.fitted, r.report];
    if (o.carry !== undefined && o.carry.length > 0) {
      const had = new Set(interior0);
      const missing = interior0.filter((k) => !r.report.interior.includes(k));
      if (missing.length > 0)
        throw new Error(
          `carry: today's K is not contained in the grown K (${missing.length} knots missing)`,
        );
      const add = r.report.interior.filter((k) => !had.has(k));
      const today0 = fitOn(cubicKnots(interior0));
      const laws = { ...r.fitted.laws };
      for (const name of o.carry) laws[name] = refineKnots(today0.laws[name], add);
      fitted = { ...r.fitted, laws };
      log(`carry ${o.carry.join(', ')}: ${add.length} knots inserted`);
    }
    log(
      `grow ${r.report.status}: interior ${r.report.start} -> ${r.report.end}, ${r.report.fits} fits, ${r.report.ms.toFixed(0)} ms`,
    );
  }
  fitted ??= fitOn(K);
  const O = fitOutline(dense, K);
  const { laws } = fitted;
  const reports: CurveReport[] = [];
  {
    const e = outlineError(O, dense);
    reports.push({
      name: 'outline',
      tol: CLEAN_BUDGET.curveFit,
      ownCount: Oown.basis.count,
      onK: K.count,
      max: Math.max(e.toCurve, e.toLoop),
      p99: e.p99,
      at: e.at,
      both: [e.toCurve, e.toLoop],
    });
  }
  for (const name of LAW_NAMES) {
    const e = lawError(laws[name], today.laws[name], today, held);
    reports.push({
      name,
      tol: tolOf(name),
      ownCount: own.get(name)!.basis.count,
      onK: K.count,
      ...e,
    });
  }
  let contours: Design['contours'];
  if (o.contours === 'lines') {
    const ends = o.contourEnds ?? 'zero';
    const { dropD, riseB } = fitted.lines!;
    o.gs.forEach((g, j) => {
      for (const [nm, c, v] of [
        [`deck drop g ${g}`, dropD[j]!, today.dropD[j]!],
        [`bottom rise g ${g}`, riseB[j]!, today.riseB[j]!],
      ] as const) {
        const own1 = fitLaw(v, today, fit, null, CLEAN_BUDGET.curveFit, ends);
        reports.push({
          name: nm,
          tol: CLEAN_BUDGET.curveFit,
          ownCount: own1.basis.count,
          onK: K.count,
          ...lawError(c, v, today, held),
        });
      }
    });
    contours = {
      kind: 'lines',
      dropD: dropD.map(controlsOf),
      riseB: riseB.map(controlsOf),
    };
  } else {
    const d = src.drops('deck', o.gs);
    const b = src.drops('bottom', o.gs);
    contours = {
      kind: 'stations',
      deck: stationLaws(d.xs, d.drops),
      bottom: stationLaws(b.xs, b.drops),
    };
  }
  if (o.taperNose !== undefined) {
    // the nose half's columns only: the tail keeps its own band and tuck
    const c = o.taperNose;
    const Oc = controlsOf(O);
    for (const name of ['band', 'tuck'] as const) {
      const ctrl = controlsOf(laws[name]);
      for (let i = 0; i < K.count / 2; i++) {
        const y = Oc[2 * i + 1]!;
        ctrl[i] = ctrl[i]! * ((y * y) / (y * y + c * c));
      }
      laws[name] = makeCurve({ dim: 1, basis: K, points: ctrl });
    }
  }
  const fitsMs = performance.now() - t0;
  const design: Design = {
    K,
    O: controlsOf(O),
    laws: Object.fromEntries(LAW_NAMES.map((n) => [n, controlsOf(laws[n])])) as Record<
      LawName,
      Float64Array
    >,
    gs: o.gs,
    contours,
    railTs: o.railTs,
    tuckTs: o.tuckTs,
    ...(o.panelAt ? { panelAt: o.panelAt } : {}),
    ...(o.tipPoles ? { tipPoles: true } : {}),
    ...(o.edgeSpeed ? { edgeSpeed: true } : {}),
  };
  const t1 = performance.now();
  const [b0, b1, b2, b3, b4] = src.breaks as [number, number, number, number, number];
  const rs = o.railScale ?? 1;
  const ts = o.tuckScale ?? 1;
  const c2 = b1 + rs * (b2 - b1);
  const c3 = c2 + rs * ts * (b3 - b2);
  const breaks = [b0, b1, c2, c3, c3 + (b4 - b3)];
  const across = acrossOf(breaks, o.gs, o.railTs, o.tuckTs, o.bend ?? 1);
  const t2 = performance.now();
  const builder = builderOf(design, across);
  buildColumns(builder);
  const net = netOf(builder);
  const t3 = performance.now();
  return {
    k: { board: src.board },
    today,
    held,
    heldSamples: held.map((e) => today.sample[e]!),
    K,
    O,
    laws,
    reports,
    design,
    across,
    builder,
    net,
    ms: { fits: fitsMs, across: t2 - t1, columns: t3 - t2 },
    ...(grow !== undefined ? { grow } : {}),
  };
}
