// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { planOf, planPoint, plansOf, stretchesOf } from './outline';
import type { Plan, PlanPoint } from './outline';
import { Refused } from './refuse';
import type { OutlineCurve } from './types';

const ROUND = 1e-9;
const L = 100;
const at = (plan: Plan, l: number): PlanPoint => {
  const p = planPoint();
  plan.at(l, p);
  return p;
};
const refusal = (f: () => unknown): Refused => {
  try {
    f();
  } catch (err) {
    if (err instanceof Refused) return err;
    throw err;
  }
  throw new Error('nothing was refused');
};

/** A plank 100 by 40 with its corners rounded to 6. */
const PLANK: OutlineCurve = {
  points: [
    { at: 0, out: 0 },
    { at: 0, out: 20, corner: 6 },
    { at: 1, out: 20, corner: 6 },
    { at: 1, out: 0 },
  ],
  parts: ['tail', 'rail', 'nose'],
};

/** A swallow tail with a curved rail: its crotch at 9, its tips at 0, all corners rounded. */
const SWALLOW: OutlineCurve = {
  points: [
    { at: 0.09, out: 0, corner: 1.2 },
    { at: 0, out: 9, corner: 0.9 },
    { at: 0.3, out: 21 },
    { at: 0.6, out: 23 },
    { at: 0.85, out: 14 },
    { at: 1, out: 0, corner: 2.5 },
  ],
  parts: ['tail', 'rail'],
};

/** A smooth outline that crosses the stringer squarely at both ends. */
const ROUND_BOARD: OutlineCurve = {
  points: [
    { at: 0, out: 0 },
    { at: 0.02, out: 7 },
    { at: 0.2, out: 19 },
    { at: 0.55, out: 24 },
    { at: 0.9, out: 13 },
    { at: 1, out: 0 },
  ],
  parts: ['rail'],
};

