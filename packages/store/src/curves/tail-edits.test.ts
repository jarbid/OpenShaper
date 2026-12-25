// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type CurvesBoard } from '@openshaper/board2/core';
import { readOutline } from '@openshaper/board2/core/outline-reader';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import {
  createCurvesStore,
  END_WIDTH,
  endWidth,
  FROM_END,
  moveOutlinePoint,
  railBends,
  readTail,
  setCorner,
  setEndWidth,
  setLength,
  setTail,
  setWidth,
  spoiltTails,
  TAIL_CHOICES,
  type TailPresetId,
} from './index';
import { reader } from './test-support/reader';

const named = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;
const board = named('Shortboard');
// the usual tails: a cut of one's own is laid into the tail that is there, and has its own tests
const ids = TAIL_CHOICES.map((c) => c.id).filter((id) => id !== 'own');
/** Every starting board opens on one of these. */
const WIDTHS = ['narrow', 'medium', 'wide', 'extraWide'] as const;

/** How far apart two boards of one length are at most, in how far out the rail is, from a share of the length on. */
function apart(a: CurvesBoard, b: CurvesBoard, from = 0): number {
  const [p, q] = [a, b].map((x) => readOutline(x.outline, x.length));
  const at = Array.from({ length: 200 }, (_, i) => from + ((1 - from) * (i + 0.5)) / 200);
  return Math.max(...at.map((s) => Math.abs(p!.outAt(s) - q!.outAt(s))));
}
/** The corner the rail starts at. */
const tip = (b: CurvesBoard) => b.outline.points.find((p, i) => i > 0 && p.corner)!;

it.each([
  ['Shortboard', 'squash'],
  ['Mid length', 'rounded-pin'],
  ['Mini Simmons', 'squash'],
  ['Longboard', 'squash'],
  ['Fish', 'fish'],
  ['Groveler', 'squash'],
] as const)('the %s opens on a usual %s', (name, id) => {
  expect(readTail(named(name), reader)).toEqual({ id, usual: true });
});

describe.each(STARTERS.map((s) => [s.name, s.board] as const))('the tails of the %s', (_, own) => {
  it.each(WIDTHS)('fit its rail, at every usual tail width: %s', (width) => {
    const was = setEndWidth(own, 'tail', END_WIDTH[width], reader);
    const offered = ids.filter((id) => !spoiltTails(was, reader).includes(id));
    for (const id of offered) {
      const next = setTail(was, id, reader);
      const r = buildCurves(next);
      expect(r.ok, r.ok ? '' : `${id}: ${r.message}`).toBe(true);
      const { bump, least } = railBends(next, reader);
      expect(least).toBeGreaterThan(0);
      expect(bump).toBeLessThan(1e-3);
      expect(readTail(next, reader)).toEqual({ id, usual: true });
      // the board keeps its width a foot from the tail, and its rail ahead of that to a millimetre
      expect(endWidth(next, 'tail', reader)).toBeCloseTo(endWidth(was, 'tail', reader), 3);
      expect(apart(next, was, FROM_END / was.length)).toBeLessThan(0.1);
      // chosen again it is the same board, and after all the others the same shape
      expect(setTail(next, id, reader)).toBe(next);
      const round = [...offered, id].reduce((b, to) => setTail(b, to, reader), next);
      expect(apart(round, next)).toBeLessThan(1e-3);
    }
  });
});

it('a cut tail is the rail carried on, whatever is cut into it', () => {
  const outs = (['squash', 'square', 'swallow', 'fish'] as const).map(
    (id) => tip(setTail(named('Fish'), id, reader)).out,
  );
  for (const out of outs) expect(out).toBeCloseTo(outs[0]!, 1);
  // a rail that is a circle carries on as that circle
  const R = 200;
  const length = 200;
  const circle = (x: number): number => Math.sqrt(R * R - (x - 100) ** 2) - (R - 30);
  const at = [0.22, 0.29, 0.36, 0.5, 0.65, 0.8, 0.95];
  const arc: CurvesBoard = {
    ...board,
    length,
    outline: {
      parts: ['tail', 'rail', 'nose'],
      points: [
        { at: 0, out: 0 },
        { at: 0, out: circle(0), corner: 1 },
        { at: FROM_END / length, out: circle(FROM_END) },
        ...at.map((s) => ({ at: s, out: circle(s * length) })),
        { at: 1, out: circle(length), corner: 1 },
        { at: 1, out: 0 },
      ],
    },
  };
  expect(circle(0)).toBeGreaterThan(3);
  expect(tip(setTail(arc, 'square', reader)).out).toBeCloseTo(circle(0), 1);
});

