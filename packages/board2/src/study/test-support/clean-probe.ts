// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the clean-model probe's set-up (docs/design/clean-model.md, section 9): today's
 * board read along its outline, the design curves fitted to it one by one on a shared knot
 * vector `K`, and the net built from them by the rules of `clean-net.ts`.
 *
 * `K` is driven by the outline and the rail's band and tuck: each is fitted by itself,
 * adaptively, to its tolerance, and `K` is the union of their knots (`'rail'`), or of every
 * law's (`'all'`), or the outline's alone (`'outline'`). Every other law is then fitted on `K`
 * and reports its own adaptive need beside its error on `K`.
 */
import { curvePoint } from '@openshaper/geom';
import type { ClampedBasis, NurbsCurve } from '@openshaper/geom';
import { CLEAN_BUDGET } from './clean-budget';
import {
  cubicKnots,
  denseOutline,
  fitEntries,
  fitLaw,
  fitOutline,
  interiorOf,
  LAW_NAMES,
  lawError,
  outlineError,
  stationDrops,
  stationLaws,
  todayAlong,
  tolOf,
  unionKnots,
} from './clean-curves';
import type { LawName, Today } from './clean-curves';
import { acrossOf, buildColumns, builderOf, controlsOf, netOf } from './clean-net';
import type { Across, Builder, Design, PanelAt } from './clean-net';
import { evenTaus, halfLayout, siteData } from './fit-layout';
import type { HalfLayout, SiteData } from './fit-layout';
import { kernelOf } from './strip';
import type { Kernel } from './strip';
import { studyBoard } from './boards';
import type { NurbsSurface } from '@openshaper/geom';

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

export interface Probe {
  readonly k: Kernel;
  readonly layout: HalfLayout;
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
  /** Stage 6's site data on the even samples, used only to seed projections. */
  readonly seeds: SiteData;
  readonly ms: { readonly fits: number; readonly across: number; readonly columns: number };
}

export function runProbe(o: ProbeOptions): Probe {
  const k = kernelOf(studyBoard(o.board), false);
  const layout = halfLayout(k, {
    taus: [evenTaus(4), ...[1, 2, 3].map(() => evenTaus(4).slice(1))],
  });
  const dense = denseOutline(k, o.spacing ?? 0.05);
  const today = todayAlong(layout, k, o.gs, (x, y, sb) => dense.sAt(x, y, sb), o.panelAt);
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
  const K = cubicKnots(unionKnots(drivers, fitParams, o.minData ?? 0));

  const O = fitOutline(dense, K);
  const laws = Object.fromEntries(
    LAW_NAMES.map((name) => [name, fitLaw(today.laws[name], today, fit, K, tolOf(name))]),
  ) as Record<LawName, NurbsCurve<1>>;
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
    const dropD = today.dropD.map((v) => fitLaw(v, today, fit, K, CLEAN_BUDGET.curveFit, 'zero'));
    const riseB = today.riseB.map((v) => fitLaw(v, today, fit, K, CLEAN_BUDGET.curveFit, 'zero'));
    o.gs.forEach((g, j) => {
      for (const [nm, c, v] of [
        [`deck drop g ${g}`, dropD[j]!, today.dropD[j]!],
        [`bottom rise g ${g}`, riseB[j]!, today.riseB[j]!],
      ] as const) {
        const own1 = fitLaw(v, today, fit, null, CLEAN_BUDGET.curveFit, 'zero');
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
    const d = stationDrops(today, k, 'deck', o.gs);
    const b = stationDrops(today, k, 'bottom', o.gs);
    contours = {
      kind: 'stations',
      deck: stationLaws(d.xs, d.drops),
      bottom: stationLaws(b.xs, b.drops),
    };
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
  const across = acrossOf(layout.breaks, o.gs, o.railTs, o.tuckTs, o.bend ?? 1);
  const t2 = performance.now();
  const builder = builderOf(design, across);
  buildColumns(builder);
  const net = netOf(builder);
  const t3 = performance.now();
  const seeds = siteData(
    layout,
    k,
    layout.samples.filter((i) => i % 2 === 0),
  );
  return {
    k,
    layout,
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
    seeds,
    ms: { fits: fitsMs, across: t2 - t1, columns: t3 - t2 },
  };
}

/** A law's value at `s` (for checks against what the shaper typed). */
export const lawValue = (c: NurbsCurve<1>, s: number): number => curvePoint(c, s);