describe('an outline read by its length', () => {
  it('is a plank of straight sides and quarter circles where that is what it says', () => {
    const plan = planOf(PLANK, L);
    const arc = 3 * Math.PI;
    expect(plan.segments.map((q) => q.kind)).toEqual(['nose', 'corner', 'rail', 'corner', 'wall']);
    expect(plan.segments.map((q) => q.l1 - q.l0)).toEqual(
      [14, arc, 88, arc, 14].map((v) => expect.closeTo(v, 10)),
    );
    expect(plan.length).toBeCloseTo(116 + 2 * arc, 10);
    // the nose edge, the rail, and half way round the tail's corner
    for (const [l, x, y, tx, ty, k] of [
      [0, 100, 0, 0, 1, 0],
      [10, 100, 10, 0, 1, 0],
      [14 + arc + 30, 64, 20, -1, 0, 0],
      [
        102 + 1.5 * arc,
        6 - 6 * Math.SQRT1_2,
        14 + 6 * Math.SQRT1_2,
        -Math.SQRT1_2,
        -Math.SQRT1_2,
        1 / 6,
      ],
      [plan.length, 0, 0, 0, -1, 0],
    ] as const) {
      const p = at(plan, l);
      [x, y, tx, ty, k].forEach((v, i) =>
        expect(Math.abs([p.x, p.y, p.tx, p.ty, p.k][i]! - v)).toBeLessThanOrEqual(ROUND),
      );
    }
  });

  it('rounds a corner on the stringer by a circle centred there', () => {
    // a kite: a corner at each end, straight from both to the widest point
    const plan = planOf(
      {
        points: [
          { at: 0, out: 0, corner: 3 },
          { at: 0.5, out: 25, corner: 8 },
          { at: 1, out: 0, corner: 2 },
        ],
        parts: ['rail', 'rail'],
      },
      L,
    );
    const half = Math.atan2(25, 50);
    const [nose, , middle, , tail] = plan.segments;
    expect(nose!.l1).toBeCloseTo(2 * (Math.PI / 2 - half), 10);
    expect(middle!.l1 - middle!.l0).toBeCloseTo(8 * 2 * half, 10);
    expect(tail!.l1 - tail!.l0).toBeCloseTo(3 * (Math.PI / 2 - half), 10);
    // the circle's centre lies where the edge is one radius away
    expect(at(plan, 0).x).toBeCloseTo(100 - 2 / Math.sin(half) + 2, 10);
    expect(at(plan, plan.length).x).toBeCloseTo(3 / Math.sin(half) - 3, 10);
    expect(at(plan, 0).y).toBe(0);
    expect(at(plan, plan.length).ty).toBe(-1);
  });

  it('runs at one cm per cm, its heading and its curvature those of the curve', () => {
    for (const o of [SWALLOW, ROUND_BOARD]) {
      const plan = planOf(o, L);
      const h = 1e-3;
      for (const q of plan.segments)
        for (let i = 1; i < 40; i++) {
          const l = q.l0 + ((q.l1 - q.l0) * i) / 40;
          if (l - h < q.l0 || l + h > q.l1) continue;
          const [a, p, b] = [at(plan, l - h), at(plan, l), at(plan, l + h)];
          expect(Math.abs((b.x - a.x) / (2 * h) - p.tx)).toBeLessThan(2e-6);
          expect(Math.abs((b.y - a.y) / (2 * h) - p.ty)).toBeLessThan(2e-6);
          const turn = a.tx * b.ty - a.ty * b.tx;
          expect(Math.abs(turn / (2 * h) - p.k)).toBeLessThan(2e-5);
        }
    }
  });

  it('joins its pieces and its arcs in place and in heading', () => {
    for (const o of [PLANK, SWALLOW]) {
      const { segments } = planOf(o, L);
      segments.slice(1).forEach((q, i) => {
        const [a, b] = [planPoint(), planPoint()];
        segments[i]!.at(q.l0, a);
        q.at(q.l0, b);
        for (const k of ['x', 'y', 'tx', 'ty'] as const)
          expect(Math.abs(a[k] - b[k])).toBeLessThanOrEqual(ROUND);
      });
    }
  });

  it('knows a round corner from a crotch, and names its stretches', () => {
    const plan = planOf(SWALLOW, L);
    expect(plan.segments.map((q) => q.kind)).toEqual(['nose', 'rail', 'corner', 'wall', 'crotch']);
    expect(
      plan.segments.filter((_, i) => i % 2 === 0).map((q) => at(plan, 0.5 * (q.l0 + q.l1)).k),
    ).toEqual([1 / 2.5, 1 / 0.9, -1 / 1.2].map((v) => expect.closeTo(v, 12)));
    const s = stretchesOf(plan);
    expect([s[0]!.s0, s.at(-1)!.s1]).toEqual([0, 1]);
    s.slice(1).forEach((q, i) => expect(q.s0).toBe(s[i]!.s1));
    // the rail is kept whole, its corners not yet rounded
    expect(plan.rails).toHaveLength(1);
    expect(plan.rails[0]!.basis.domain[1]).toBeGreaterThan(
      plan.segments[1]!.l1 - plan.segments[1]!.l0,
    );
  });

  it.each([
    ['a swallow', SWALLOW],
    ['a round board', ROUND_BOARD],
  ])('is walked in steps of the size asked for, with the lengths its places are at: %s', (_, o) => {
    const plan = planOf(o, L);
    for (const q of plan.segments) {
      let before: number | null = null;
      q.walk(0.7, (l, p) => {
        const e = at(plan, Math.min(l, q.l1));
        expect(Math.hypot(p.x - e.x, p.y - e.y)).toBeLessThanOrEqual(1e-8);
        if (before === null) expect(l).toBe(q.l0);
        else {
          expect(l).toBeGreaterThan(before);
          expect(l - before).toBeLessThan(0.9);
        }
        before = l;
      });
      expect(before).toBe(q.l1);
    }
  });

  it('is walked over its knots: every stored point of a round board', () => {
    const [q] = planOf(ROUND_BOARD, L).segments;
    const places: PlanPoint[] = [];
    q!.walk(0.7, (_, p) => places.push({ ...p }));
    for (const p of ROUND_BOARD.points)
      expect(Math.min(...places.map((e) => Math.hypot(e.x - p.at * L, e.y - p.out)))).toBeLessThan(
        1e-9,
      );
  });
});