it('a pin comes to a point and a round tail crosses square, each with a bend that only grows', () => {
  const narrow = setEndWidth(board, 'tail', END_WIDTH.narrow, reader);
  const ends = (['round', 'rounded-pin', 'pin'] as const).map((id) => {
    const bends = readOutline(setTail(narrow, id, reader).outline, narrow.length)
      .bends(0.5)
      .at(-1)!;
    const { nx, ny } = bends.at(-1)!;
    // the angle from the stringer to the side of the board at its tip
    return (Math.atan2(-nx, ny) * 180) / Math.PI;
  });
  expect(ends[0]).toBeCloseTo(90, 3);
  expect(ends[1]).toBeCloseTo(90, 3);
  // a little over a right angle from side to side, as the one that was measured
  expect(2 * ends[2]!).toBeGreaterThan(90);
  expect(2 * ends[2]!).toBeLessThan(105);
  const half = (id: TailPresetId): number => {
    const next = setTail(narrow, id, reader);
    return readOutline(next.outline, next.length).outAt(FROM_END / 2 / next.length);
  };
  expect(half('round')).toBeGreaterThan(half('rounded-pin'));
  expect(half('rounded-pin')).toBeGreaterThan(half('pin'));
});

it('a tail too wide to come to a point is not offered as a pin', () => {
  const wide = setEndWidth(board, 'tail', END_WIDTH.wide, reader);
  expect(spoiltTails(wide, reader)).toEqual(['rounded-pin', 'pin']);
  expect(setTail(wide, 'pin', reader)).toBe(wide);
  expect(spoiltTails(board, reader)).toEqual([]);
});

it('a fish stays cut half as deep as its tips are apart, and a size typed back is the board it was', () => {
  const fish = named('Fish');
  const deep = (b: CurvesBoard): number => b.outline.points[0]!.at * b.length;
  const sizes: ((b: CurvesBoard, back: boolean) => CurvesBoard)[] = [
    (b, back) => setLength(b, back ? fish.length : 190, reader),
    (b, back) => setWidth(b, back ? 53.34 : 48, reader),
    (b, back) => setEndWidth(b, 'tail', back ? 0.8 : 0.7, reader),
  ];
  for (const size of sizes) {
    const next = size(fish, false);
    expect(next).not.toBe(fish);
    expect(deep(next) / tip(next).out).toBeCloseTo(deep(fish) / tip(fish).out, 6);
    expect(apart(size(next, true), fish)).toBeLessThan(0.02);
  }
});

it('tells a tail that was changed by hand from a usual one, and one that is none of them', () => {
  // corners between a square's and a squash's
  expect(readTail(setCorner(board, 1, 2), reader)).toEqual({ id: 'squash', usual: false });
  expect(readTail(setCorner(board, 1, 0.6), reader)).toEqual({ id: 'square', usual: true });
  // a tail once chosen holds the rail at its foot: a corner pulled out is seen, and the choice puts it back
  const chosen = setTail(board, 'squash', reader);
  const pulled = moveOutlinePoint(chosen, 1, [0, tip(chosen).out + 3]);
  expect(readTail(pulled, reader)).toEqual({ id: 'squash', usual: false });
  expect(tip(setTail(pulled, 'squash', reader)).out).toBeCloseTo(tip(chosen).out, 2);
  // one that was only drawn does not (core-design.md 5, "The tail": known failure modes)
  expect(readTail(moveOutlinePoint(board, 1, [0, 10]), reader).usual).toBe(true);
  // a deeper cut is a deep swallow, and then a fish
  const swallow = setTail(board, 'swallow', reader);
  const cut = (at: number) => readTail(moveOutlinePoint(swallow, 0, [at, 0]), reader);
  expect(cut(0.021)).toEqual({ id: 'swallow', usual: true });
  expect(cut(0.027)).toEqual({ id: 'swallow', usual: false });
  expect(cut(0.04).id).toBe('fish');
  const [first, second, ...rest] = board.outline.points;
  const wing: CurvesBoard = {
    ...board,
    outline: {
      parts: ['tail', 'tail', 'rail', 'nose'],
      points: [first!, second!, { at: 0.05, out: 9, corner: 0.5 }, ...rest],
    },
  };
  expect(readTail(wing, reader)).toEqual({ id: null, usual: false });
});

