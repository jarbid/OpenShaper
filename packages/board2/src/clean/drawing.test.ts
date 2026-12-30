// SPDX-License-Identifier: GPL-3.0-or-later
import { curveDomain, curvePoint, isoCurve, type NurbsCurve } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { alongBoard, readerOf } from '../core/curve';
import { liftOf } from '../core/heights';
import { box, halfSwallow, plank, plankAtSlant } from '../core/test-support/boards';
import type { CurvesBoard } from '../core/types';
import { STARTERS } from '../starters';
import { CURVES_BUDGET, DRAWING } from './budget';
import { drawBoard, heightAt } from './drawing';
import { measureClean } from './measure';
import { stringerOf } from './numbers';
import { traceClean } from './section';
import { built } from './test-support/boards';

const boards = STARTERS.map(({ name, board }) => {
  const c = built(board);
  return { name, board, c, drawing: drawBoard(c) };
});

/** How far (p, q) is from a polyline `[a, b, …]`. */
function off(line: readonly number[], p: number, q: number): number {
  let least = Infinity;
  for (let i = 0; i + 2 < line.length; i += 2) {
    const [a, b, da, db] = [
      line[i]!,
      line[i + 1]!,
      line[i + 2]! - line[i]!,
      line[i + 3]! - line[i + 1]!,
    ];
    const t = Math.min(1, Math.max(0, ((p - a) * da + (q - b) * db) / (da * da + db * db || 1)));
    least = Math.min(least, Math.hypot(p - a - t * da, q - b - t * db));
  }
  return least;
}

/** The most a curve's own points, many of them, are off a polyline in the plane of x and coordinate `other`. */
function worst(curve: NurbsCurve, line: readonly number[], other: 'y' | 'z'): number {
  const [a, b] = curveDomain(curve);
  let most = 0;
  for (let i = 0; i <= 4000; i++) {
    const p = curvePoint(curve, a + ((b - a) * i) / 4000) as { x: number; y: number; z: number };
    most = Math.max(most, off(line, p.x, p[other]));
  }
  return most;
}

describe.each(boards)('the drawing of the $name', ({ board, c, drawing }) => {
  const { outline, deck, bottom, widest, cuts } = drawing;

  it('keeps to the surface between its points', () => {
    expect(worst(isoCurve(c.parts.ring.band, 'v', 2), outline, 'y')).toBeLessThanOrEqual(
      DRAWING.chord,
    );
    expect(worst(isoCurve(c.parts.deck.surface, 'v', 0.5), deck, 'z')).toBeLessThanOrEqual(
      DRAWING.chord,
    );
    expect(worst(isoCurve(c.parts.bottom.surface, 'v', 0.5), bottom, 'z')).toBeLessThanOrEqual(
      DRAWING.chord,
    );
  });

  it('encloses the measured plan area', () => {
    // down the outline, and back along the stringer
    let twice = 0;
    let round = 0;
    for (let i = 0; i < outline.length; i += 2) {
      const j = (i + 2) % outline.length;
      twice += outline[i]! * outline[j + 1]! - outline[j]! * outline[i + 1]!;
      round += Math.hypot(outline[j]! - outline[i]!, outline[j + 1]! - outline[i + 1]!);
    }
    // a line within `chord` of another leaves out no more area than that times its length
    expect(Math.abs(Math.abs(twice) - measureClean(c).planArea)).toBeLessThan(
      2 * DRAWING.chord * round,
    );
  });

  it("runs along the stored board's deck and its rocker, hollows and all, on the stringer", () => {
    const lift = liftOf(board);
    for (const [line, points, over, { surface }] of [
      [deck, board.deck, () => 0, c.parts.deck],
      [bottom, board.rocker, lift, c.parts.bottom],
    ] as const) {
      const read = readerOf(alongBoard(points, board.length));
      const z = new Float64Array(3);
      // from end to end of its own: past them it runs down the rail, or into a notch
      const middle = isoCurve(surface, 'v', 0.5);
      const [nose, tail] = curveDomain(middle).map((u) => curvePoint(middle, u).x);
      for (let i = 0; i <= 10; i++) {
        const x = tail! + (i * (nose! - tail!)) / 10;
        read(x, z);
        expect(Math.abs(heightAt(line, x) - z[0]! - over(x / board.length))).toBeLessThan(
          DRAWING.chord + CURVES_BUDGET.panel,
        );
      }
    }
  });

  it("gives a blank the rocker as it is drawn, whatever is planed into it, up to the deck's ends", () => {
    const { rocker } = drawing;
    const read = readerOf(alongBoard(board.rocker, board.length));
    const z = new Float64Array(3);
    const [from, to] = [deck[0]!, deck[deck.length - 2]!];
    // without its ends' uprights
    const along = rocker.slice(2, -2);
    expect([along[0], along[along.length - 2]]).toEqual([from, to]);
    for (let i = 0; i <= 4000; i++) {
      const x = from + ((to - from) * i) / 4000;
      read(x, z);
      expect(off(along, x, z[0]!)).toBeLessThanOrEqual(DRAWING.chord);
    }
    expect(rocker.slice(0, 2)).toEqual(deck.slice(0, 2));
    expect(rocker.slice(-2)).toEqual(deck.slice(-2));
  });

  it('cuts the board where a shaper reads it, on the surface', () => {
    expect(drawing.missed).toEqual([]);
    expect(cuts.map((q) => q.name).join()).toContain('Tail 12 in');
    expect(cuts.some((q) => q.name.includes('Widest'))).toBe(true);
    for (const cut of cuts) {
      const fine = traceClean(c, cut.x, DRAWING.chord / 40);
      for (const [from, to] of [
        [fine, cut.line],
        [cut.line, fine],
      ] as const)
        for (let i = 0; i < from.length; i += 2)
          expect(off(to, from[i]!, from[i + 1]!)).toBeLessThan(DRAWING.chord + DRAWING.chord / 40);
      // a cut reaches as far out as the outline says
      const wide = Math.max(...cut.line.filter((_, i) => i % 2 === 0));
      let at = 0;
      for (let i = 0; i + 2 < outline.length; i += 2)
        if ((outline[i]! - cut.x) * (outline[i + 2]! - cut.x) <= 0 && outline[i + 1]! > at) {
          const t = (cut.x - outline[i]!) / (outline[i + 2]! - outline[i]! || 1);
          at = outline[i + 1]! + t * (outline[i + 3]! - outline[i + 1]!);
        }
      expect(Math.abs(wide - at)).toBeLessThan(2 * DRAWING.chord + CURVES_BUDGET.ring);
    }
    expect(
      Math.max(...cuts.map((q) => Math.max(...q.line.filter((_, i) => i % 2 === 0)))),
    ).toBeLessThanOrEqual(widest.y + DRAWING.chord);
  });
});