describe('the outlines of two different sides', () => {
  it('are the one outline on both sides where the two are equal', () => {
    for (const o of [PLANK, SWALLOW, ROUND_BOARD]) {
      const one = planOf(o, L);
      for (const plan of plansOf([o, o], L)) {
        expect(stretchesOf(plan).map((q) => q.kind)).toEqual(stretchesOf(one).map((q) => q.kind));
        for (let i = 0; i <= 300; i++) {
          const [p, q] = [at(one, (i * one.length) / 300), at(plan, (i * plan.length) / 300)];
          for (const c of ['x', 'y', 'tx', 'ty', 'k'] as const)
            expect(Math.abs(p[c] - q[c])).toBeLessThan(ROUND);
        }
      }
    }
  });

  it('run over the stringer as one smooth line, and close in on a slanted ellipse sixteen times faster', () => {
    const [a, b, turn, middle, length] = [90, 24, 0.05, 95, 200];
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const spot = (t: number): [x: number, y: number] => [
      middle + a * Math.cos(t) * cos - b * Math.sin(t) * sin,
      a * Math.cos(t) * sin + b * Math.sin(t) * cos,
    ];
    /** Where it goes over the stringer at the nose, and how far off square. */
    const nose = Math.atan2(-a * sin, b * cos);
    const slant = Math.atan2(
      -a * Math.sin(nose) * cos - b * Math.cos(nose) * sin,
      -a * Math.sin(nose) * sin + b * Math.cos(nose) * cos,
    );
    const half = (side: 1 | -1, n: number): OutlineCurve => ({
      points: Array.from({ length: n + 1 }, (_, i) => {
        const [x, y] = spot(nose + side * Math.PI * (1 - i / n));
        return { at: x / length, out: i % n === 0 ? 0 : side * y };
      }),
      parts: ['rail'],
    });
    const off = [16, 32, 64].map((n) => {
      const plans = plansOf([half(1, n), half(-1, n)], length);
      for (const end of [0, 1]) {
        const [p, q] = plans.map((plan) => at(plan, end * plan.length)) as [PlanPoint, PlanPoint];
        expect([q.x, q.tx, q.ty, q.k]).toEqual(
          [p.x, -p.tx, p.ty, p.k].map((v) => expect.closeTo(v, 10)),
        );
        // here the two halves of one ellipse are each other's, turned half round
        if (n === 64) expect(Math.abs(p.tx) - Math.sin(slant)).toBeLessThan(1e-4);
      }
      return Math.max(
        ...plans.flatMap((plan, side) =>
          Array.from({ length: 500 }, (_, i) => {
            const p = at(plan, (i * plan.length) / 499);
            const [x, y] = [p.x - middle, side === 0 ? p.y : -p.y];
            const [u, v] = [(x * cos + y * sin) / a, (y * cos - x * sin) / b];
            return Math.abs(u * u + v * v - 1) / (2 * Math.hypot(u / a, v / b));
          }),
        ),
      );
    });
    expect(off[0]! / off[1]!).toBeGreaterThan(16);
    expect(off[1]! / off[2]!).toBeGreaterThan(16);
    expect(off[2]!).toBeLessThan(1e-4);
  });

  it('share the arc of a corner on the stringer, which touches both lines and is centred beside it', () => {
    // two straight tail edges that meet 9 in front of the tail, at 60 and at 80 degrees to the stringer
    const [r, corner] = [2, 9];
    const side = (degrees: number): OutlineCurve => ({
      points: [
        { at: corner / L, out: 0, corner: r },
        { at: (corner + 10 / Math.tan((degrees * Math.PI) / 180)) / L, out: 10, corner: 1 },
        { at: 0.35, out: 21 },
        { at: 0.6, out: 24 },
        { at: 1, out: 0 },
      ],
      parts: ['tail', 'rail'],
    });
    const [left, right] = plansOf([side(60), side(80)], L);
    const [half, lean] = [(70 * Math.PI) / 180, (-10 * Math.PI) / 180];
    const [cx, cy] = [Math.cos(lean), Math.sin(lean)].map((v) => (v * r) / Math.sin(half));
    const [p, q] = [at(left, left.length), at(right, right.length)];
    expect([p.x, p.y, p.tx]).toEqual([
      expect.closeTo(corner + cx! - Math.sqrt(r * r - cy! * cy!), 10),
      0,
      expect.closeTo(cy! / r, 10),
    ]);
    expect([q.x, q.y, q.tx, q.ty]).toEqual([expect.closeTo(p.x, 10), 0, -p.tx, p.ty]);
    // the arc turns through what is left of half a turn: 40 degrees, of which the slant gives the left the smaller part
    const arcs = [left, right].map(({ segments }) => segments[segments.length - 1]!);
    expect(arcs.map((s) => s.kind)).toEqual(['corner', 'corner']);
    expect(arcs[0]!.l1 - arcs[0]!.l0 + arcs[1]!.l1 - arcs[1]!.l0).toBeCloseTo(
      r * ((40 * Math.PI) / 180),
      10,
    );
  });

  it('are refused by the side, and where they go over the stringer too flat', () => {
    const wrong: OutlineCurve = {
      ...SWALLOW,
      points: SWALLOW.points.map((p, i) => (i === 1 ? { ...p, corner: 9 } : p)),
    };
    expect(refusal(() => plansOf([wrong, SWALLOW], L)).message).toMatch(
      /^On the left side, the corner/,
    );
    expect(refusal(() => plansOf([SWALLOW, wrong], L)).message).toMatch(
      /^On the right side, the corner/,
    );
    const slanted = (out: number): OutlineCurve => ({
      points: [
        { at: 0, out: 0, corner: 1 },
        { at: 0.2, out },
        { at: 1, out: 0 },
      ],
      parts: ['rail'],
    });
    const flat = refusal(() => plansOf([slanted(24), slanted(2)], L));
    expect(flat.message).toBe(
      'The outline crosses the stringer too flat at the tail. Turn its end more square to the stringer.',
    );
  });
});

