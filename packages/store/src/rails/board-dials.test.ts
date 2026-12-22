// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's own dials: the number asked for is the number the board then has, what an edit promises to keep it
 * keeps, a smooth curve stays smooth, and the engine builds the board at both ends of every dial.
 */
import type { Chain, RailsBoard } from '@openshaper/board2';
import { describe, expect, it } from 'vitest';
import {
  boardRocker,
  boardThickness,
  noseRadius,
  setBoardRocker,
  setBoardThickness,
  setNoseRadius,
  type BoardEnd,
} from './board-dials';
import { chainHeightAt, chainLowest, chainSlopeAt, thicknessAt } from './measure';
import { createRailsStore } from './rails-store';
import { engineVerdict } from './test-support/boards';
import { MADE_NAMES, TEMPLATE_NAMES, fixtureBoard } from './test-support/fixtures';

const NAMES = [...MADE_NAMES, ...TEMPLATE_NAMES];
const ENDS: readonly BoardEnd[] = ['nose', 'tail'];
const lengthOf = (d: RailsBoard): number => d.outline.plus.knots.at(-1)!.p[0];
const places = (d: RailsBoard): number[] =>
  Array.from({ length: 201 }, (_, i) => (i / 200) * lengthOf(d));
const line = (heights: readonly (readonly [number, number])[]): Chain => ({
  knots: heights.map((p) => ({ p, in: p, out: p, smooth: false })),
});

/** The largest angle (degrees) between a smooth knot's two handles. */
const worstKink = (c: Chain): number =>
  Math.max(
    0,
    ...c.knots.slice(1, -1).map((k) => {
      if (!k.smooth) return 0;
      const a = [k.p[0] - k.in[0], k.p[1] - k.in[1]] as const;
      const b = [k.out[0] - k.p[0], k.out[1] - k.p[1]] as const;
      const angle = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
      return (Math.abs(angle) * 180) / Math.PI;
    }),
  );

describe('reading a chain', () => {
  // the parabola z = (x - 3)^2 / 5 over 0..10, as one cubic: every reading is known in closed form
  const z = (x: number): number => (x - 3) ** 2 / 5;
  const slope = (x: number): number => (2 * (x - 3)) / 5;
  const parabola: Chain = {
    knots: [
      { p: [0, z(0)], in: [0, z(0)], out: [10 / 3, z(0) + (10 / 3) * slope(0)], smooth: false },
      {
        p: [10, z(10)],
        in: [20 / 3, z(10) - (10 / 3) * slope(10)],
        out: [10, z(10)],
        smooth: false,
      },
    ],
  };
  it('finds the slope and the lowest point of a parabola exactly', () => {
    for (const x of [0, 0.5, 3, 7.25, 10])
      expect(chainSlopeAt(parabola, x)).toBeCloseTo(slope(x), 12);
    const low = chainLowest(parabola);
    expect(low.x).toBeCloseTo(3, 12);
    expect(low.z).toBeCloseTo(0, 12);
  });
  it('reads straight runs with handles of no length', () => {
    const vee = line([
      [0, 2],
      [4, 0],
      [10, 3],
    ]);
    expect(chainSlopeAt(vee, 0)).toBeCloseTo(-0.5, 12);
    expect(chainSlopeAt(vee, 10)).toBeCloseTo(0.5, 12);
    expect(chainLowest(vee)).toEqual({ x: 4, z: 0 });
  });
});

