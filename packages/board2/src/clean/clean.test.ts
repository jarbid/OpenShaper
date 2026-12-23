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
import type { NurbsSurface } from '@openshaper/geom';
import type { RailsBoard } from '../trim/board';
import { CLEAN_BUDGET, PANELS } from './budget';
import { buildClean, CLEAN_FACE, measureClean, meshClean, probeClean, sectionClean } from './index';
import type { CleanSurface } from './index';
import { integrateFaces } from './measure';
import { denseOf, outlineLoop } from './curves';
import { gradedKnots } from './panels';
import { halfLoopOf } from './ring';
import { footOf, seamSamples } from './seam';
import { RING_RAIL } from './source';

const plain = (b: RailsBoard): RailsBoard => ({ ...b, features: [] });
const built = (b: RailsBoard): CleanSurface => {
  const r = buildClean(b);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

const shortboard = built(plain(studyBoard('shortboard')));
const fish = built(plain(studyBoard('fish-shortboard')));
const swallow = built(plain(studyBoard('swallow-shortboard')));
const funboard = built(plain(studyBoard('funboard')));
const longboard = built(plain(studyBoard('longboard')));
/** Its rail has turned past the tail corner's heading before the tip's fillet starts. */
const flared = built(plain(studyBoard('fish')));
const EVERY: readonly (readonly [string, CleanSurface])[] = [
  ['the Shortboard', shortboard],
  ['the Funboard', funboard],
  ['the Longboard', longboard],
  ['the Fish', fish],
  ['the Swallow', swallow],
  ['a fish whose rail flares in at the tail', flared],
];

const headingAt = (c: CleanSurface, v: number, s: number): number => {
  const d = surfaceDerivatives(c.parts.ring.band, s, v, 1).Su;
  return (Math.atan2(d.y, d.x) * 180) / Math.PI;
};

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

  it.each(EVERY)('meet the rail within the smoothness budget all round %s', (_, c) => {
    for (const F of [c.parts.deck, c.parts.bottom])
      for (const q of seamSamples(c.parts.ring.band, F))
        expect(q.degrees).toBeLessThan(CLEAN_BUDGET.g1Degrees);
  });

  it.each(EVERY)('have no crease hidden beside the seam at the nose and tail of %s', (_, c) => {
    // the angle at the seam alone cannot see a panel that turns sharply just inside it
    const unit = (S: NurbsSurface, u: number, v: number): number[] => {
      const { Su: a, Sv: b } = surfaceDerivatives(S, u, v, 1);
      const n = [a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x];
      const l = Math.hypot(...n);
      return n.map((q) => q / l);
    };
    const between = (a: readonly number[], b: readonly number[]): number =>
      (Math.acos(Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!)) * 180) / Math.PI;
    let judged = 0;
    for (const F of [c.parts.deck, c.parts.bottom])
      for (const [u, inward] of [
        [F.sN, 1],
        [F.sT, -1],
      ] as const)
        for (let k = 0; k <= 40; k++) {
          const w = 0.5 - 0.5 * (k / 40);
          // the seam's own exception: round a corner the panel's sides make a straight angle
          const [q, corner] = [surfacePoint(F.surface, u, w), surfacePoint(F.surface, u, 0)];
          if (Math.hypot(q.x - corner.x, q.y - corner.y) < CLEAN_BUDGET.cornerZone) continue;
          judged++;
          const d = surfaceDerivatives(F.surface, u, w, 1).Su;
          // the turn over the first tenth of a millimetre, and over the next one
          const step = (inward * 0.01) / Math.hypot(d.x, d.y, d.z);
          const [n0, n1, n2] = [0, 1, 2].map((i) => unit(F.surface, u + i * step, w));
          // a panel that curves turns as much in both; a kink in the first knot span was 24 to 34 degrees in the first alone
          expect(between(n0!, n1!)).toBeLessThan(2 * between(n1!, n2!) + 1);
        }
    expect(judged).toBeGreaterThan(40);
  });

  it.each(EVERY)('stay on the shaper’s own deck and bottom all over %s', (_, c) => {
    // closer together at the ends, where a deck turns fast in its last half centimetre
    const { deck, bottom, section } = c.parts;
    let worst = 0;
    for (const F of [deck, bottom])
      for (let i = 0; i <= 240; i++)
        for (let j = 0; j <= 12; j++) {
          const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / 240);
          const q = surfacePoint(F.surface, F.sN + (F.sT - F.sN) * t * t * (3 - 2 * t), j / 24);
          // round-off may leave a point of the stringer across it
          const y = Math.max(0, q.y);
          worst = Math.max(worst, Math.abs(q.z - section.height(F.which, q.x, y)));
        }
    // the most a converted board may typically be off (CONVERSION_BUDGET); the preview's boards are all inside it
    expect(worst).toBeLessThan(0.1);
  });

  it.each(EVERY)('have their corners where their own edge heads half way on %s', (_, c) => {
    for (const F of [c.parts.deck, c.parts.bottom]) {
      expect(headingAt(c, F.vFoot, F.sN)).toBeCloseTo(135, 6);
      expect(headingAt(c, F.vFoot, F.sT)).toBeCloseTo(-135, 6);
    }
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
    ['a fish whose rail flares in at the tail', flared],
  ])('puts each panel’s corner on %s where its own foot last heads that way', (_, c) => {
    const { deck, bottom, ring } = c.parts;
    expect(deck.sT).not.toBe(bottom.sT);
    for (const F of [deck, bottom]) {
      // all of the tail edge heads to the notch's side of it: the panel cannot fold at the corner
      for (const s of new Set(ring.band.u.knots))
        if (s > F.sT) expect(headingAt(c, F.vFoot, s)).toBeGreaterThan(-135);
    }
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

describe('a rail', () => {
  it('can be the same all along the board', () => {
    // A number that never changes has only rounding for an extent (0.45 is not a double; 0.5 is).
    const b = plain(studyBoard('shortboard'));
    const rail = {
      band: 2,
      hardness: 0.5,
      tuck: 1.4,
      tuckShape: 0.45,
      bottomEdge: 0,
      deckEdge: 0,
      apex: 0.5,
    };
    const c = built({ ...b, rails: { plus: b.rails.plus.map((k) => ({ ...k, rail })) } });
    expect(c.report.seam.degrees).toBeLessThan(CLEAN_BUDGET.g1Degrees);
  });
  it('is built at the end of its range where a number is outside it, as an import can leave it', () => {
    const b = plain(studyBoard('shortboard'));
    const mid = (rail: object): RailsBoard => ({
      ...b,
      rails: {
        plus: b.rails.plus.map((k, i) => (i === 1 ? { ...k, rail: { ...k.rail, ...rail } } : k)),
      },
    });
    const outside = built(mid({ tuck: 0, apex: 0, hardness: 1 }));
    const end = built(mid({ tuck: 0.05, apex: 0.02, hardness: 0.95 }));
    expect(measureClean(outside)).toEqual(measureClean(end));
  });
});

describe('a rail wider than the corner it goes round', () => {
  // a pin's two sides meet at the tail at `half` to the stringer, rounded by an arc of `r`
  const pin = (half: number, r: number, band: number): RailsBoard => {
    const b = plain(studyBoard('shortboard'));
    const end = [30 * Math.cos(half), 30 * Math.sin(half)] as const;
    return {
      ...b,
      corners: { ...b.corners, tail: r, plus: [] },
      outline: {
        plus: {
          knots: [
            { p: [0, 0], in: [0, 0], out: end, smooth: false },
            { p: [90, 24], in: [40, 24], out: [125, 24], smooth: true },
            { p: [188, 0], in: [160, 14], out: [188, 0], smooth: false },
          ],
        },
      },
      rails: {
        plus: b.rails.plus.map((k) => ({ ...k, rail: { ...k.rail, band, tuck: band / 2 } })),
      },
    };
  };
  it.each([0.3, 0.6, 1.2])(
    'narrows to clear a corner of %s cm, and no faster than its grade',
    (r) => {
      const half = halfLoopOf(pin(1.1, r, 1), 0.05);
      const { share, smooth, grade } = RING_RAIL;
      const s = half.dense.s;
      let L = 0;
      for (let j = 1; j < s.length; j++)
        L += Math.hypot(
          half.dense.x[j]! - half.dense.x[j - 1]!,
          half.dense.y[j]! - half.dense.y[j - 1]!,
        );
      // At the arc the feature size is r, so the limit is at most r and what smoothing a cone adds: grade
      // times the mean distance of a Gaussian, sqrt(2 / pi) of its width.
      const limit = half.limit[s.length - 1]!;
      expect(limit).toBeLessThan(r + grade * smooth * Math.sqrt(2 / Math.PI) + 1e-3);
      expect(share * limit).toBeLessThan(r);
      for (let j = 1; j < s.length; j++)
        expect(Math.abs(half.limit[j]! - half.limit[j - 1]!)).toBeLessThan(
          (grade + 0.01) * Math.max(L * (s[j]! - s[j - 1]!), 1e-6),
        );
    },
  );
  it('builds', () => {
    const c = built(pin(1.17, 0.6, 1.04));
    expect(c.report.seam.degrees).toBeLessThan(CLEAN_BUDGET.g1Degrees);
  });
});

describe('a nose whose sides come to a point', () => {
  // two straight sides at `half` to the stringer, so the nose is an arc of the corner's radius between them
  const board = plain(studyBoard('shortboard'));
  const L = 188;
  const W = 24;
  const kite: RailsBoard['outline'] = {
    plus: {
      knots: [
        { p: [0, 0], in: [0, 0], out: [0, 14], smooth: false },
        { p: [90, W], in: [40, W], out: [120, W], smooth: true },
        { p: [L, 0], in: [160, 14], out: [L, 0], smooth: false },
      ],
    },
  };
  it('begins its loop at the crossing, with the whole of the rounding on it', () => {
    const loop = outlineLoop({ ...board, outline: kite }, 0.05);
    const dense = denseOf(loop);
    expect(loop.y[0]).toBe(0);
    expect(loop.x[0]).toBeGreaterThan(Math.max(...Array.from(loop.x).slice(1)) - 1e-3);
    // the kernel's normals are chords' over unequal steps: off by about (step / radius)^2
    expect(loop.nx[0]).toBeCloseTo(-1, 4);
    // the arc of radius r between two sides at angle a to the stringer: its tip stands r (1 / sin a - 1)
    // short of the point where the sides would meet (to the arc's chords and the sides' own curve)
    const a = Math.atan2(14, L - 160);
    const r = board.corners.nose;
    expect(L - dense.x[0]!).toBeCloseTo(r * (1 / Math.sin(a) - 1), 1);
    // distances run on round the loop, none skipped or run twice
    let sum = 0;
    for (let i = 0; i < loop.n; i++) {
      const j = (i + 1) % loop.n;
      expect(loop.s[i + 1]! - loop.s[i]!).toBeGreaterThan(0);
      sum += Math.hypot(loop.x[j]! - loop.x[i]!, loop.y[j]! - loop.y[i]!);
    }
    expect(loop.s[loop.n]).toBeGreaterThanOrEqual(sum - 1e-9);
    expect(loop.s[loop.n]! - sum).toBeLessThan(1e-2);
  });
  it('builds', () => {
    const c = built({ ...board, outline: kite });
    expect(c.report.seam.degrees).toBeLessThan(CLEAN_BUDGET.g1Degrees);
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

  it('is not refused for a corner far tighter than its rail', () => {
    const r = buildClean({ ...short, corners: { ...short.corners, plus: [0.1] } });
    expect(r.ok && r.value.report.seam.degrees).toBeLessThan(CLEAN_BUDGET.g1Degrees);
  });

  it('is refused when a panel would fold, and says where', () => {
    // the tail's first stretch runs out past the next knot, so the outline doubles back on itself
    const [, next, ...rest] = short.outline.plus.knots;
    const end = [12 * Math.cos(1.17), 12 * Math.sin(1.17)] as const;
    const crossed: RailsBoard = {
      ...short,
      outline: {
        plus: { knots: [{ p: [0, 0], in: [0, 0], out: end, smooth: false }, next!, ...rest] },
      },
    };
    const r = buildClean(crossed);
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

describe('the knots beside a corner', () => {
  // a 200 cm board: s in cm / 200
  const at = (cm: readonly number[]): number[] => cm.map((x) => x / 200);
  const spansFrom = (ks: readonly number[], s: number, inward: 1 | -1): [number, number][] => {
    const d = [0, ...ks.map((k) => 200 * inward * (k - s)).filter((x) => x > 1e-9)].sort(
      (a, b) => a - b,
    );
    return d.slice(1).map((x, i) => [d[i]!, x - d[i]!]);
  };

  it('start short and widen, from every corner, wherever the ring’s own knots fall', () => {
    const knots = at([0, 1, 1.05, 40, 80, 120, 199.9, 200]);
    const corners = [
      { s: 1 / 200, inward: 1 as const },
      { s: 1.4 / 200, inward: 1 as const },
      { s: 198 / 200, inward: -1 as const },
    ];
    const all = [...knots, ...gradedKnots(knots, corners, 200)];
    for (const { s, inward } of corners)
      for (const [from, span] of spansFrom(all, s, inward))
        expect(span).toBeLessThanOrEqual(Math.max(PANELS.endSpan, from) * (1 + 1e-9));
  });

  it('are left alone where they already are', () => {
    const knots = at([0, 0.2, 0.4, 0.7, 1.3, 2.5, 5, 10, 20, 40, 80, 120, 200]);
    expect(gradedKnots(knots, [{ s: 0, inward: 1 }], 200)).toEqual([]);
  });
});
