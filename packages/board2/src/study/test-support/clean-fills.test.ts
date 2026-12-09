// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The fills' structure on the pebble (fast, ungated): the fill meets the ring's foot exactly on
 * all four sides, the faces close, and the pebble's closed forms are what Steiner says. The
 * oracle's numbers are read by `clean-fills.measure.test.ts` (part `pebble`).
 */
import { surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { beforeAll, describe, expect, it } from 'vitest';
import { RING_LINES } from './clean-ends';
import { mirrored } from './clean-patches';
import { PEBBLE, pebbleDistance, pebbleOracle, runPebble } from './clean-pebble';
import type { PebbleRun } from './clean-pebble';

/** G0 of the study's acceptance (docs/design/clean-ends.md, section 5): the fill and the ring share the foot. */
const G0 = 1e-9;

/** The largest distance between two edges sampled at matching fractions, the second's run reversed when `flip`. */
function edgeGap(
  a: (t: number) => { x: number; y: number; z: number },
  b: (t: number) => { x: number; y: number; z: number },
  flip: boolean,
): number {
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

describe('the fills on the pebble', () => {
  let run: PebbleRun;
  beforeAll(() => {
    run = runPebble(PEBBLE, { spans: 16, ...RING_LINES });
  }, 60_000);

  it('the closed forms are Steiner', () => {
    // a ball: K_in a point (length = width = 0)
    const o = pebbleOracle({ length: 0, width: 0, h: 2 });
    expect(o.V).toBeCloseTo(((4 * Math.PI) / 3) * 8, 12);
    expect(o.S).toBeCloseTo(4 * Math.PI * 4, 12);
    // the tail tip (0, 0, 0) and a deck point lie on the surface, the spine inside it
    expect(pebbleDistance(PEBBLE, 0, 0, 0)).toBeCloseTo(0, 14);
    expect(pebbleDistance(PEBBLE, 10, 1, PEBBLE.h)).toBeCloseTo(0, 14);
    expect(pebbleDistance(PEBBLE, 10, 0, 0)).toBeCloseTo(-PEBBLE.h, 14);
  });

  it('each fill meets the ring foot on all four sides (G0)', () => {
    for (const F of [run.deck, run.bottom]) {
      const v = F.which === 'deck' ? F.mid.v.domain[0] : F.mid.v.domain[1];
      const S = F.surface;
      expect(edgeGap(at(S, 'u', 0), at(F.mid, 'u', v), false)).toBeLessThan(G0);
      expect(edgeGap(at(S, 'u', 1), at(mirrored(F.mid), 'u', v), false)).toBeLessThan(G0);
      // the nose stretch runs from the minus corner, the fill's u = sN column from the plus
      expect(edgeGap(at(S, 'v', F.sN), at(F.nose, 'u', v), true)).toBeLessThan(G0);
      expect(edgeGap(at(S, 'v', F.sT), at(F.tail, 'u', v), false)).toBeLessThan(G0);
    }
  });

  it('the solid closes: four faces, the fills oriented against each other', () => {
    expect(run.faces.map((f) => f.name)).toEqual(['ring +', 'ring -', 'deck', 'bottom']);
    const sense = Object.fromEntries(run.faces.map((f) => [f.name, f.sameSense]));
    expect(sense['ring +']).not.toBe(sense['ring -']);
    expect(sense['deck']).not.toBe(sense['bottom']);
    expect(run.deck.sN).toBeCloseTo(run.bottom.sN, 12);
  });
});
