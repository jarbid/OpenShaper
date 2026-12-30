// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type CurvesBoard } from '@openshaper/board2/core';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import {
  addPlace,
  createCurvesStore,
  DECK_CHOICES,
  DECK_FALL,
  edgeOr,
  moveEdge,
  placesOf,
  RAIL_CHOICES,
  RAIL_NUMBERS,
  RAIL_PLACES,
  RAIL_RANGE,
  readDeck,
  readRails,
  removePlace,
  sectionValue,
  setDeck,
  setEdgeHard,
  setEndRocker,
  setLength,
  setRails,
  setSectionValue,
  setTail,
  setThickness,
  setWidth,
  tailEdge,
  type SectionCurve,
} from './index';
import { reader } from './test-support/reader';

const named = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;
const board = named('Shortboard');
const outer: SectionCurve = { part: 'deck', line: 2 };
const apex: SectionCurve = { part: 'rail', name: 'apex' };
const band: SectionCurve = { part: 'rail', name: 'band' };
const deckIds = DECK_CHOICES.map((c) => c.id);
const railIds = RAIL_CHOICES.map((c) => c.id);

/** The usual choices a starting board opens on (docs/design/feature-presets.md 14). */
const OPENS: Readonly<Record<string, readonly [deck: string, rails: string]>> = {
  Shortboard: ['medium', '60-40-hard'],
  'Mid length': ['flat', '50-50-hard'],
  'Mini Simmons': ['flat', '50-50-hard'],
  Longboard: ['flat', '50-50-hard'],
  Fish: ['medium', '60-40-hard'],
  Groveler: ['medium', '60-40-hard'],
};

describe('what a curve says at a cut', () => {
  it.each([
    ['a line of the deck', outer, 0.33, 0.52],
    ['a number of the rail', apex, 0.44, 0.3],
    ['one near the nose', band, 0.93, 2.4],
  ] as const)('is what %s was set to', (_, curve, at, value) => {
    const next = setSectionValue(board, curve, at, value, reader);
    expect(sectionValue(next, curve, at, reader)).toBeCloseTo(value, 9);
    // and is taken back just as exactly
    const back = setSectionValue(next, curve, at, sectionValue(board, curve, at, reader), reader);
    for (const t of [0, 0.2, 0.5, 1])
      expect(sectionValue(back, curve, t, reader)).toBeCloseTo(
        sectionValue(board, curve, t, reader),
        9,
      );
  });

  it('goes up as a whole from the middle of a line that says the same all along', () => {
    const next = setSectionValue(board, outer, 0.5, 0.5, reader);
    expect(next.deckLines[2]!.points.map((p) => p[1])).toEqual([
      expect.closeTo(0.5, 12),
      expect.closeTo(0.5, 12),
    ]);
    expect(next.deckLines[0]).toBe(board.deckLines[0]);
    expect(next.rail).toBe(board.rail);
  });

  it('moves one point alone where the board is cut at one', () => {
    const next = setSectionValue(board, apex, 0.5, 0.45, reader);
    expect(next.rail.apex.filter((p, i) => p[1] !== board.rail.apex[i]![1])).toEqual([[0.5, 0.45]]);
    expect(next.rail.band).toBe(board.rail.band);
  });

  it('is held to what a board may have, and the far point takes what the near one may not', () => {
    const high = setSectionValue(board, apex, 0.5, 7, reader);
    expect(high.rail.apex[2]).toEqual([0.5, RAIL_RANGE.apex.max]);
    const near = setSectionValue(board, outer, 0.1, 0.79, reader);
    expect(sectionValue(near, outer, 0.1, reader)).toBeCloseTo(0.79, 9);
    for (const [, v] of near.deckLines[2]!.points) expect(v).toBeLessThanOrEqual(0.8);
  });

  it('is the board itself where nothing changes', () => {
    const now = sectionValue(board, outer, 0.3, reader);
    expect(setSectionValue(board, outer, 0.3, now, reader)).toBe(board);
    expect(setSectionValue(board, outer, 0.3, NaN, reader)).toBe(board);
    expect(setSectionValue(board, outer, 1.2, 0.3, reader)).toBe(board);
  });
});

