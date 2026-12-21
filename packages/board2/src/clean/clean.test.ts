// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The new engine as the app uses it. The oracles are closed forms (a board whose volume, area and sections
 * are known) and the surface itself: everything drawn or measured must be on it.
 */
import {
  clampedBasis,
  surfaceDerivatives,
  surfaceFromHomogeneous,
  surfacePoint,
} from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { studyBoard } from '../study/test-support/boards';
import type { RailsBoard } from '../trim/board';
import { CLEAN_BUDGET } from './budget';
import { buildClean, CLEAN_FACE, measureClean, meshClean, probeClean, sectionClean } from './index';
import type { CleanSurface } from './index';
import { integrateFaces } from './measure';
import { footOf, seamSamples } from './seam';

const plain = (b: RailsBoard): RailsBoard => ({ ...b, features: [] });
const built = (b: RailsBoard): CleanSurface => {
  const r = buildClean(b);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

const shortboard = built(plain(studyBoard('shortboard')));
const fish = built(plain(studyBoard('fish-shortboard')));
const swallow = built(plain(studyBoard('swallow-shortboard')));

describe('the surfaces', () => {
  it('are one per element, named as a shaper names them', () => {
    expect(shortboard.faces.map((f) => f.kind)).toEqual(['deck', 'bottom', 'nose', 'rail', 'rail']);
    expect(shortboard.faces.map((f) => f.name)).toEqual([
      'deck',
      'bottom',
      'nose fillet',
      'rail +',
      'rail -',
    ]);
  });

  it('close: the summed normal over all of them is nothing', () => {
    const m = measureClean(shortboard);
    expect(m.open / m.surfaceArea).toBeLessThan(1e-12);
  });

  it('meet the rail within the smoothness budget on the Shortboard', () => {
    expect(shortboard.report.seam.degrees).toBeLessThan(CLEAN_BUDGET.g1Degrees);
  });
});

describe('the mesh', () => {
  const m = meshClean(shortboard, { curvature: true });
  const p = (i: number): [number, number, number] => [
    m.positions[3 * i]!,
    m.positions[3 * i + 1]!,
    m.positions[3 * i + 2]!,
  ];

  it.each([
    ['the Shortboard', shortboard],
    ['the Fish', fish],
    ['the Swallow', swallow],
  ])(
    'has no crack and no overlap on %s: every edge has two triangles, running opposite ways',
    (_, c) => {
      const m = meshClean(c);
      // vertices are told apart by place alone, not by the mesh's own bookkeeping
      const key = (i: number): string =>
        [0, 1, 2].map((q) => m.positions[3 * i + q]! || 0).join(',');
      const ids = new Map<string, number>();
      const id = Array.from({ length: m.vertexCount }, (_, i) => {
        const k = key(i);
        if (!ids.has(k)) ids.set(k, ids.size);
        return ids.get(k)!;
      });
      const edges = new Map<number, number>();
      for (let t = 0; t < m.indices.length; t += 3) {
        const v = [0, 1, 2].map((q) => id[m.indices[t + q]!]!);
        for (let q = 0; q < 3; q++) {
          const [a, b] = [v[q]!, v[(q + 1) % 3]!];
          expect(a).not.toBe(b);
          const k = Math.min(a, b) * ids.size + Math.max(a, b);
          edges.set(k, (edges.get(k) ?? 0) + (a < b ? 1 : -1));
        }
      }
      expect([...edges.values()].filter((n) => n !== 0)).toEqual([]);
      // one closed surface with no holes through it
      expect(ids.size - edges.size + m.indices.length / 3).toBe(2);
    },
  );

  it('has unit normals that agree with its triangles, but for slivers at the nose fillet', () => {
    // a panel's corner is a straight angle, so within `cornerZone` of one its cells are slivers whose
    // flat faces turn away from the surface; they are drawn with the surface's own normals
    const { ring, deck } = shortboard.parts;
    const corners = [deck.sN, deck.sT].flatMap((s) =>
      [1, 3].map((v) => {
        const q = surfacePoint(ring.band, s, v);
        return [q.x, q.y];
      }),
    );
    let worst = 1;
    let slivers = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const v = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!];
      const [a, b, c] = [p(v[0]!), p(v[1]!), p(v[2]!)];
      const u = b.map((x, k) => x - a[k]!);
      const w = c.map((x, k) => x - a[k]!);
      const n = [
        u[1]! * w[2]! - u[2]! * w[1]!,
        u[2]! * w[0]! - u[0]! * w[2]!,
        u[0]! * w[1]! - u[1]! * w[0]!,
      ];
      const area = Math.hypot(...n);
      const sliver = corners.some(
        (q) => Math.hypot(a[0] - q[0]!, Math.abs(a[1]) - q[1]!) < CLEAN_BUDGET.cornerZone,
      );
      let agree = 1;
      for (const i of v) {
        const q = [0, 1, 2].map((k) => m.normals[3 * i + k]!);
        expect(Math.hypot(...q)).toBeCloseTo(1, 5);
        agree = Math.min(agree, (q[0]! * n[0]! + q[1]! * n[1]! + q[2]! * n[2]!) / area);
      }
      if (!sliver) worst = Math.min(worst, agree);
      else if (agree < 0.9) slivers += area / 2;
    }
    expect(worst).toBeGreaterThan(0.9);
    // all of them together: under a tenth of a square centimetre
    expect(slivers).toBeLessThan(0.1);
  });

  it('gives every part its Patches id, and its band edges first among the seams', () => {
    const { deck, bottom, rail, corner, tuck } = CLEAN_FACE;
    expect([...new Set(m.face)].sort((a, b) => a - b)).toEqual(
      [deck, bottom, rail, corner, rail + tuck, corner + tuck].sort((a, b) => a - b),
    );
    for (let t = 0; t < m.indices.length; t += 3)
      expect(m.face[m.indices[t]!]).toBe(m.face[m.indices[t + 1]!]);
    expect(m.seams.bandEdges).toBeGreaterThan(100);
    expect(m.seams.positions.length % 6).toBe(0);
  });

  it('approaches the volume integrated over the surfaces', () => {
    let v = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [p(m.indices[t]!), p(m.indices[t + 1]!), p(m.indices[t + 2]!)];
      v +=
        (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) +
          a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) +
          a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) /
        6;
    }
    const exact = measureClean(shortboard).volume;
    expect(v).toBeLessThan(exact);
    expect((exact - v) / exact).toBeLessThan(0.001);
  });
});