describe('an outline that cannot be', () => {
  const swap = (
    i: number,
    p: Partial<OutlineCurve['points'][number]>,
    o = SWALLOW,
  ): OutlineCurve => ({
    ...o,
    points: o.points.map((q, k) => (k === i ? { ...q, ...p } : q)),
  });

  it('refuses a radius that does not fit, with the corner it is at', () => {
    const wide = refusal(() => planOf(swap(1, { corner: 10 }), L));
    expect(wide.code).toBe('outline');
    expect(wide.at).toBeCloseTo(0, 6);
    expect(refusal(() => planOf(swap(0, { corner: 30 }), L)).at).toBeCloseTo(9, 6);
    expect(refusal(() => planOf(swap(1, { corner: 90 }, PLANK), L)).message).toContain('radius');
  });

  it('says how large the smallest radius is that a corner can have', () => {
    // the notch turns through about 90 degrees and the tip through more: an arc of half a millimetre at least
    for (const [i, x] of [
      [0, 9],
      [1, 0],
    ] as const) {
      const r = refusal(() => planOf(swap(i, { corner: 0.01 }), L));
      expect(r.message).toMatch(/radius of the corner .* too small\. Make it at least 0\.\d mm\./);
      expect(r.at).toBeCloseTo(x, 6);
      const least = Number(/at least (\d\.\d) mm/.exec(r.message)![1]) / 10;
      expect(() => planOf(swap(i, { corner: least + 0.01 }), L)).not.toThrow();
    }
  });

  it('refuses two corners that leave nothing between them', () => {
    const r = refusal(() => planOf(swap(1, { corner: 19.99 }, PLANK), L));
    expect(r.message).toContain('leave nothing');
  });

  it('refuses a corner that is no corner', () => {
    const flat = swap(1, { at: 0.5, out: 20, corner: 4 }, PLANK);
    const straight = {
      points: [
        PLANK.points[0]!,
        { at: 0, out: 20, corner: 6 },
        flat.points[1]!,
        ...PLANK.points.slice(2),
      ],
      parts: ['tail', 'rail', 'rail', 'nose'],
    } as const;
    const r = refusal(() => planOf(straight, L));
    expect(r.message).toContain('all but straight');
    expect(r.at).toBeCloseTo(50, 6);
  });

  it('refuses an outline that crosses the stringer or runs off the end of the board', () => {
    expect(refusal(() => planOf(swap(3, { out: -4 }, ROUND_BOARD), L)).message).toContain(
      'stringer',
    );
    const off = refusal(() => planOf(swap(1, { at: -0.06, out: 9 }, ROUND_BOARD), L));
    expect(off.message).toContain('tail');
    expect(off.at).toBeLessThan(-5);
  });
});
