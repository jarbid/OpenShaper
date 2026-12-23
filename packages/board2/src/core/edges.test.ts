// SPDX-License-Identifier: GPL-3.0-or-later
import { createScratch, surfaceEvalGridInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CURVES_BUDGET, DISPLAY } from '../clean/budget';
import { halfNet } from '../clean/mesh';
import { buildCurves, shapeOf } from './build';
import type { CurvesSurface } from './build';
import { edgeRuns, hardAt, meets } from './edges';
import type { CurvesKnots } from './knots';
import { planOf, xAt } from './outline';
import { samplesOf } from './room';
import { plank, roundTail, shortboard, swallow, winger } from './test-support/boards';
import { edgeAngles, widestLine } from './test-support/read';
import type { CurvesBoard, HardEdge } from './types';

const L = shortboard.length;
const cm = (...x: readonly [number, number, number, number]): HardEdge['places'] =>
  x.map((v) => Math.min(1, v / L)) as unknown as HardEdge['places'];
/** The usual one: hard from the tail to the front fins, then gone. */
const USUAL: HardEdge = { seam: 'bottom', hard: 1, places: cm(0, 0, 30, 45) };
const LAYOUTS: Record<string, readonly HardEdge[]> = {
  'the usual edge': [USUAL],
  'an edge that comes in as well': [{ ...USUAL, hard: 0.7, places: cm(8, 12, 30, 45) }],
  'a sudden one, on the deck': [{ ...USUAL, seam: 'deck', places: cm(0, 0, 30, 31) }],
  'one all the way round': [{ ...USUAL, places: [0, 0, 1, 1] }],
  'three at once': [
    USUAL,
    { ...USUAL, places: cm(60, 80, 90, 120) },
    { seam: 'deck', hard: 0.6, places: cm(0, 5, 20, 40) },
  ],
};

function built(board: CurvesBoard, held?: CurvesKnots): CurvesSurface {
  const r = buildCurves(board, held);
  if (!r.ok) throw new Error(r.message);
  return r.value;
}
const BOARDS = {
  'a squash': shortboard,
  'a swallow': swallow,
  'a round tail': roundTail,
  'a winger': winger,
};
const smoothOf = Object.fromEntries(Object.entries(BOARDS).map(([k, b]) => [k, built(b)]));
const CASES = Object.entries(BOARDS).flatMap(([name, board]) =>
  Object.entries(LAYOUTS).map(([layout, edges]) => ({
    name,
    layout,
    c: built({ ...board, edges }),
  })),
);

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 0 });
const even = (from: number, to: number, n: number): Float64Array =>
  Float64Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
/** The most two surfaces are apart where they have the same parameters, cm. */
function apart(a: NurbsSurface, b: NurbsSurface, us: Float64Array, vs: Float64Array): number {
  const [p, q] = [a, b].map((s) => {
    const out = new Float64Array(3 * us.length * vs.length);
    surfaceEvalGridInto(s, us, vs, 0, out, SCRATCH);
    return out;
  }) as [Float64Array, Float64Array];
  let most = 0;
  for (let i = 0; i < p.length; i += 3)
    most = Math.max(most, Math.hypot(p[i]! - q[i]!, p[i + 1]! - q[i + 1]!, p[i + 2]! - q[i + 2]!));
  return most;
}
/** A rounding of a surface's numbers, cm. */
const ROUNDING = 1e-11;

describe('how hard an edge is along the board', () => {
  const at = (e: HardEdge, x: number): number => hardAt(edgeRuns([e], L).bottom, x);

  it('comes in, is full and fades out, with nothing before and after', () => {
    const e = { ...USUAL, hard: 0.8, places: cm(10, 20, 30, 45) };
    const want: [number, number][] = [
      [5, 0],
      [10, 0],
      [15, 0.4],
      [20, 0.8],
      [25, 0.8],
      [30, 0.8],
      [37.5, 0.4],
      [45, 0],
      [100, 0],
    ];
    for (const [x, h] of want) expect(at(e, x)).toBeCloseTo(h, 12);
  });

  it('is full right to the tail and to the nose where it is set to be, and past them', () => {
    const e = { ...USUAL, places: [0, 0, 1, 1] as const };
    for (const x of [-0.5, 0, 90, L, L + 0.5]) expect(at(e, x)).toBe(1);
  });

  it('is only on its own join', () => {
    expect(edgeRuns([USUAL], L).deck).toEqual([]);
  });
});