describe('a section', () => {
  it('lies on the surface at its own place, from the stringer round to the stringer', () => {
    for (const x of [0, 2, 40, 95.5, 170, shortboard.length]) {
      const s = sectionClean(shortboard, x);
      expect(s[0]).toBeCloseTo(0, 9);
      expect(s[s.length - 2]).toBeCloseTo(0, 9);
      expect(s[1]!).toBeLessThan(s[s.length - 1]!);
    }
  });

  it('is the authored station away from the rails', () => {
    // the deck and the bottom are the shaper's own curves there: within the design curves' tolerance
    const { section } = shortboard.parts;
    for (const x of [45, 95, 140]) {
      const s = sectionClean(shortboard, x);
      const half = s.length / 4;
      for (let i = 0; i < s.length / 2; i++) {
        const [y, z] = [s[2 * i]!, s[2 * i + 1]!];
        if (y > 12) continue;
        const which = i < half ? 'bottom' : 'deck';
        expect(Math.abs(z - section.height(which, x, y))).toBeLessThan(CLEAN_BUDGET.curveFit);
      }
    }
  });

  it.each([
    ['the Shortboard', shortboard],
    ['the Fish', fish],
    ['the Swallow', swallow],
  ])('adds up to the volume along %s', (_, c) => {
    // twice the half section's area, summed along the board: the volume by another road
    const n = 400;
    const long = c.length - c.start;
    let v = 0;
    for (let k = 0; k < n; k++) {
      const s = sectionClean(c, c.start + ((k + 0.5) * long) / n);
      let a = 0;
      for (let i = 0; i + 3 < s.length; i += 2) a += s[i]! * s[i + 3]! - s[i + 2]! * s[i + 1]!;
      v += (a * long) / n;
    }
    const exact = measureClean(c).volume;
    expect(Math.abs(v - exact) / exact).toBeLessThan(0.001);
  });

  it('as the editor draws it: bottom first, the widest point in the middle, heights from the rocker', () => {
    const s = probeClean(shortboard, 95, 65);
    expect(s).toHaveLength(130);
    expect(s[0]).toBeCloseTo(0, 9);
    expect(Math.abs(s[1]!)).toBeLessThan(CLEAN_BUDGET.curveFit);
    const ys = s.filter((_, i) => i % 2 === 0);
    expect(ys.indexOf(Math.max(...ys))).toBe(32);
  });
});