describe('a place of its own', () => {
  it('leaves the board as it is and makes an edit there local', () => {
    const next = addPlace(addPlace(board, 'deck', 0.4, reader), 'deck', 0.6, reader);
    expect(placesOf(next, 'deck')).toEqual([0.4, 0.6]);
    for (const line of [0, 1, 2])
      for (let i = 0; i <= 20; i++)
        expect(sectionValue(next, { part: 'deck', line }, i / 20, reader)).toBeCloseTo(
          sectionValue(board, { part: 'deck', line }, i / 20, reader),
          12,
        );
    const bent = setSectionValue(next, outer, 0.4, 0.5, reader);
    expect(bent.deckLines[2]!.points.filter((p, i) => p !== next.deckLines[2]!.points[i])).toEqual([
      [0.4, 0.5],
    ]);
  });

  it('is there once, on each of the rail’s curves, and can be taken away again', () => {
    expect(placesOf(board, 'rail')).toEqual([0.2, 0.5]);
    const next = addPlace(board, 'rail', 0.75, reader);
    expect(RAIL_NUMBERS.map((name) => next.rail[name].length)).toEqual([5, 5, 5, 5, 5]);
    expect(addPlace(next, 'rail', 0.7501, reader)).toBe(next);
    expect(removePlace(next, 'rail', 0.75)).toEqual(board);
    expect(removePlace(board, 'rail', 0)).toBe(board);
    expect(removePlace(board, 'rail', 0.75)).toBe(board);
    expect(addPlace(board, 'rail', 1, reader)).toBe(board);
  });
});

describe.each(STARTERS.map((s) => [s.name, s.board] as const))('the %s', (name, start) => {
  it('opens on usual choices', () => {
    const [deck, rails] = OPENS[name]!;
    expect(readDeck(start, reader)).toEqual({ id: deck, usual: true });
    expect(readRails(start, reader)).toEqual({ id: rails, usual: true });
  });

  it('reads as each choice made, and there and back is the same board', () => {
    for (const id of deckIds) {
      const next = setDeck(start, id);
      expect(readDeck(next, reader)).toEqual({ id, usual: true });
      expect(setDeck(next, id)).toBe(next);
      expect(setDeck(next, readDeck(start, reader).id)).toEqual(start);
    }
    for (const id of railIds) {
      const next = setRails(start, id);
      expect(readRails(next, reader)).toEqual({ id, usual: true });
      expect(setRails(next, id)).toBe(next);
      expect(setRails(next, readRails(start, reader).id!)).toEqual(start);
    }
  });

  it('keeps its deck and its rails when its sizes, its rocker or its tail change', () => {
    const edits: readonly ((b: CurvesBoard) => CurvesBoard)[] = [
      (b) => setThickness(b, 7, reader),
      (b) => setWidth(b, 55, reader),
      (b) => setLength(b, 200, reader),
      (b) => setEndRocker(b, 'nose', 12, reader),
      (b) => setTail(b, 'square', reader),
    ];
    for (const edit of edits) {
      const next = edit(start);
      expect(next).not.toBe(start);
      expect(next.deckLines).toBe(start.deckLines);
      expect(next.rail).toBe(start.rail);
      expect(next.edges).toBe(start.edges);
    }
  });

  it('builds with every deck and every rail, with an edge that is one', () => {
    for (const b of [
      ...deckIds.map((id) => setDeck(start, id)),
      ...railIds.map((id) => setRails(start, id)),
    ]) {
      const built = buildCurves(b);
      expect(built.ok ? built.value.report.cornerFlips : built.message).toBe(0);
    }
  });
});

