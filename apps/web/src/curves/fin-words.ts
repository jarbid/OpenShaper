// SPDX-License-Identifier: GPL-3.0-or-later
/** What a fin's choices are called, on the screen and on paper. */
import type { Fin, FinSet } from '@openshaper/board2/core';

export const FIN_SYSTEMS: readonly (readonly [FinSet['system'], string])[] = [
  ['fcs-ii', 'FCS II'],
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