describe('a notched tail', () => {
  const headingAt = (c: CleanSurface, v: number, s: number): number => {
    const d = surfaceDerivatives(c.parts.ring.band, s, v, 1).Su;
    return (Math.atan2(d.y, d.x) * 180) / Math.PI;
  };

  it('has a tail edge of its own either side of the crotch, and panels that end on it untrimmed', () => {
    expect(fish.faces.map((f) => f.name)).toEqual([
      'deck',
      'bottom',
      'nose fillet',
      'rail +',
      'rail -',
      'wing-tip fillet +',
      'wing-tip fillet -',
      'notch wall +',
      'notch wall -',
      'crotch fillet',
    ]);
    const kinds = (name: string) => fish.faces.find((f) => f.name === name)!.kind;
    expect([kinds('notch wall +'), kinds('crotch fillet')]).toEqual(['tailEdge', 'corner']);
    const m = measureClean(fish);
    expect(m.open / m.surfaceArea).toBeLessThan(1e-12);
  });

  it.each([
    ['the Fish', fish],
    ['the Swallow', swallow],
    // its rail has turned past the corner's heading before the tip's fillet starts
    ['a fish whose rail flares in at the tail', built(plain(studyBoard('fish')))],
  ])('puts each panel’s corner on %s where its own foot last heads 135 degrees', (_, c) => {
    const { deck, bottom, ring } = c.parts;
    expect(deck.sT).not.toBe(bottom.sT);
    for (const F of [deck, bottom]) {
      expect(headingAt(c, F.vFoot, F.sT)).toBeCloseTo(-135, 6);
      // all of the tail edge heads to the notch's side of it: the panel cannot fold at the corner
      for (const s of new Set(ring.band.u.knots))
        if (s > F.sT) expect(headingAt(c, F.vFoot, s)).toBeGreaterThan(-135);
    }
  });

  it('meets the ring round the notch within the smoothness budget', () => {
    for (const c of [fish, swallow])
      for (const F of [c.parts.deck, c.parts.bottom])
        for (const q of seamSamples(c.parts.ring.band, F, F.sT))
          expect(q.degrees).toBeLessThan(CLEAN_BUDGET.g1Degrees);
  });

  it('keeps the shaper’s thickness out to the tips', () => {
    // at the panels' own edge, round each tip: a deck and a bottom as far apart as the authored ones
    for (const c of [fish, swallow]) {
      const { deck, bottom, section } = c.parts;
      for (const [F, which] of [
        [deck, 'deck'],
        [bottom, 'bottom'],
      ] as const)
        for (let k = 0; k <= 40; k++) {
          const s = F.sT - 0.02 + (k / 40) * 0.03;
          const q = surfacePoint(F.surface, ...footOf(F, s));
          expect(Math.abs(q.z - section.height(which, q.x, q.y))).toBeLessThan(
            CLEAN_BUDGET.endThickness,
          );
        }
    }
  });

  it('is cut as a loop round one tip behind the notch, and across the stringer in front of it', () => {
    const { sT, vFoot } = swallow.parts.deck;
    const notch = surfacePoint(swallow.parts.ring.band, 1, 2).x;
    expect(sT).toBeLessThan(1);
    expect(vFoot).toBe(1);
    const loop = sectionClean(swallow, 0.5 * notch);
    expect(loop.slice(-2)).toEqual(loop.slice(0, 2));
    expect(Math.min(...loop.filter((_, i) => i % 2 === 0))).toBeGreaterThan(1);
    const across = sectionClean(swallow, notch + 2);
    expect(across[0]).toBeCloseTo(0, 9);
    expect(across[across.length - 2]).toBeCloseTo(0, 9);
  });

  it('starts where its rounded tips do, which is short of the corner the shaper drew', () => {
    expect(swallow.start).toBeGreaterThan(0.1);
    expect(shortboard.start).toBeCloseTo(0, 5);
    expect(sectionClean(swallow, 0).length).toBeGreaterThan(8);
  });
});

