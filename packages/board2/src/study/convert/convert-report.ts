// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Study only (docs/design/convert-features.md, section 5 and rung R0): the conversion report of one board, read
 * from the ring and fills the study already builds, with no new geometry. It computes numbers and returns records;
 * it writes nothing and imports no test framework, so the tool of rung R7 can call it unchanged.
 *
 * Fields (section 5): the ring's deviation from today's view mesh both ways, by region, max and p95 against
 * `CONVERSION_BUDGET`; per fill the body against the authored panel, the folds (plan-wrong and normal flips, outside
 * and inside `cornerZone`), the G0 and G1 of the four seams, and containment; the feature gate (rungs R1 and later,
 * `featureGateRow`). Not read here: OpenCascade's solid (rung R7), curvature sign changes per section (rung R1 reads
 * them in the feature band).
 */
import type { Kernel } from '../test-support/strip';
import type { ProbeBase } from '../test-support/clean-assemble';
import type { HalfLoop } from '../test-support/clean-ends';
import { CLEAN_BUDGET, CONVERSION_BUDGET } from '../test-support/clean-budget';
import { stats } from '../test-support/boards';
import { containFace } from '../test-support/clean-contain';
import { e2, foldsOf } from '../test-support/clean-gates';
import { againstAuthored } from '../test-support/clean-gates-authored';
import type { Heights } from '../test-support/clean-heights';
import { meshOnto, toMesh } from '../test-support/clean-ring-mesh';
import type { BoardRun, SeamsFor } from '../test-support/clean-run';
import type { NurbsSurface } from '@openshaper/geom';

export const REGIONS = ['nose', 'rails', 'corners', 'tail', 'all'] as const;
export type Region = (typeof REGIONS)[number];

/** The ring's s at which the default fill's two corners lie, and the half outline's length (cm). */
export interface CornerS {
  readonly sN: number;
  readonly sT: number;
  readonly half: number;
}

/**
 * A ring sample's region by its s: `corners` within `cornerZone` (cm of outline) of a fill corner, else `nose` for
 * s < 0.02, `tail` for s > 0.85, `rails` for the rest (the regions of convert-k2.md, section B).
 */
export function regionOf(u: number, c: CornerS): Exclude<Region, 'all'> {
  if (
    Math.abs(u - c.sN) * c.half < CLEAN_BUDGET.cornerZone ||
    Math.abs(u - c.sT) * c.half < CLEAN_BUDGET.cornerZone
  )
    return 'corners';
  return u < 0.02 ? 'nose' : u > 0.85 ? 'tail' : 'rails';
}

/** One cell of the deviation table: a region and a direction against the budget. */
export interface DeviationRow {
  readonly region: Region;
  readonly direction: 'ring to mesh' | 'mesh to ring';
  readonly n: number;
  readonly far: number;
  readonly max: number;
  readonly maxAt: number;
  readonly p95: number;
  readonly p99: number;
  readonly passMax: boolean;
  readonly passTypical: boolean;
}

/** The distances of samples at ring parameters `us`, as rows by region (and `all`). */
export function deviationRows(
  direction: DeviationRow['direction'],
  us: readonly number[],
  ds: readonly number[],
  c: CornerS,
): DeviationRow[] {
  return REGIONS.map((region) => {
    const idx = us
      .map((_u, k) => k)
      .filter((k) => region === 'all' || regionOf(us[k]!, c) === region);
    const st = stats(idx.map((k) => ds[k]!));
    const at = idx.reduce((m, k) => (ds[k]! > (ds[m] ?? -1) ? k : m), idx[0] ?? 0);
    return {
      region,
      direction,
      n: st.n,
      far: st.far,
      max: st.max,
      maxAt: us[at] ?? NaN,
      p95: st.p95,
      p99: st.p99,
      passMax: st.max <= CONVERSION_BUDGET.maxDeviation,
      passTypical: st.p95 <= CONVERSION_BUDGET.typicalDeviation,
    };
  });
}

/** What the ring deviation reads: the band, the outline's loop, the probe base, and today's mesh as a kernel. */
export interface RingToRead {
  readonly band: NurbsSurface;
  readonly half: HalfLoop;
  readonly pb: ProbeBase;
}

/** The ring against today's view mesh over the whole outline, both ways, by region. */
export function ringDeviation(
  ring: RingToRead,
  K: Kernel,
  c: CornerS,
  nU = 4001,
): { rows: DeviationRow[]; meshVertices: number } {
  const A = toMesh(ring.band, K, 0, 1, nU);
  const B = meshOnto(ring.band, K, ring.half, ring.pb, [0, 1]);
  return {
    rows: [
      ...deviationRows('ring to mesh', A.us, A.ds, c),
      ...deviationRows('mesh to ring', B.us, B.ds, c),
    ],
    meshVertices: B.n,
  };
}