describe.each(NAMES)('%s', (name) => {
  const doc = fixtureBoard(name);
  const off = (was: RailsBoard, now: RailsBoard, share = 1): number =>
    Math.max(
      ...places(was).map((x) =>
        Math.abs(
          thicknessAt(now.rocker, now.deck, x) - share * thicknessAt(was.rocker, was.deck, x),
        ),
      ),
    );

  it('is as thick at the middle as asked, by the same share elsewhere, on the same rocker', () => {
    const { value } = boardThickness(doc);
    for (const share of [0.85, 1.2]) {
      const next = setBoardThickness(doc, value * share);
      expect(boardThickness(next).value).toBeCloseTo(value * share, 9);
      expect(next.rocker).toBe(doc.rocker);
      expect(next.outline).toBe(doc.outline);
      // between the deck's knots the cubic follows the share to within a millimetre
      expect(off(doc, next, share)).toBeLessThan(0.1);
      expect(worstKink(next.deck)).toBeLessThan(worstKink(doc.deck) + 1e-6);
    }
  });

  it.each(ENDS)(
    'has the %s rocker asked for, its other half and its lowest point as they were',
    (end) => {
      const dial = boardRocker(doc, end)!;
      const low = chainLowest(doc.rocker);
      for (const to of [dial.value * 0.7 + low.z * 0.3, dial.value + 2]) {
        const next = setBoardRocker(doc, end, to);
        expect(boardRocker(next, end)!.value).toBeCloseTo(to, 9);
        expect(chainLowest(next.rocker).z).toBeCloseTo(low.z, 3);
        const other = places(doc).filter((x) => (end === 'nose' ? x < low.x : x > low.x));
        const moved = other.map((x) =>
          Math.abs(chainHeightAt(next.rocker, x) - chainHeightAt(doc.rocker, x)),
        );
        expect(Math.max(...moved)).toBeLessThan(1e-3);
        // the thickness is kept to a small share of the lift, what the deck's fewer knots let it follow
        expect(off(doc, next)).toBeLessThan(0.12 * Math.abs(to - dial.value));
        expect(worstKink(next.rocker)).toBeLessThan(worstKink(doc.rocker) + 1e-6);
        expect(worstKink(next.deck)).toBeLessThan(worstKink(doc.deck) + 1e-6);
      }
    },
  );

  it('has the nose radius asked for, and its rail knots where they were', () => {
    const dial = noseRadius(doc)!;
    for (const to of [dial.value * 0.9, dial.min, dial.max]) {
      const next = setNoseRadius(doc, to);
      expect(noseRadius(next)!.value).toBeCloseTo(to, 9);
      expect(next.rocker).toBe(doc.rocker);
      expect(next.outline.plus.knots.slice(0, -2)).toEqual(doc.outline.plus.knots.slice(0, -2));
    }
  });

  it('holds a number to its range, and gives the board itself back when nothing changes', () => {
    const t = boardThickness(doc);
    expect(boardThickness(setBoardThickness(doc, 1000)).value).toBeCloseTo(t.max, 9);
    expect(setBoardThickness(doc, t.value)).toBe(doc);
    expect(setBoardThickness(doc, NaN)).toBe(doc);
    for (const end of ENDS) {
      const r = boardRocker(doc, end)!;
      expect(boardRocker(setBoardRocker(doc, end, -5), end)!.value).toBeCloseTo(r.min, 9);
      expect(setBoardRocker(doc, end, r.value)).toBe(doc);
    }
    const n = noseRadius(doc)!;
    expect(noseRadius(setNoseRadius(doc, 1000))!.value).toBeCloseTo(n.max, 9);
    expect(setNoseRadius(doc, n.value)).toBe(doc);
  });
});

