// SPDX-License-Identifier: GPL-3.0-or-later
/** What a fin's choices are called, on the screen and on paper. */
import type { Fin, FinPlan, FinSet } from '@openshaper/board2/core';
import { fmtLen, type LengthUnit } from '../lengths';

export const FIN_SYSTEMS: readonly (readonly [FinSet['system'], string])[] = [
  ['fcs-ii', 'FCS II'],
  ['fcs-fusion', 'FCS Fusion'],
  ['futures', 'Futures'],
  ['fcs-x2', 'FCS (x2 plugs)'],
  ['glass-on', 'Glassed on'],
];
export const FIN_BLADES: readonly (readonly [Fin['blade'], string])[] = [
  ['side', 'Side fin'],
  ['single', 'Single'],
  ['noserider', 'Noserider'],
  ['keel', 'Keel'],
];
/** The long boxes of a single fin or a noserider, the usual one first; it is stored as no pick at all. */
export const LONG_BOXES: readonly (readonly ['' | NonNullable<FinSet['longBox']>, string])[] = [
  ['', 'US 10½ in (usual)'],
  ['us-8.5', 'US 8½ in'],
  ['fcs-10', 'FCS 10 in'],
  ['futures-10.75', 'Futures 1-Shot 10¾ in'],
  ['futures-8', 'Futures 1-Shot 8 in'],
];

/** The size of what is routed for one fin, in a line. */
export function boxSays(boxes: FinPlan['boxes'], units: LengthUnit): string | null {
  const [box] = boxes;
  if (!box) return null;
  const { figure } = box.layers[0]!;
  const deep = `${fmtLen(box.layers.at(-1)!.depth, units)} deep`;
  return boxes.length > 1
    ? `${boxes.length} holes ${fmtLen(figure.width, units)} across, ${deep}`
    : `Hole ${fmtLen(figure.length, units)} × ${fmtLen(figure.width, units)}, ${deep}`;
}