/** One fill against the authored panel and the engine's own checks. */
export interface FillReport {
  readonly which: Heights['which'];
  /** The body's signed largest miss against the authored panel (cm), where, and the budget it is read against. */
  readonly body: number;
  readonly bodyAt: string;
  readonly folds: ReturnType<typeof foldsOf>;
  readonly containmentOutside: number;
  /** G0 along the foot (cm), four seams. */
  readonly g0: number;
  /** G1 of the plus side seams outside cornerZone (deg): nose, tail. NaN when wholly inside cornerZone. */
  readonly g1Plus: readonly [number, number];
  readonly g1Minus: readonly [number, number];
}

export function fillReport(run: BoardRun, F: Heights, seamsFor: SeamsFor): FillReport {
  const w = F.which;
  const seams = seamsFor(F);
  const A = againstAuthored(F, run.heightOf(w), run.to, run.half);
  return {
    which: w,
    body: A.body,
    bodyAt: A.lines[1]!.replace(/^.* cm at /, ''),
    folds: foldsOf(F, run.half),
    containmentOutside: containFace(w, F.surface, run.loop, 400, 120).outside,
    g0: Math.max(...seams.map((s) => s.gap)),
    g1Plus: [seams[0]!.ends[0]!.out, seams[0]!.ends[1]!.out],
    g1Minus: [seams[1]!.ends[0]!.out, seams[1]!.ends[1]!.out],
  };
}

/**
 * A feature's gate (docs/design/convert-features.md, section 2; PROPOSED, owner call 1 is pending): over the feature's
 * support, the summed bottom less the original is at most 0.1 of the feature's peak depth and at most 0.03 cm.
 */
export interface FeatureGateRow {
  readonly feature: string;
  readonly authoredPeak: number;
  readonly foundPeak: number;
  /** Largest |converted - original| over the support (cm). */
  readonly worst: number;
  /** The limit: min(0.1 * authoredPeak, 0.03). */
  readonly limit: number;
  readonly pass: boolean;
}

export function featureGateRow(
  feature: string,
  authoredPeak: number,
  foundPeak: number,
  worst: number,
  gate: { readonly share: number; readonly cm: number },
): FeatureGateRow {
  const limit = Math.min(gate.share * Math.abs(authoredPeak), gate.cm);
  return { feature, authoredPeak, foundPeak, worst, limit, pass: worst <= limit };
}

export interface ConvertReport {
  readonly board: string;
  readonly ringTag: string;
  readonly cornerS: CornerS;
  readonly ring: readonly DeviationRow[];
  readonly meshVertices: number;
  readonly fills: readonly FillReport[];
  readonly featureGate: readonly FeatureGateRow[];
}

/** The report as markdown lines. */
export function renderReport(r: ConvertReport): string[] {
  const out: string[] = [
    `## ${r.board} (${r.ringTag})`,
    '',
    `Fill corners at s ${r.cornerS.sN.toFixed(4)} (nose) and ${r.cornerS.sT.toFixed(4)} (tail), half outline ${r.cornerS.half.toFixed(2)} cm; mesh vertices kept for mesh to ring ${r.meshVertices}`,
    '',
    '| Region | direction | n (off) | max (cm) | at s | p95 (cm) | p99 (cm) | max <= 0.3 | p95 <= 0.1 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |',
    ...r.ring.map(
      (x) =>
        `| ${x.region} | ${x.direction} | ${x.n} (${x.far}) | ${x.max.toFixed(4)} | ${x.maxAt.toFixed(4)} | ${x.p95.toFixed(4)} | ${x.p99.toFixed(4)} | ${x.passMax ? 'yes' : 'NO'} | ${x.passTypical ? 'yes' : 'NO'} |`,
    ),
    '',
  ];
  for (const F of r.fills)
    out.push(
      `${F.which}: body against the authored panel ${e2(F.body)} cm at ${F.bodyAt}; folds gated ${F.folds.outside}, corner flips ${F.folds.cornerFlips} (reach ${F.folds.cornerReach.toFixed(4)} cm), corner plan-wrong ${F.folds.cornerPlanWrong}; containment outside ${F.containmentOutside}; G0 ${e2(F.g0)} cm; side-seam G1 outside cornerZone nose/tail plus ${e2(F.g1Plus[0])}/${e2(F.g1Plus[1])}, minus ${e2(F.g1Minus[0])}/${e2(F.g1Minus[1])} deg`,
      '',
    );
  for (const g of r.featureGate)
    out.push(
      `feature gate ${g.feature}: peak authored ${g.authoredPeak.toFixed(4)} found ${g.foundPeak.toFixed(4)}, worst ${g.worst.toExponential(2)} against limit ${g.limit.toExponential(2)}: ${g.pass ? 'met' : 'NOT met'}`,
      '',
    );
  return out;
}
