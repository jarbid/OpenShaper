// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The boards a design starts from, stored as curves. They are drawn from the sizes in `study/test-support/starters.ts`,
 * which lie within what real boards of each kind measure (docs/design/feature-presets.md); `study/starters.test.ts` holds
 * them to that.
 */
import type { CurvesBoard } from '../core/types';
import data from './boards.json';

export interface Starter {
  readonly name: string;
  readonly board: CurvesBoard;
}

export const STARTERS = data as unknown as readonly Starter[];