it('has a concave in the stringer’s line and in the cuts', () => {
  const depth = 0.4;
  const { board } = boards[0]!;
  const c = built({
    ...board,
    contours: [
      {
        ...{ kind: 'concave', out: 0.95, places: [0, 0, 0.55, 0.8] },
        depth: [
          [0, depth],
          [1, depth],
        ],
      },
    ],
  });
  const { bottom, cuts } = drawBoard(c);
  const read = readerOf(alongBoard(board.rocker, board.length));
  const z = new Float64Array(3);
  const at = cuts.filter((q) => q.x > 10 && q.x < 0.55 * board.length);
  expect(at.length).toBeGreaterThan(2);
  for (const { x, base, line } of at) {
    read(x, z);
    for (const height of [heightAt(bottom, x), base, line[1]!])
      expect(Math.abs(height - z[0]! - depth)).toBeLessThan(DRAWING.chord + CURVES_BUDGET.panel);
  }
});

it('has a line for each edge of a channel, from where it begins to where it leaves the board', () => {
  const board: CurvesBoard = {
    ...plank({ length: 100, outline: box(20, 4), thick: 3, band: 1.5, tuck: 0.3 }),
    edges: [{ seam: 'bottom', hard: 1, places: [0, 0, 0.2, 0.3] }],
    contours: [
      {
        ...{ kind: 'channels', each: 2, profile: 'flat', wall: 0.2, land: 0.5 },
        ...{ front: [0.05, 0.45], back: [0.05, 0.25], places: [0, 0, 0.2, 0.6] },
        depth: [
          [0, 0.5],
          [1, 0.5],
        ],
      },
    ],
  };
  const c = built(board);
  const { lips, cuts } = drawBoard(c, 10);
  // two channels and a flat half as wide between them, over 0.4 of the 20 in front and 0.2 of it behind
  const at = [0, 1, 1.5, 2.5].map((share) => share / 2.5);
  expect(lips).toHaveLength(4);
  lips!.forEach(([x, y, frontX, frontY], i) => {
    const line = (s: number): number => 1 + at[i]! * (4 + (4 * s) / 60);
    expect([frontX, frontY]).toEqual([60, expect.closeTo(line(60), 2)]);
    // it ends in the tail's own edge, under the tuck
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(0.3 + CURVES_BUDGET.panel);
    expect(y).toBeCloseTo(line(x!), 2);
    // on the board cut across, the flat turns into the wall there
    for (const cut of cuts.filter((q) => q.x < 30)) {
      const beside = cut.line.findIndex((v, k) => k % 2 === 0 && v > 15);
      const [flat, wall] = [-0.02, 0.02]
        .map((d) => heightAt(cut.line.slice(0, beside), line(cut.x) + (i % 2 ? -d : d)))
        .map(Math.abs);
      expect(flat).toBeLessThan(CURVES_BUDGET.panel);
      expect(wall).toBeGreaterThan(0.01);
    }
  });
  expect('lips' in drawBoard(built(plank()))).toBe(false);
});

