// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the study's route into `clean/ring.ts` (where the ring now lives): a fixture board's ring
 * end to end, with the study's options.
 */
import {
  featureWidthRule,
  halfLoopOf,
  RING_SKIRT,
  ringLayout,
  ringOf,
  skirtPanel,
} from '../../clean/ring';
import type { ApexTie, HalfLoop, Ring, RingMetric } from '../../clean/ring';
import type { RingRule } from '../../clean/source';
import { studyBoard } from './boards';
import type { ProbeBase } from './clean-assemble';
import { RING_RAIL, runNative } from './clean-native';
import type { NativeRunOptions } from './clean-native';

export * from '../../clean/faces';
export * from '../../clean/ring';

/** What {@link runRing} takes: the native run's options, less what the ring sets itself. */
export type RingRunOptions = Omit<NativeRunOptions, 'panelAt' | 'contourEnds' | 'widthRule'> & {
  /** The skirt's length (cm, default {@link RING_SKIRT}). */
  readonly skirt?: number;
  /** The width rule's numbers (default {@link RING_RAIL}). */
  readonly ring?: RingRule;
  /** The columns' energy (default `'scaled'`, the body's fold-free construction). */
  readonly metric?: RingMetric;
  /** The apex tie's ratio (default each column's own; see {@link ringOf}). */
  readonly apex?: 'column' | number;
  /** The apex's tie rows (default `'g2'`; `'g1'` is a study's variant). */
  readonly apexTie?: ApexTie;
  /** The feet's tie rows (default `'g2'`; `'g1'` is a study's option). */
  readonly footTie?: ApexTie;
  /** Hold the feet's tangent to the authored conics' (default false; a study's option). */
  readonly footTangent?: boolean;
};

/** A board's ring end to end: the authored data, the fits on `K`, the ring's columns. */
export interface RingRun {
  readonly pb: ProbeBase;
  readonly half: HalfLoop;
  readonly ring: Ring;
  readonly ms: { readonly native: number; readonly ring: number };
}

export function runRing(o: RingRunOptions): RingRun {
  const t0 = performance.now();
  const { skirt, ring: rule, metric, apex, apexTie, footTie, footTangent, ...rest } = o;
  const board = studyBoard(o.board);
  const half = halfLoopOf(board, o.spacing ?? 0.05, rule ?? RING_RAIL);
  const pb = runNative({
    ...rest,
    panelAt: skirtPanel(skirt ?? RING_SKIRT),
    contourEnds: 'flat',
    widthRule: featureWidthRule(half, rule ?? RING_RAIL),
  });
  const t1 = performance.now();
  const lay = ringLayout(o.gs, o.railTs, o.tuckTs);
  const ring = ringOf(pb.builder, lay, metric, apex, apexTie, footTie, footTangent);
  return { pb, half, ring, ms: { native: t1 - t0, ring: performance.now() - t1 } };
}
