// SPDX-License-Identifier: GPL-3.0-or-later
/** The reel's template with the fin setups of the kernel's boards; the rest of it is in `reel-template.ts`. */
import { FIN_SETUP_LABELS, type FinSetup } from '@openshaper/kernel';
import { specRows, type ReelSpecInput, type ReelSpecRow } from './reel-template';

export * from './reel-template';

export const reelSpecRows = (specs: ReelSpecInput, finSetup: FinSetup): ReelSpecRow[] =>
  specRows(specs, FIN_SETUP_LABELS[finSetup]);
