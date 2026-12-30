// SPDX-License-Identifier: GPL-3.0-or-later
import type { CurvesBoard } from '@openshaper/board2/core';
import { fitToBounds, screenToWorld, worldToScreen } from '@openshaper/render2d/viewport';
import {
  createCurvesStore,
  placesOf,
  sectionValue,
  setBottom,
  setTail,
} from '@openshaper/store/curves';
import { describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../lengths';
import { createDraw } from '../workers/nurbs-curves';
import { countOf, movePoint, placeOf, samePoint, type CutPoint } from './board-points';
import { READER, STARTERS } from './engine';
import { parseApex } from './RailsPanel';
import {
  apexText,
  cutBounds,
  cutFrame,
  cutPointAt,
  cutPoints,
  drawCut,
  halfWidthAt,
  holdCut,
  hollowAt,
  pointNote,
  slideCut,
  tapeOf,
  type CutPart,
} from './section-view';
import { deckOverRocker } from './side-view';
import { INK } from './paper';
import type { CutView } from './use-curves-surface';

const PARTS: readonly CutPart[] = ['deck', 'rail'];
const starter = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;
const draw = createDraw();
const cutOf = (board: CurvesBoard, at: number): CutView => {
  const { cut, refused } = draw({ board, done: false, cut: at });
  expect(refused).toBeNull();
  return { ...cut!, board };
};
/** How far a place is from the line of a cut, both as they are drawn: heights over the bottom at the stringer. */
const offLine = (cut: CutView, { x: drawn, y }: { x: number; y: number }): number => {
  // the half that is taken hold of is the left one, drawn on the left
  const x = -drawn;
  const foot = READER.read(cut.board.rocker, cut.board.length)(cut.at);
  const { line } = cut;
  let least = Infinity;
  for (let i = 2; i < line.length; i += 2) {
    const [ax, ay] = [line[i - 2]!, line[i - 1]! - foot];
    const [dx, dy] = [line[i]! - ax, line[i + 1]! - foot - ay];
    const t = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
    const on = Math.min(1, Math.max(0, t));
    least = Math.min(least, Math.hypot(ax + on * dx - x, ay + on * dy - y));
  }
  return least;
};
const same = (cut: CutView, part: CutPart, point: CutPoint): CutPoint =>
  cutPoints(cut, part).find((p) => samePoint(p, point))!;

describe.each(['Shortboard', 'Longboard', 'Fish'])('the points of a cut through the %s', (name) => {
  const board = starter(name);
  // the tail behind the fins, the front fins, the middle, half way to the nose, and near it
  it.each([0.12, 0.2, 0.5, 0.75, 0.9])(
    'are on its line and go where the hand goes, at %s',
    (at) => {
      const cut = cutOf(board, at);
      for (const part of PARTS) {
        const points = cutPoints(cut, part);
        expect(points).toHaveLength(3);
        // cm: the rail's are points of the cut, and the deck's lines are read between the sections the surface goes through
        const onLine = part === 'rail' ? 0.001 : 0.01;
        // near an end the rail reaches in past the last line of the deck, which is then the deck carried on over it
        const bare = (p: CutPoint, c: CutView) =>
          part === 'rail' || -p.beside < c.line[2 * c.rail!.deckEdge]!;
        for (const point of points) {
          const from = placeOf(board, point);
          if (bare(point, cut)) expect(offLine(cut, from)).toBeLessThan(onLine);
          const { way } = point;
          // up by 2 mm, or in by one
          const to = way === 'up' ? { x: from.x + 5, y: from.y + 0.2 } : { x: from.x + 0.1, y: 9 };
          const store = createCurvesStore({ name, board }, READER);
          movePoint(store.getState(), point, to.x, to.y);
          const next = store.getState().board;
          const after = cutOf(next, at);
          const moved = same(after, part, point);
          const there = placeOf(next, moved);
          const axis = way === 'up' ? 'y' : 'x';
          expect(there[axis]).toBeCloseTo(to[axis], 2);
          if (bare(moved, after)) expect(offLine(after, there)).toBeLessThan(onLine);
        }
      }
    },
  );
});

it('gives no points where a line of the deck is over the opening of a notch', () => {
  const board = starter('Fish');
  const cut = cutOf(board, 5 / board.length);
  const { line } = cut;
  // round one tip and back, with both of its sides
  expect([line[0], line[1]]).toEqual([line.at(-2), line.at(-1)]);
  expect(line[0]).toBeGreaterThan(5);
  const points = cutPoints(cut, 'deck');
  expect(points.length).toBeLessThan(3);
  for (const { beside } of points) expect(-beside).toBeGreaterThan(line[0]!);
  expect(cutPoints(cut, 'rail')).toHaveLength(3);
});

it('has the left side on the left: it is seen from the tail', () => {
  const board = starter('Shortboard');
  const cut = cutOf(board, 0.5);
  // y is plus to the left of someone who looks to the nose
  for (const part of PARTS)
    for (const point of cutPoints(cut, part)) expect(placeOf(board, point).x).toBeLessThan(0);
});

it('finds the point under a pointer, the nearer of two, and none beside them', () => {
  const board = starter('Shortboard');
  const cut = cutOf(board, 0.5);
  const points = cutPoints(cut, 'rail');
  const vp = fitToBounds(cutBounds(cut, 'rail'), 600, 200, 36);
  for (const p of points) {
    const at = worldToScreen(vp, placeOf(board, p));
    expect(cutPointAt(points, board, vp, { x: at.x + 2, y: at.y }, 12)).toBe(p);
  }
  expect(cutPointAt(points, board, vp, { x: 10, y: 10 }, 12)).toBeNull();
});

it('shows the whole board at one size wherever it is cut, and the rail with its three points', () => {
  const board = starter('Longboard');
  const cuts = [0.03, 0.2, 0.5, 0.97].map((at) => cutOf(board, at));
  const [first, ...others] = cuts.flatMap((c) => [cutBounds(c, 'deck'), cutBounds(c, 'bottom')]);
  for (const b of others) expect(b).toEqual(first);
  // so it is not fitted again as the cut slides, but for the rail, which is somewhere else in every cut
  const frames = (part: CutPart) => new Set(cuts.map((c) => cutFrame(c, part))).size;
  expect([frames('deck'), frames('bottom'), frames('rail')]).toEqual([1, 1, cuts.length]);
  for (const cut of cuts) {
    const b = cutBounds(cut, 'rail');
    for (const p of cutPoints(cut, 'rail')) {
      const { x, y } = placeOf(board, p);
      expect(x > b.minX && x < b.maxX && y > b.minY && y < b.maxY).toBe(true);
    }
    expect(b.maxY - b.minY).toBeCloseTo(
      cutBounds(cuts[0]!, 'rail').maxY - cutBounds(cuts[0]!, 'rail').minY,
      9,
    );
  }
});

it('slides the cut along the board and not off it, and onto a place the part has points at', () => {
  const board = starter('Shortboard');
  const { length } = board;
  expect([holdCut(board, -1), holdCut(board, 2)]).toEqual([1 / length, 1 - 1 / length]);
  expect(holdCut(board, 0.37)).toBe(0.37);
  const [fins] = placesOf(board, 'rail');
  expect(slideCut(board, 'rail', fins! + 0.6 / length)).toBe(fins);
  expect(slideCut(board, 'rail', fins! + 1.4 / length)).toBe(fins! + 1.4 / length);
  // the deck has none there
  expect(slideCut(board, 'deck', fins! + 0.6 / length)).toBe(fins! + 0.6 / length);
});

describe('the underside', () => {
  const flat = setBottom(starter('Shortboard'), 'flat');
  const hollow = setBottom(flat, 'single');
  /** How high the bottom is over the rocker, `y` cm out; null where the rail has begun. */
  const heightAt = ({ board, at, line, rail }: CutView, y: number): number | null => {
    const foot = READER.read(board.rocker, board.length)(at);
    for (let i = 1; i <= rail!.bottomEdge; i++) {
      const [a, b] = [line[2 * i - 2]!, line[2 * i]!];
      if (b < y) continue;
      const share = (y - a) / (b - a);
      return line[2 * i - 1]! + share * (line[2 * i + 1]! - line[2 * i - 1]!) - foot;
    }
    return null;
  };

  it.each([0.12, 0.5, 0.9])('is taken hold of on its own shape, at %s', (at) => {
    for (const board of [flat, hollow]) {
      const cut = cutOf(board, at);
      const points = cutPoints(cut, 'bottom');
      expect(points).toHaveLength(3);
      for (const point of points) {
        // the hollow is cut into it: its points are on the flat
        expect(placeOf(board, point)).toEqual({ x: point.beside, y: 0 });
        const store = createCurvesStore({ name: '', board }, READER);
        movePoint(store.getState(), point, 0, 0.3);
        const next = store.getState().board;
        expect(sectionValue(next, point.of, at, READER)).toBeCloseTo(0.3, 9);
        const [was, is] = [cut, cutOf(next, at)].map((c) => heightAt(c, -point.beside));
        // near an end the rail reaches in past the last line
        if (was === null || is === null)
          expect([at, point.of]).toEqual([0.9, { part: 'bottom', line: 2 }]);
        else expect(is! - was!).toBeCloseTo(0.3, 2);
      }
    }
  });

  it('has nothing to take hold of over the opening of a notch', () => {
    const board = starter('Fish');
    const cut = cutOf(board, 2 / board.length);
    const points = cutPoints(cut, 'bottom');
    for (const { beside } of points) expect(-beside).toBeGreaterThan(cut.line[0]!);
    expect(points.length).toBeLessThan(3);
  });

  it('says how deep its concave or vee is there, and where', () => {
    const most = (cut: CutView) => {
      const found = hollowAt(cut);
      return found && [cut.line[2 * found.most[0]]! / cut.width, found.most[1]];
    };
    const [out, deep] = most(cutOf(hollow, 0.5))!;
    expect(out).toBeCloseTo(0, 9);
    expect(deep).toBeCloseTo(0.3, 9);
    // a vee is most at the rail, where the bottom ends
    const [rail, lift] = most(cutOf(setBottom(flat, 'vee'), 0.16))!;
    expect(rail).toBeGreaterThan(0.9);
    expect(lift).toBeGreaterThan(0.4);
    // none in front of it, nor on a flat bottom
    for (const cut of [cutOf(setBottom(flat, 'vee'), 0.8), cutOf(flat, 0.5)])
      expect(hollowAt(cut)).toBeNull();
  });

  it('says how deep its channels are on their card, and nothing where the cut has none', () => {
    const store = createCurvesStore({ name: '', board: hollow }, READER);
    store.getState().chooseChannels('four');
    const { board } = store.getState();
    const set = board.contours!.findIndex((c) => c.kind === 'channels');
    expect(hollowAt(cutOf(board, 0.1), set)!.most[1]).toBeCloseTo(0.5, 9);
    expect(hollowAt(cutOf(board, 0.5), set)).toBeNull();
    // on the concave's card it is the concave still
    expect(hollowAt(cutOf(board, 0.1), 0)!.most[1]).not.toBeCloseTo(0.5, 2);
  });

  it('is drawn whole and in true proportion, with its own shape behind the contours', () => {
    const drawn: { colour: string; path: { x: number; y: number }[] }[] = [];
    let path: { x: number; y: number }[] = [];
    let colour = '';
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_, name) =>
        ({
          beginPath: () => (path = []),
          moveTo: (x: number, y: number) => path.push({ x, y }),
          lineTo: (x: number, y: number) => path.push({ x, y }),
          stroke: () => drawn.push({ colour, path }),
          measureText: () => ({ width: 40 }),
        })[String(name)] ?? (() => undefined),
      set: (_, name, value) => {
        if (name === 'strokeStyle') colour = String(value);
        return true;
      },
    });
    /** The lines of one colour, back in cm: across, and over the rocker. */
    const lines = (cut: CutView, of: string) => {
      drawn.length = 0;
      const vp = fitToBounds(cutBounds(cut, 'bottom'), 900, 250, 36);
      const scene = { width: 900, height: 250, chosen: null, units: lengthUnitByKey('mm') };
      drawCut(ctx, { ...scene, cut, part: 'bottom', points: [], vp, editable: true });
      return drawn
        .filter((d) => d.colour === of)
        .map((d) => d.path.map((p) => screenToWorld(vp, p)));
    };
    const cut = cutOf(hollow, 0.4);
    const foot = READER.read(hollow.rocker, hollow.length)(0.4);
    const sides = lines(cut, INK.second);
    expect(sides).toHaveLength(2);
    // the engine's own section, deck, rails and bottom, at one scale both ways
    for (const side of sides)
      side.forEach(({ x, y }, i) => {
        expect(Math.abs(x)).toBeCloseTo(cut.line[2 * i]!, 9);
        expect(y).toBeCloseTo(cut.line[2 * i + 1]! - foot, 9);
      });
    const own = lines(cut, INK.base);
    expect(own).toHaveLength(2);
    for (const line of own) for (const { y } of line) expect(Math.abs(y)).toBeLessThan(0.002);
    const [shaped] = lines(cut, INK.line);
    expect(shaped![0]!.y).toBeCloseTo(0.3, 2);
    expect(shaped!.at(-1)!.y).toBeCloseTo(0, 2);
    // without contours there is nothing behind it
    expect(lines(cutOf(flat, 0.4), INK.base).flat()).toEqual([]);
  });
});

