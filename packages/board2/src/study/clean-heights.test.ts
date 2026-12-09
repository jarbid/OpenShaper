// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The heights-only fill's structure on the pebble (fast, ungated): each fill meets the ring's
 * foot exactly on all four sides, the plan is the plan map's, and the two fills close the solid
 * with the ring. Its numbers are read by `clean-heights.measure.test.ts`.
 */
import { surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { beforeAll, describe, expect, it } from 'vitest';
import { RING_LINES } from './test-support/clean-ends';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { mirrored } from './test-support/clean-patches';
import { PEBBLE, pebbleHalfLength, runPebble } from './test-support/clean-pebble';
import type { PebbleRun } from './test-support/clean-pebble';

/** G0 of the study's acceptance (docs/design/clean-ends.md, section 5): the fill and the ring share the foot. */
const G0 = 1e-9;

type P3 = { x: number; y: number; z: number };

/** The largest distance between two edges sampled at matching fractions, the second's run reversed when `flip`. */
function edgeGap(a: (t: number) => P3, b: (t: number) => P3, flip: boolean): number {
  let g = 0;
  for (let k = 0; k <= 50; k++) {
    const t = k / 50;
    const p = a(t);
    const q = b(flip ? 1 - t : t);
    g = Math.max(g, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
  }
  return g;
}

const at = (S: NurbsSurface, dir: 'u' | 'v', fixed: number) => (t: number) => {
  const [a, b] = dir === 'u' ? S.u.domain : S.v.domain;
  const s = a + t * (b - a);
  return dir === 'u' ? surfacePoint(S, s, fixed) : surfacePoint(S, fixed, s);
};

describe('the heights-only fill on the pebble', () => {
  let run: PebbleRun;
  let fills: Heights[];
  beforeAll(() => {
    run = runPebble(PEBBLE, { spans: 16, ...RING_LINES, footTie: 'g1', footTangent: true });
    const halfLength = pebbleHalfLength(PEBBLE);
    fills = (['deck', 'bottom'] as const).map((which) =>
      heightsOf(run.ring.band, run.O, {
        which,
        gs: RING_LINES.gs,
        height: () => (which === 'deck' ? PEBBLE.h : -PEBBLE.h),
        halfLength,
        across: () => [0, 0],
      }),
    );
  }, 60_000);

  it('each fill meets the ring foot on all four sides (G0)', () => {
    for (const F of fills) {
      const S = F.surface;
      const v = F.vFoot;
      expect(edgeGap(at(S, 'u', 0), at(F.mid, 'u', v), false)).toBeLessThan(G0);
      expect(edgeGap(at(S, 'u', 1), at(mirrored(F.mid), 'u', v), false)).toBeLessThan(G0);
      expect(edgeGap(at(S, 'v', F.sN), at(F.nose, 'u', v), true)).toBeLessThan(G0);
      expect(edgeGap(at(S, 'v', F.sT), at(F.tail, 'u', v), false)).toBeLessThan(G0);
    }
  });

  it('the plan is the plan map: the committed fill plan, heights apart', () => {
    for (const [k, F] of fills.entries()) {
      const C = k === 0 ? run.deck : run.bottom;
      expect(F.surface.u.count).toBe(C.surface.u.count);
      expect(F.surface.v.count).toBe(C.surface.v.count);
      expect(F.sN).toBe(C.sN);
      expect(F.sT).toBe(C.sT);
    }
  });

  it('the collocations are exact and the corners are reported', () => {
    for (const F of fills) {
      for (const c of F.chains) expect(c.maxError).toBeLessThan(G0);
      expect(F.redundancy.map((r) => r.corner).sort()).toEqual([
        'nose +',
        'nose -',
        'tail +',
        'tail -',
      ]);
    }
  });

  it('the solid closes: the fills share the ring corners and face against each other', () => {
    const [deck, bottom] = fills as [Heights, Heights];
    expect(deck.sN).toBeCloseTo(bottom.sN, 12);
    expect(deck.sT).toBeCloseTo(bottom.sT, 12);
    const u = 0.5 * (deck.sN + deck.sT);
    const nz = (S: NurbsSurface): number => {
      const d = surfaceDerivatives(S, u, 0.25, 1);
      return d.Su.x * d.Sv.y - d.Su.y * d.Sv.x;
    };
    // the same parameterisation in plan: one of the two is reversed to face outward
    expect(Math.sign(nz(deck.surface))).toBe(Math.sign(nz(bottom.surface)));
    expect(surfacePoint(deck.surface, u, 0.5).z).toBeGreaterThan(
      surfacePoint(bottom.surface, u, 0.5).z,
    );
  });
});
