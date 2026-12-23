// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The boards a design starts from, stored as curves. They were made once, from today's five starting boards without
 * their bottom contours (`study/test-support/starters.ts` says how), and are the boards from then on: nothing is
 * converted when one is opened. `study/starters.test.ts` holds them to the owner's 3 mm at most and 1 mm typical.
 */
import type { CurvesBoard } from '../core/types';
import data from './boards.json';

export interface Starter {
  readonly name: string;
  readonly board: CurvesBoard;
}

export const STARTERS = data as unknown as readonly Starter[];