it('says where a point is as a shaper would', () => {
  const board = starter('Shortboard');
  const cut = cutOf(board, 0.5);
  const mm = lengthUnitByKey('mm');
  const [deck, rail] = PARTS.map((part) => cutPoints(cut, part).map((p) => pointNote(cut, p, mm)));
  const fall = sectionValue(board, { part: 'deck', line: 2 }, 0.5, READER);
  expect(deck![2]).toBe(
    `${(10 * fall * deckOverRocker(board, 0.5)).toFixed(1)} mm under the middle`,
  );
  expect(rail).toEqual(['Rail on the deck 22.0 mm', 'Widest point 60/40', 'Tuck 12.0 mm']);
  const [first] = cutPoints(cut, 'bottom');
  expect(pointNote(cut, first!, mm)).toBe('0.0 mm under the middle');
});

it('counts a point of a line among the lines of its part, which another deck can have more or fewer of', () => {
  const board = starter('Shortboard');
  const cut = cutOf(board, 0.5);
  const [deck, rail] = PARTS.map((part) => cutPoints(cut, part)[0]!);
  const fewer = { ...board, deckLines: board.deckLines.slice(1) };
  expect([deck!, rail!].map((p) => [countOf(board, p), countOf(fewer, p)])).toEqual([[3, 2], [1, 1]]); // prettier-ignore
});