describe('a hard edge on the rail', () => {
  it.each(CASES)('has the angle asked for all along it: $layout, on $name', ({ c }) => {
    const { edges } = c.report.miss!;
    expect(edges.degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
    expect(edges.cm).toBeLessThanOrEqual(CURVES_BUDGET.ring);
    const shape = shapeOf(c.board);
    for (const seam of ['deck', 'bottom'] as const) {
      const { sharpest, off } = edgeAngles(c, shape, seam);
      // against the section itself, so what the smooth rail is off it beside a tight corner comes on top
      expect(off).toBeLessThan(0.2);
      if (c.board.edges.some((e) => e.seam === seam)) expect(sharpest).toBeGreaterThan(10);
      else expect(sharpest).toBeLessThan(1e-9);
    }
  });

  it.each(CASES)('leaves everything else where it was: $layout, on $name', ({ name, c }) => {
    const was = smoothOf[name]!;
    // the deck, the bottom and what they are smooth to, bit for bit
    for (const which of ['deck', 'bottom'] as const)
      expect(c.parts[which].surface.cw).toEqual(was.parts[which].surface.cw);
    expect(c.parts.ring.smooth!.cw).toEqual(was.parts.ring.band.cw);
    expect(c.report.seam).toEqual(was.report.seam);
    // on the ring its two edges and the widest line, and the half of it that has no edge
    const s = even(0, 1, 1500);
    const [now, then] = [c.parts.ring.band, was.parts.ring.band];
    expect(apart(now, then, s, Float64Array.of(1, 2, 3))).toBeLessThan(ROUNDING);
    for (const [seam, from] of [
      ['deck', 1],
      ['bottom', 2],
    ] as const)
      if (c.board.edges.every((e) => e.seam !== seam))
        expect(apart(now, then, s, even(from, from + 1, 12))).toBeLessThan(ROUNDING);
    // and past the edges the rail is the smooth rail
    const shape = shapeOf(c.board);
    const free = s.filter((q) => {
      const x = shape.section(q).x / L;
      return c.board.edges.every(({ places: [start, full, fade, end] }) => {
        const [before, after] = [full > 0 && x < start, fade < 1 && x > end];
        return before || after;
      });
    });
    if (free.length > 0) expect(apart(now, then, free, even(1, 3, 24))).toBeLessThan(ROUNDING);
  });

  it.each(CASES)('is as smooth as the rail along it: $layout, on $name', ({ c }) => {
    // a cubic whose knots are all single has continuous curvature
    const { knots } = c.parts.ring.band.u;
    const inside = Array.from(knots).slice(4, -4);
    expect(new Set(inside).size).toBe(inside.length);
    const { lean, jump } = widestLine(c.parts.ring.band, 1201);
    expect(lean).toBeLessThan(1e-9);
    expect(jump).toBeLessThan(1e-2);
  });

  it('that is not hard at all is no edge: the smooth board to the last bit', () => {
    const none = built({ ...shortboard, edges: [{ ...USUAL, hard: 0 }] });
    const was = smoothOf['a squash']!;
    expect(none.parts.ring.smooth).toBeUndefined();
    expect(none.parts.ring.band.cw).toEqual(was.parts.ring.band.cw);
    expect(none.knots).toEqual(was.knots);
  });

  it.each([0.25, 0.5, 1])('on a flat plank is the angle of the closed form: %d hard', (hard) => {
    const board = plank({ edges: [{ seam: 'bottom', hard, places: [0, 0, 1, 1] }] });
    const c = built(board);
    // halfway along, 24 cm of room on a straight side: the tuck is 2.5 cm wide but for what the room takes of it,
    // and the edge leaves a level bottom for two thirds of the way up to a widest line 0.4 of 6 cm up
    const width = (2.5 ** -5 + (0.72 * 24) ** -5) ** (-1 / 5);
    const full = (Math.atan(((2 / 3) * 0.4 * 6) / width) * 180) / Math.PI;
    const { angles } = edgeAngles(c, shapeOf(board), 'bottom');
    const side = angles.filter(({ x }) => x > 60 && x < 120);
    expect(side.length).toBeGreaterThan(100);
    for (const { angle } of side) expect(angle).toBeCloseTo(hard * full, 6);
  });
});

describe('a hard edge as it is drawn', () => {
  it('has a step wherever the rail turns 4 degrees, though it fades within a cm', () => {
    const c = built({ ...shortboard, edges: [{ ...USUAL, places: cm(0, 0, 30, 31) }] });
    const { nrm, us, vs } = halfNet(c).ring;
    const normal = (i: number): Float64Array => {
      const k = 3 * (i * vs.length + vs.length - 1);
      return nrm.subarray(k, k + 3);
    };
    for (let i = 1; i < us.length; i++) {
      const [a, b] = [normal(i - 1), normal(i)];
      const apart = Math.hypot(...a.map((d, k) => d - b[k]!));
      expect(apart).toBeLessThan(1.05 * DISPLAY.turn);
    }
  });
});

describe('where the outline goes past a place', () => {
  const past = (x: number, { outline }: CurvesBoard): number[] => {
    const plan = planOf(outline, L);
    const at = meets(x, plan, samplesOf(plan));
    for (const s of at) expect(xAt(plan, s)).toBeCloseTo(x, 8);
    return at;
  };

  it('is once on a rail, and never at the tail edge it ends in', () => {
    expect(past(30, shortboard)).toHaveLength(1);
    expect(past(0, shortboard)).toEqual([]);
  });

  it('is twice near a swallow’s tips: down the rail, and up into the notch', () => {
    expect(past(3, swallow)).toHaveLength(2);
    expect(past(5, swallow)).toHaveLength(1);
  });

  it('is once at a wing’s step that runs along the very place', () => {
    const points = winger.outline.points.map((p, i) =>
      i === 3 || i === 4 ? { ...p, at: 0.16, corner: 0.5 } : p,
    );
    expect(past(0.16 * L, { ...winger, outline: { ...winger.outline, points } })).toHaveLength(1);
  });
});

describe('an edge dragged with the knots held', () => {
  const at = (x: number, hard = 1): readonly HardEdge[] => [
    { ...USUAL, hard, places: cm(0, 0, x, x + 15) },
  ];
  const s = even(0, 1, 800);
  const v = even(1, 3, 16);

  it('is the same to the last bit where it was', () => {
    for (const { c } of CASES) {
      const again = built(c.board, c.knots);
      expect(again.report.miss).toBeNull();
      expect(again.knots).toEqual(c.knots);
      expect(again.parts.ring.band.cw).toEqual(c.parts.ring.band.cw);
    }
  });

  it('is the edge built afresh to a fifth of a millimetre, all the way along 30 cm', () => {
    for (const board of [shortboard, swallow]) {
      let c = built({ ...board, edges: at(30) });
      for (let x = 31; x <= 60; x += 1) {
        c = built({ ...board, edges: at(x) }, c.knots);
        if (x % 3 !== 0) continue;
        const fresh = built({ ...board, edges: at(x) });
        expect(apart(c.parts.ring.band, fresh.parts.ring.band, s, v)).toBeLessThan(0.02);
      }
    }
  });

  it('moves a little when it is moved a little', () => {
    const c = built({ ...shortboard, edges: at(30) });
    const by = 1e-3;
    const [one, two] = [by, 2 * by].map((d) =>
      apart(
        built({ ...shortboard, edges: at(30 + d) }, c.knots).parts.ring.band,
        c.parts.ring.band,
        s,
        v,
      ),
    );
    expect(one!).toBeLessThan(by);
    expect(Math.abs(two! / one! - 2)).toBeLessThan(0.02);
  });

  // a drag takes an edge's places past every knot of the ring
  it.each([
    ['a squash', shortboard],
    ['a swallow', swallow],
  ] as const)('takes a place right beside a knot of the ring: %s', (_, board) => {
    const { plan } = shapeOf(board);
    const smooth = built(board);
    const near = [...new Set(smooth.parts.ring.band.u.knots)]
      .map((k) => xAt(plan, k))
      .filter((x) => x > 25 && x < 60);
    // nose to tail
    const [end, fade] = [near[0]!, near[near.length - 1]!];
    expect(end - fade).toBeGreaterThan(20);
    const edgesAt = (off: number): CurvesBoard => ({
      ...board,
      edges: [{ ...USUAL, places: cm(0, 0, fade + off, end + off) }],
    });
    const there = built(edgesAt(0));
    for (const off of [4e-8, 1e-6, 1e-4, 1e-3].flatMap((d) => [d, -d])) {
      const moved = edgesAt(off);
      for (const c of [built(moved), built(moved, there.knots)]) {
        // two knots a hair apart, or one fewer: each is still the exact edge to its limit
        const by = apart(c.parts.ring.band, there.parts.ring.band, s, v);
        expect(by).toBeLessThan(2 * CURVES_BUDGET.ring + Math.abs(off));
        expect(edgeAngles(c, shapeOf(moved), 'bottom').off).toBeLessThan(0.2);
        expect(widestLine(c.parts.ring.band).jump).toBeLessThan(1e-2);
      }
    }
  });

  it('gets its knots afresh when it meets the outline more or fewer times', () => {
    // its end goes from the rail into the notch
    const [out, into] = [6, 3].map((end) => [{ ...USUAL, places: cm(0, 0, 1.5, end) }]);
    const c = built({ ...swallow, edges: out! });
    const moved = built({ ...swallow, edges: into! }, c.knots);
    expect(c.knots.edges.bottom.posts).not.toBe(moved.knots.edges.bottom.posts);
    const fresh = built({ ...swallow, edges: into! });
    expect(moved.knots.edges).toEqual(fresh.knots.edges);
    expect(moved.parts.ring.band.cw).toEqual(fresh.parts.ring.band.cw);
  });
});