describe('the nose radius', () => {
  /** The radius of the circle through three points close to the nose, the outline and its mirror image. */
  const measured = (c: Chain): number => {
    const [a, b] = [c.knots.at(-2)!, c.knots.at(-1)!];
    const t = 1 - 1e-4;
    const at = (i: 0 | 1): number =>
      (1 - t) ** 3 * a.p[i] +
      3 * (1 - t) ** 2 * t * a.out[i] +
      3 * (1 - t) * t * t * b.in[i] +
      t ** 3 * b.p[i];
    const [dx, y] = [b.p[0] - at(0), at(1)];
    return (y * y + dx * dx) / (2 * dx);
  };
  it('of a round nose is the outline’s own radius of curvature on the stringer, on both sides', () => {
    for (const name of ['funboard', 'asymmetric']) {
      const next = setNoseRadius(fixtureBoard(name), 6);
      expect(measured(next.outline.plus)).toBeCloseTo(6, 2);
      if (next.outline.minus) expect(measured(next.outline.minus)).toBeCloseTo(6, 2);
    }
  });
  it('of a blunt nose is its corners’ radius, and the flat grows with it', () => {
    const doc = fixtureBoard('shortboard');
    const next = setNoseRadius(doc, 1.2);
    expect(next.corners.plus.at(-1)).toBe(1.2);
    expect(next.outline.plus.knots.at(-2)!.p[1]).toBeCloseTo(
      2 * doc.outline.plus.knots.at(-2)!.p[1],
      12,
    );
  });
  it('of a point is the radius its corner is rounded to', () => {
    const doc = fixtureBoard('fish');
    const tip = doc.outline.plus.knots.at(-1)!;
    const pointed: RailsBoard = {
      ...doc,
      outline: {
        plus: {
          knots: [...doc.outline.plus.knots.slice(0, -1), { ...tip, in: [tip.p[0] - 6, 4] }],
        },
      },
    };
    expect(noseRadius(pointed)!.value).toBe(doc.corners.nose);
    expect(setNoseRadius(pointed, 2).corners.nose).toBe(2);
    expect(setNoseRadius(pointed, 2).outline).toBe(pointed.outline);
  });
});

describe('a flat end', () => {
  it('has no rocker to set', () => {
    const doc = fixtureBoard('fish');
    const flat: RailsBoard = {
      ...doc,
      rocker: line([
        [0, 0],
        [90, 0],
        [170, 9],
      ]),
    };
    expect(boardRocker(flat, 'tail')).toBeNull();
    expect(setBoardRocker(flat, 'tail', 4)).toBe(flat);
    expect(boardRocker(flat, 'nose')!.value).toBe(9);
  });
});

describe.each(['fish', 'shortboard', 'longboard'])('the engine, for %s', (name) => {
  const doc = fixtureBoard(name);
  it.each<[string, (end: 'min' | 'max') => RailsBoard]>([
    ['thickness', (e) => setBoardThickness(doc, boardThickness(doc)[e])],
    ['nose rocker', (e) => setBoardRocker(doc, 'nose', boardRocker(doc, 'nose')![e])],
    ['tail rocker', (e) => setBoardRocker(doc, 'tail', boardRocker(doc, 'tail')![e])],
    ['nose radius', (e) => setNoseRadius(doc, noseRadius(doc)![e])],
  ])('builds the least and the most %s', (_, at) => {
    for (const e of ['min', 'max'] as const)
      expect(engineVerdict(at(e)), e).toMatchObject({ ok: true });
  });
});

describe('the store', () => {
  const open = () => {
    const store = createRailsStore();
    store.getState().loadDoc(fixtureBoard('funboard'));
    return store.getState;
  };
  it('records each as one labelled step', () => {
    const g = open();
    g().setBoardThickness(6);
    g().setBoardRocker('nose', 12);
    g().setBoardRocker('tail', 5);
    g().setNoseRadius(5);
    expect(g().past.map((p) => p.label)).toEqual([
      'Set thickness',
      'Set nose rocker',
      'Set tail rocker',
      'Set nose radius',
    ]);
    g().setBoardThickness(boardThickness(g().doc!).value);
    expect(g().past).toHaveLength(4);
  });
  it('makes a drag a function of where it is, not of the way there, and one step', () => {
    const g = open();
    g().beginEdit();
    for (const z of [3, 25, 1, 12]) g().setBoardRocker('nose', z);
    g().endEdit();
    expect(g().doc).toEqual(setBoardRocker(fixtureBoard('funboard'), 'nose', 12));
    expect(g().past).toHaveLength(1);
    g().undo();
    expect(g().doc).toBe(fixtureBoard('funboard'));
  });
});