it('reads and writes a widest point as 60/40', () => {
  expect([0.4, 0.5, 0.22].map(apexText)).toEqual(['60/40', '50/50', '78/22']);
  expect(['60/40', ' 60 / 40 ', '60', '3/2', '50/50'].map(parseApex)).toEqual([
    0.4, 0.4, 0.4, 0.4, 0.5,
  ]);
  expect(['', 'low', '120', '0/0', '60/'].map(parseApex)).toEqual([null, null, null, null, null]);
});

describe('the tape on the board in 3D', () => {
  it.each([
    ['Shortboard', 0.5, 1],
    ['Shortboard', 0.02, 1],
    ['Fish', 0.03, 2],
  ] as const)('goes once round the %s at %s, a millimetre off it', (name, at, rings) => {
    const board = starter(name);
    const cut = cutOf(board, at);
    const { positions, indices } = tapeOf(cut)!;
    const x = at * board.length;
    const foot = READER.read(board.rocker, board.length)(at);
    const of = (v: number) => positions.slice(3 * v, 3 * v + 3);
    let most = 0;
    for (let v = 0; v < positions.length / 3; v++) {
      const [px, y, z] = of(v) as unknown as [number, number, number];
      expect(Math.abs(px - x)).toBeCloseTo(0.2, 4);
      expect(offLine(cut, { x: -Math.abs(y), y: z - foot })).toBeLessThan(0.11);
      most = Math.max(most, y);
    }
    expect(most).toBeCloseTo(halfWidthAt(cut) + 0.1, 2);
    // closed: every edge along it is between two triangles, and the two borders are not
    const edges = new Map<string, number>();
    for (let t = 0; t < indices.length; t += 3)
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ] as const) {
        const key = [indices[t + a]!, indices[t + b]!].sort((p, q) => p - q).join();
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    const border = [...edges.values()].filter((n) => n === 1).length;
    expect(border).toBe(positions.length / 3);
    // one piece a ring: every vertex leads to the next
    const next = new Map<number, number>();
    for (let t = 0; t < indices.length; t += 6) next.set(indices[t]!, indices[t + 1]!);
    const seen = new Set<number>();
    let found = 0;
    for (const start of next.keys()) {
      if (seen.has(start)) continue;
      found++;
      for (let v = start; !seen.has(v); v = next.get(v)!) seen.add(v);
    }
    expect(found).toBe(rings);
  });

  it('is not there where the board cannot be cut', () => {
    const cut = { ...cutOf(starter('Shortboard'), 0.5), line: new Float64Array(0), rail: null };
    expect(tapeOf(cut)).toBeNull();
    expect(cutPoints(cut, 'deck')).toEqual([]);
  });
});

it('draws a handle for each point of a board that can be edited, and none for one to look at', () => {
  const calls: string[] = [];
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get:
      (_, name) =>
      (...args: unknown[]) => {
        calls.push(String(name));
        return name === 'measureText' ? { width: 10 * String(args[0]).length } : undefined;
      },
    set: () => true,
  });
  const scene = { width: 600, height: 200, chosen: null, units: lengthUnitByKey('mm') };
  const dots = (board: CurvesBoard, at: number, part: CutPart, editable: boolean): number => {
    calls.length = 0;
    const cut = cutOf(board, at);
    const vp = fitToBounds(cutBounds(cut, part), 600, 200, 36);
    drawCut(ctx, { ...scene, cut, part, points: cutPoints(cut, part), vp, editable });
    expect(calls).toContain('fill');
    return calls.filter((c) => c === 'arc').length;
  };
  const board = setTail(starter('Shortboard'), 'swallow', READER);
  for (const at of [0.01, 0.3, 0.99])
    for (const part of PARTS) {
      expect(dots(board, at, part, true)).toBe(cutPoints(cutOf(board, at), part).length);
      expect(dots(board, at, part, false)).toBe(0);
    }
});
