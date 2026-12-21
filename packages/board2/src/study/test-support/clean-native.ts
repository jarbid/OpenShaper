// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the study's route into `clean/source.ts` (where the reading of a board now lives): boards
 * by fixture name, and the feature study's switch.
 */
import type { RailsBoard } from '../../trim/board';
import { nativeSource as sourceOf, sectionOf as coreSection } from '../../clean/source';
import type { NativeOptions, ProbeSource, RailRule, Section, WidthRule } from '../../clean/source';
import { studyBoard } from './boards';
import { probeFrom } from './clean-assemble';
import type { ProbeBase, ProbeOptions } from './clean-assemble';

export * from '../../clean/source';

/**
 * Study route of the feature conversion (docs/design/convert-features.md, rung R1), off by default: with
 * CONVERT_FEATURES=1 a board with enabled bottom features is read as its feature-free section.
 */
export const FEATURES_STUDY = process.env.CONVERT_FEATURES === '1';

const FEATURES = FEATURES_STUDY ? 'ignore' : 'refuse';

/** `clean/source.ts`'s, with the study's switch. */
export const sectionOf = (board: RailsBoard, from: number, to: number): Section =>
  coreSection(board, from, to, FEATURES);

/** `clean/source.ts`'s, with the study's switch. */
export const nativeSource = (board: RailsBoard, o: NativeOptions): ProbeSource =>
  sourceOf(board, { features: FEATURES, ...o });

/** What `runNative` takes: the probe's options, with the knot choice and the data per span defaulted. */
export type NativeRunOptions = Omit<ProbeOptions, 'k' | 'minData'> & {
  /** Which curves' own knots make up the shared knot vector (default `'rail'`: the outline's, the band's and the tuck's). */
  readonly k?: ProbeOptions['k'];
  /** The fewest fit entries a knot span holds (default 2: every coefficient is set by data). */
  readonly minData?: number;
  readonly step?: number;
  readonly refine?: number;
  readonly ramp?: number;
  readonly rule?: RailRule;
  readonly widthRule?: WidthRule;
};

/** The native route end to end: the board's authored data, the fits and the net. */
export function runNative(o: NativeRunOptions): ProbeBase {
  const board = studyBoard(o.board);
  return probeFrom(
    nativeSource(board, {
      gs: o.gs,
      railTs: o.railTs,
      tuckTs: o.tuckTs,
      ...(o.spacing !== undefined ? { spacing: o.spacing } : {}),
      ...(o.step !== undefined ? { step: o.step } : {}),
      ...(o.refine !== undefined ? { refine: o.refine } : {}),
      ...(o.ramp !== undefined ? { ramp: o.ramp } : {}),
      ...(o.rule !== undefined ? { rule: o.rule } : {}),
      ...(o.panelAt !== undefined ? { panelAt: o.panelAt } : {}),
      ...(o.widthRule !== undefined ? { widthRule: o.widthRule } : {}),
    }),
    { ...o, k: o.k ?? 'rail', minData: o.minData ?? 2 },
  );
}