describe('an edit', () => {
  it('moves the surface with the curve it changes, and nothing carries over from the last build', () => {
    const b = plain(studyBoard('shortboard'));
    const raised = {
      ...b,
      deck: {
        ...b.deck,
        knots: b.deck.knots.map((k) => ({
          ...k,
          p: [k.p[0], k.p[1] + 0.2],
          in: [k.in[0], k.in[1] + 0.2],
          out: [k.out[0], k.out[1] + 0.2],
        })),
      },
    } as RailsBoard;
    const c = built(raised);
    const top = (q: CleanSurface): number => {
      const s = sectionClean(q, 95);
      return s[s.length - 1]!;
    };
    expect(top(c) - top(shortboard)).toBeCloseTo(0.2, 2);
    expect(measureClean(c).volume).toBeGreaterThan(measureClean(shortboard).volume);
  });
});

describe('a board it cannot build', () => {
  const code = (b: RailsBoard): string => {
    const r = buildClean(b);
    return r.ok ? 'built' : r.code;
  };
  const short = plain(studyBoard('shortboard'));
  const unbuilt = (b: RailsBoard): boolean => !buildClean(b).ok;

  it('is refused by name, before the work', () => {
    expect(code(plain(studyBoard('asymmetric')))).toBe('asymmetric');
    const fish = studyBoard('fish').features;
    expect(fish.length).toBeGreaterThan(0);
    expect(code({ ...short, features: fish.map((f) => ({ ...f, enabled: true })) })).toBe(
      'bottom-features',
    );
    expect(unbuilt({ ...short, features: fish.map((f) => ({ ...f, enabled: false })) })).toBe(
      false,
    );
    expect(code({ ...short, rails: { ...short.rails, minus: short.rails.plus } })).toBe(
      'own-right-rails',
    );
  });

  it('is refused when a panel would fold, and says where', () => {
    const tight = {
      ...short,
      corners: { ...short.corners, plus: short.corners.plus.map((r) => r * 0.5) },
    };
    const r = buildClean(tight);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('folded');
    expect(r.message).toMatch(/folds over itself [\d.]+ cm from the tail/);
  });
});

it('the faces are what the mesh is drawn from: a face point is on the section through it', () => {
  const deck = shortboard.faces.find((f) => f.kind === 'deck')!.surface;
  const q = surfacePoint(deck, 0.45, 0.3);
  const s = sectionClean(shortboard, q.x);
  let near = Infinity;
  for (let i = 0; i + 3 < s.length; i += 2) {
    const [ax, ay, bx, by] = [s[i]!, s[i + 1]!, s[i + 2]!, s[i + 3]!];
    const l = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = Math.min(1, Math.max(0, ((q.y - ax) * (bx - ax) + (q.z - ay) * (by - ay)) / l));
    near = Math.min(near, Math.hypot(ax + t * (bx - ax) - q.y, ay + t * (by - ay) - q.z));
  }
  expect(near).toBeLessThan(0.002);
});

it('the integrals are exact on a body whose volume, centre and area are known', () => {
  // a slanted prism: x in [2, 6], y in [-3, 3], z from 0.5 x to 0.5 x + 4 + y / 3
  const flat = clampedBasis(1, [0, 0, 1, 1]);
  const at = (i: number, j: number, k: number): number[] => {
    const [x, y] = [2 + 4 * i, -3 + 6 * j];
    return [x, y, 0.5 * x + k * (4 + y / 3), 1];
  };
  const face = (q: readonly number[][]) => ({
    surface: surfaceFromHomogeneous({ u: flat, v: flat, cw: Float64Array.from(q.flat()) }),
    outward: true,
  });
  const m = integrateFaces([
    face([at(0, 0, 1), at(0, 1, 1), at(1, 0, 1), at(1, 1, 1)]),
    face([at(0, 0, 0), at(1, 0, 0), at(0, 1, 0), at(1, 1, 0)]),
    face([at(1, 0, 0), at(1, 0, 1), at(1, 1, 0), at(1, 1, 1)]),
    face([at(0, 0, 0), at(0, 1, 0), at(0, 0, 1), at(0, 1, 1)]),
    face([at(0, 1, 0), at(1, 1, 0), at(0, 1, 1), at(1, 1, 1)]),
    face([at(0, 0, 0), at(0, 0, 1), at(1, 0, 0), at(1, 0, 1)]),
  ]);
  expect(m.open).toBeLessThan(1e-12);
  expect(m.volume).toBeCloseTo(4 * 6 * 4, 10);
  expect(m.centreX).toBeCloseTo(4, 10);
  const slope = Math.hypot(1, 0.5);
  const top = 24 * Math.hypot(1, 0.5, 1 / 3);
  expect(m.surfaceArea).toBeCloseTo(top + 24 * slope + 2 * 6 * 4 + 4 * 3 + 4 * 5, 8);
});
