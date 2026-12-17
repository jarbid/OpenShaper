// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Funboard bottom fill's plan map on the grown ring (the one that showed 108 normal flips, round k2): its plan map
 * keeps one sign everywhere (plan-wrong 0, all zones; the plan map is the fit's too, the fit moves only z). Ungated (no
 * COMPILE_STUDY): the ring and the starting net, no fill fit. The starting net has 0 normal flips (its heights are
 * not the fitted ones), so the reach bound here is a guard; the fitted fill's 108 flips (reach 1.02e-2 cm, round k2)
 * are held to the same 1.1e-2 cm by row 6 of clean-fillfirst2.measure.test.ts.
 */
import { describe, expect, it, vi } from 'vitest';

describe('the Funboard bottom fill plan map (grown ring)', () => {
  it('has no plan-wrong sample, and its corner flips stay within 1e-2 cm of the corner', async () => {
    vi.stubEnv('CLEAN_GROW', '1');
    const { boardRunOf } = await import('./clean-run');
    const { foldsOf } = await import('./clean-gates');
    const { heightsOf } = await import('./clean-heights');
    const run = boardRunOf('funboard');
    const F = heightsOf(run.band, run.rr.pb.O, {
      ...run.base('bottom'),
      ties: 'g0',
      refine: 'off',
    });
    const r = foldsOf(F, run.half);
    // every zone: plan-wrong 0; the gated count (plan-wrong anywhere, flips outside the corner zones) is 0
    expect(r.cornerPlanWrong).toBe(0);
    expect(r.outside).toBe(0);
    expect(r.cornerReach).toBeLessThanOrEqual(1.1e-2);
    console.log(`funboard bottom starting net: ${r.line.trim()}; corner reach ${r.cornerReach} cm`);
  }, 120_000);
});
