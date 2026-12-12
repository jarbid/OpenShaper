// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: geom with the recorder of clean-frozen-rec.ts in front of the fair solver's two entry points.
 * The plain-Node bundle (rounds/h/frozen-bundle-run.mjs) resolves every other module's `@openshaper/geom`
 * to this file; vitest uses `vi.mock` with the same `wrapGeom` instead.
 */
import * as real from '@openshaper/geom';
import { wrapGeom } from './clean-frozen-rec';

export * from '@openshaper/geom';
export const { prepareFairSolver, solveFairInto } = wrapGeom(real);