describe('the hard edge under the tail', () => {
  const cm = (b: CurvesBoard): number[] => edgeOr(b).places.map((p) => p * b.length);

  it('goes soft and keeps where it fades, for when it is wanted again', () => {
    const soft = setEdgeHard(board, 0);
    expect(tailEdge(soft)).toEqual({ ...tailEdge(board), hard: 0 });
    expect(setEdgeHard(soft, 1)).toEqual(board);
    expect(setEdgeHard(board, 1)).toBe(board);
    expect(setEdgeHard(board, NaN)).toBe(board);
    expect(tailEdge(setEdgeHard(board, 3))!.hard).toBe(1);
    expect(setRails(soft, '60-40-hard')).toEqual(board);
  });

  it('is offered by the usual thruster’s front fins where a board has none', () => {
    const none = { ...board, edges: [] };
    const [start, full, fade, end] = cm(none);
    expect([start, full]).toEqual([0, 0]);
    expect(fade).toBeGreaterThan(36);
    expect(fade).toBeLessThan(44);
    expect(end! - fade!).toBeCloseTo(15, 9);
    expect(edgeOr(none).hard).toBe(0);
    expect(setEdgeHard(none, 1).edges).toHaveLength(1);
    expect(readRails(none, reader)).toEqual({ id: '60-40-soft', usual: false });
  });

  it('fades where its handles are put, and keeps room for the fade', () => {
    const [, , fade, end] = cm(board);
    expect(cm(moveEdge(board, 'fade', 30))[2]).toBeCloseTo(30, 9);
    expect(cm(moveEdge(board, 'fade', 30))[3]).toBeCloseTo(end!, 9);
    expect(cm(moveEdge(board, 'end', 90))[3]).toBeCloseTo(90, 9);
    expect(cm(moveEdge(board, 'fade', 200))[2]).toBeCloseTo(end! - 2, 9);
    expect(cm(moveEdge(board, 'end', 0))[3]).toBeCloseTo(fade! + 2, 9);
    expect(cm(moveEdge(board, 'fade', -5))[2]).toBe(0);
    expect(cm(moveEdge(board, 'end', 500))[3]).toBeCloseTo(board.length, 9);
    expect(moveEdge(board, 'end', NaN)).toBe(board);
    // wherever it fades it is still the usual rail, and another choice keeps it there
    const longer = moveEdge(board, 'end', 90);
    expect(readRails(longer, reader)).toEqual({ id: '60-40-hard', usual: true });
    expect(setRails(longer, 'boxy-hard').edges).toEqual(longer.edges);
    for (const b of [moveEdge(board, 'fade', 200), moveEdge(board, 'fade', -5)])
      expect(buildCurves(b).ok).toBe(true);
  });

  it('elsewhere is the shaper’s own: the rail keeps its name and is not the usual one', () => {
    const deck = { seam: 'deck', hard: 1, places: [0, 0, 0.2, 0.3] } as const;
    const own = { ...board, edges: [...board.edges, deck] };
    expect(readRails(own, reader)).toEqual({ id: '60-40-hard', usual: false });
    expect(setEdgeHard(own, 0.5).edges[1]).toBe(deck);
    expect(setRails(own, '60-40-hard')).toEqual(board);
  });
});

it('a deck with one more line reads as its choice by the lines that the choices have', () => {
  for (const id of deckIds) {
    const usual = setDeck(board, id);
    const near = {
      share: 0.25,
      points: usual.deckLines[0]!.points.map(([at]) => [at, 0] as const),
    };
    const more = { ...usual, deckLines: [near, ...usual.deckLines] };
    expect(readDeck(more, reader)).toEqual({ id, usual: false });
    expect(setDeck(more, id)).toEqual(usual);
  }
});

it('a shape of the shaper’s own reads as the nearest choice, and as not that one', () => {
  const more = setSectionValue(board, outer, 0.5, DECK_FALL.domed[2], reader);
  expect(readDeck(more, reader)).toEqual({ id: 'medium', usual: false });
  const down = setSectionValue(board, apex, 0.5, 0.24, reader);
  expect(readRails(down, reader)).toEqual({ id: 'down-hard', usual: false });
  expect(readRails(setEdgeHard(down, 0), reader)).toEqual({ id: null, usual: false });
  // a point the shaper added says nothing new by itself
  expect(readDeck(addPlace(board, 'deck', 0.4, reader), reader).usual).toBe(true);
  expect(RAIL_PLACES[2]).toBe(0.5);
});

it('the store puts each on the history under its own name', () => {
  const store = createCurvesStore({ name: 'Shortboard', board }, reader);
  const s = store.getState();
  s.chooseDeck('domed');
  s.chooseRails('50-50-soft');
  s.setSection(outer, 0.5, 0.5);
  s.addPlace('rail', 0.75);
  s.removePlace('rail', 0.75);
  s.setEdgeHard(1);
  s.moveEdge('end', 80);
  expect(store.getState().past.map((e) => e.label)).toEqual([
    'Deck: Domed',
    'Rails: 50/50, soft',
    'Deck shape',
    'Rails: add a place',
    'Rails: delete a place',
    'Hard edge',
    'Hard edge length',
  ]);
  for (let i = 0; i < 7; i++) s.undo();
  expect(store.getState().board).toBe(board);
  // a drag is one step, each move from the board it began with
  s.beginEdit();
  for (const v of [0.41, 0.45, 0.5]) s.setSection(outer, 0.3, v);
  s.endEdit();
  expect(store.getState().past).toHaveLength(1);
  expect(store.getState().board).toEqual(setSectionValue(board, outer, 0.3, 0.5, reader));
});