it('cuts evenly where a distance is chosen', () => {
  const { c } = boards[0]!;
  const { cuts } = drawBoard(c, 30);
  expect(cuts.map((q) => q.x)).toEqual([30, 60, 90, 120, 150]);
});

it('cuts one tip of the tail behind a notch, all round and on the surface', () => {
  const { c } = boards.find((b) => b.name === 'Fish')!;
  const tips = drawBoard(c, 5).cuts.filter((q) => q.tip);
  expect(tips.map((q) => q.x)).toEqual([5, 10]);
  for (const { x, line } of tips) {
    const n = line.length;
    expect(Math.hypot(line[n - 2]! - line[0]!, line[n - 1]! - line[1]!)).toBeLessThan(
      DRAWING.chord,
    );
    const fine = traceClean(c, x, DRAWING.chord / 40);
    for (let i = 0; i < fine.length; i += 2)
      expect(off(line, fine[i]!, fine[i + 1]!)).toBeLessThan(DRAWING.chord + DRAWING.chord / 40);
  }
});

describe('the drawing of a board whose sides differ', () => {
  /** What a half outline holds with the stringer, and how long it is. */
  const held = (line: readonly number[]): readonly [area: number, length: number] => {
    let [twice, round] = [0, 0];
    for (let i = 2; i < line.length; i += 2) {
      const [dx, dy] = [line[i]! - line[i - 2]!, line[i + 1]! - line[i - 1]!];
      twice += dx * (line[i + 1]! + line[i - 1]!);
      round += Math.hypot(dx, dy);
    }
    return [twice / 2, round];
  };

  it('has both outlines, both halves of each cut, and the widest place of the two together', () => {
    const board = { ...plank({ outline: box(24, 14) }), right: { outline: box(17, 9) } };
    const { outline, right, widest } = drawBoard(built(board));
    const out = (line: readonly number[]) => Math.max(...line.filter((_, i) => i % 2 === 1));
    expect([out(outline), out(right!)]).toEqual([expect.closeTo(24, 3), expect.closeTo(17, 3)]);
    expect(widest.y).toBeCloseTo(20.5, 3);
    const c = built(halfSwallow);
    const drawing = drawBoard(c, 2);
    const [left, own] = [drawing.outline, drawing.right!].map(held);
    expect(Math.abs(left![0] + own![0] - measureClean(c).planArea)).toBeLessThan(
      DRAWING.chord * (left![1] + own![1]),
    );
    expect(drawing.missed).toEqual([]);
    // the right half begins 3.8 cm from the tail, where the cut in the left one is deepest
    expect(drawing.cuts.filter((q) => q.tip).map((q) => q.x)).toEqual([2]);
    for (const { x, line, right: other, tip } of drawing.cuts) {
      expect(other!.length === 0).toBe(tip);
      if (!tip) expect([line[0], line.at(-2), other![0], other!.at(-2)]).toEqual([0, 0, 0, 0]);
      for (const [half, side] of [
        [line, false],
        [other!, true],
      ] as const) {
        const fine = traceClean(c, x, DRAWING.chord / 40, side);
        for (let i = 0; i < fine.length; i += 2)
          expect(off(half, fine[i]!, fine[i + 1]!)).toBeLessThan(1.1 * DRAWING.chord);
      }
    }
  });

  it('runs along the stringer round an end at a slant as round a straight one, seen at an angle', () => {
    const [slanted, straight] = [plankAtSlant(0, 6, 12), plankAtSlant(0, 0, 0)].map((board) =>
      drawBoard(built(board)),
    );
    const turned = Math.cos(Math.atan(6 / 24));
    for (const which of ['deck', 'bottom'] as const) {
      const line = slanted![which];
      expect(line[0]).toBeCloseTo(6, 6);
      for (let i = 0; line[i]! < 25; i += 2)
        expect(off(straight![which], (line[i]! - 6) * turned, line[i + 1]!)).toBeLessThan(
          DRAWING.chord + 2 * CURVES_BUDGET.ring,
        );
    }
  });

  it('runs along the stored deck and rocker on the stringer', () => {
    const c = built(halfSwallow);
    const drawing = drawBoard(c);
    for (const which of ['deck', 'bottom'] as const) {
      const { [which === 'deck' ? 'deck' : 'rocker']: stored, length } = halfSwallow;
      const read = readerOf(alongBoard(stored, length));
      const z = new Float64Array(3);
      const { from, to } = stringerOf(c.parts[which]);
      for (let i = 0; i <= 40; i++) {
        const x = from + ((to - from) * i) / 40;
        read(x, z);
        expect(Math.abs(heightAt(drawing[which], x) - z[0]!)).toBeLessThan(
          DRAWING.chord + CURVES_BUDGET.panel,
        );
      }
    }
  });
});