it('is one step of the store, named after the choice', () => {
  const store = createCurvesStore({ name: 'Shortboard', board }, reader);
  store.getState().chooseTail('squash');
  store.getState().chooseTail('round');
  expect(store.getState().past.map((e) => e.label)).toEqual(['Tail: Squash', 'Tail: Round']);
  store.getState().chooseTail('round');
  expect(store.getState().past).toHaveLength(2);
  store.getState().undo();
  store.getState().undo();
  expect(store.getState().board).toBe(board);
});

describe.each(STARTERS.map((s) => [s.name, s.board] as const))('a bat tail on the %s', (_, own) => {
  it('builds, reads back, and gives way to another tail without a trace', () => {
    const bat = setTail(own, 'bat', reader);
    const r = buildCurves(bat);
    expect(r.ok, r.ok ? '' : r.message).toBe(true);
    expect(readTail(bat, reader)).toEqual({ id: 'bat', usual: true });
    const straight = setTail(own, 'squash', reader);
    expect(apart(setTail(bat, 'round', reader), setTail(straight, 'round', reader))).toBeLessThan(
      0.1,
    );
  });
});

describe.each(STARTERS.map((s) => [s.name, s.board] as const))(
  'a cut of one’s own on the %s',
  (_, own) => {
    it('is laid into any tail, with the edge of a cut, and stays as it is on a tail that has one', () => {
      for (const id of ['squash', 'round', 'pin', 'diamond'] as const) {
        const was = setTail(own, id, reader);
        if (was === own && readTail(own, reader).id !== id) continue;
        const next = setTail(was, 'own', reader);
        const r = buildCurves(next);
        expect(r.ok, r.ok ? '' : `${id}: ${r.message}`).toBe(true);
        expect(readTail(next, reader)).toEqual({ id: 'own', usual: true });
        expect(next.notch).toBeDefined();
        expect(setTail(next, 'own', reader)).toBe(next);
      }
      const swallow = setTail(own, 'swallow', reader);
      expect(setTail(swallow, 'own', reader)).toBe(swallow);
    });

    it('has its tip pulled along the outline, what lies behind it cut away', () => {
      const cut = setTail(setTail(own, 'square', reader), 'own', reader);
      const tip = cut.outline.points[2]!;
      const pulled = moveOutlinePoint(cut, 2, [4 / cut.length, tip.out + 3], reader);
      expect(pulled.length).toBeCloseTo(cut.length - 4, 8);
      const now = pulled.outline.points[2]!;
      expect(now.at).toBe(0);
      // where the outline was, however the pointer strayed
      expect(now.out).toBeCloseTo(readOutline(cut.outline, cut.length).outAt(4 / cut.length), 6);
      expect(pulled.outline.points[0]!.at * pulled.length).toBeCloseTo(
        cut.outline.points[0]!.at * cut.length,
        8,
      );
      expect(buildCurves(pulled).ok).toBe(true);
      const back = moveOutlinePoint(pulled, 2, [-4 / pulled.length, 0], reader);
      expect(back.length).toBeCloseTo(cut.length, 8);
      expect(Math.abs(back.outline.points[2]!.out - tip.out)).toBeLessThan(0.3);
    });
  },
);
