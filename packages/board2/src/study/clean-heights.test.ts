// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The heights-only fill's structure on the pebble (fast, ungated), on the defaults (U refined
 * near the corners, each end at its own factor, the stringer smooth): each fill meets the ring's foot exactly on all four
 * sides, the plan is the plan map's (refined by exact knot insertion), row 1 meets the ring's
 * tangent plane exactly at the refined Greville points, the stringer is G1, and the two fills
 * close the solid with the ring. Its numbers are read by `clean-heights.measure.test.ts`.
 */
import { surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { beforeAll, describe, expect, it } from 'vitest';
import { RING_LINES } from './test-support/clean-ends';
import { FILL_REFINE } from './test-support/clean-fills';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { mirrored } from './test-support/clean-patches';
import { PEBBLE, pebbleHalfLength, runPebble } from './test-support/clean-pebble';
import type { PebbleRun } from './test-support/clean-pebble';

/** G0 of the study's acceptance (docs/design/clean-ends.md, section 5): the fill and the ring share the foot. */
const G0 = 1e-9;
/** The stringer's G1 (degrees): the owner's smooth stringer, exact up to rounding. */
const STRINGER_DEG = 1e-6;
const DEG = 180 / Math.PI;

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
  let unrefined: Heights[];
  beforeAll(() => {
    run = runPebble(PEBBLE, { spans: 16, ...RING_LINES, footTie: 'g1', footTangent: true });
    const halfLength = pebbleHalfLength(PEBBLE);
    const of = (refine?: 'off'): Heights[] =>
      (['deck', 'bottom'] as const).map((which) =>
        heightsOf(run.ring.band, run.O, {
          which,
          gs: RING_LINES.gs,
          height: () => (which === 'deck' ? PEBBLE.h : -PEBBLE.h),
          halfLength,
          across: () => [0, 0],
          ...(refine !== undefined ? { refine } : {}),
        }),
      );
    fills = of();
    unrefined = of('off');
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

  it('the plan is the plan map: the committed fill plan refined near the corners, heights apart', () => {
    for (const [k, F] of fills.entries()) {
      const C = k === 0 ? run.deck : run.bottom;
      expect(F.surface.u.count).toBeGreaterThan(C.surface.u.count);
      expect(F.surface.v.count).toBe(C.surface.v.count);
      expect(F.sN).toBe(C.sN);
      expect(F.sT).toBe(C.sT);
      // each end at its own factor: the first span is the unrefined one split FILL_REFINE.nose / .tail times
      const U = F.surface.u;
      const U0 = unrefined[k]!.surface.u;
      const L = U.knots.length;
      const L0 = U0.knots.length;
      expect((U0.knots[4]! - U0.knots[3]!) / (U.knots[4]! - U.knots[3]!)).toBeCloseTo(
        FILL_REFINE.nose,
        9,
      );
      expect(
        (U0.knots[L0 - 4]! - U0.knots[L0 - 5]!) / (U.knots[L - 4]! - U.knots[L - 5]!),
      ).toBeCloseTo(FILL_REFINE.tail, 9);
      // the plan: the unrefined fill's (the plan map on the ring's U), unchanged by the insertion
      const P = unrefined[k]!.surface;
      for (let i = 0; i <= 20; i++)
        for (const w of [0, 0.1, 0.3, 0.5]) {
          const u = F.sN + ((F.sT - F.sN) * i) / 20;
          const a = surfacePoint(F.surface, u, w);
          const b = surfacePoint(P, u, w);
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(G0);
        }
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
      // row 1 at the refined U's interior Greville points: the fill's partial in the ring's tangent plane
      const U = F.surface.u;
      for (let i = 1; i < U.count - 1; i++) {
        const u = (U.knots[i + 1]! + U.knots[i + 2]! + U.knots[i + 3]!) / 3;
        const q = surfaceDerivatives(F.surface, u, 0, 1);
        const r = surfaceDerivatives(run.ring.band, u, F.vFoot, 1);
        const N = [
          r.Su.y * r.Sv.z - r.Su.z * r.Sv.y,
          r.Su.z * r.Sv.x - r.Su.x * r.Sv.z,
          r.Su.x * r.Sv.y - r.Su.y * r.Sv.x,
        ];
        const g = -(N[0]! * q.Sv.x + N[1]! * q.Sv.y) / N[2]!;
        expect(Math.abs(q.Sv.z - g)).toBeLessThan(G0);
      }
    }
  });

  it('the stringer is G1 on both fills', () => {
    const normal = (S: NurbsSurface, u: number, side: 'left' | 'right'): number[] => {
      const d = surfaceDerivatives(S, u, 0.5, 1, { v: side });
      const n = [
        d.Su.y * d.Sv.z - d.Su.z * d.Sv.y,
        d.Su.z * d.Sv.x - d.Su.x * d.Sv.z,
        d.Su.x * d.Sv.y - d.Su.y * d.Sv.x,
      ];
      const l = Math.hypot(n[0]!, n[1]!, n[2]!);
      return n.map((c) => c / l);
    };
    for (const F of fills)
      for (let i = 1; i < 40; i++) {
        const u = F.sN + ((F.sT - F.sN) * i) / 40;
        const a = normal(F.surface, u, 'left');
        const b = normal(F.surface, u, 'right');
        const c = Math.min(1, Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!));
        const cross = Math.hypot(
          a[1]! * b[2]! - a[2]! * b[1]!,
          a[2]! * b[0]! - a[0]! * b[2]!,
          a[0]! * b[1]! - a[1]! * b[0]!,
        );
        expect(Math.atan2(cross, c) * DEG).toBeLessThan(STRINGER_DEG);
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
