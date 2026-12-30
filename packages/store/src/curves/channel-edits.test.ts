// SPDX-License-Identifier: GPL-3.0-or-later
import type { CurvesBoard } from '@openshaper/board2/core';
import { channelsOf, checkChannels } from '@openshaper/board2/core/channels';
import { lineWidthOf } from '@openshaper/board2/core/line-width';
import { planOf } from '@openshaper/board2/core/outline';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import { contourName, moveContourEnd, readBottom, setBottom, setRunsOff } from './bottom-edits';
import {
  channelPoints,
  channelsIn,
  channelWidths,
  moveChannelPoint,
  readChannels,
  readSet,
  setChannelCount,
  setChannelFlat,
  setChannelProfile,
  setChannels,
  setChannelWall,
} from './channel-edits';
import { createCurvesStore } from './curves-store';
import { reader } from './test-support/reader';

const board = STARTERS.find((s) => s.name === 'Shortboard')!.board;
const mid = STARTERS.find((s) => s.name === 'Mid length')!.board;
/** The engine's own reading of the set, which refuses one it cannot cut. */
const engine = (b: CurvesBoard) => {
  checkChannels(set(b), b.length);
  return channelsOf(b, lineWidthOf(planOf(b.outline, b.length).rails))!;
};
const set = (b: CurvesBoard) => channelsIn(b)!.set;
const at = (b: CurvesBoard) => channelsIn(b)!.i;

describe('the usual sets', () => {
  it.each(STARTERS.map((s) => [s.name, s.board] as const))(
    'are ones the engine takes on the %s, and are read as themselves',
    (_, on) => {
      for (const [id, each] of [
        ['four', 2],
        ['six', 3],
        ['eight', 4],
      ] as const) {
        const next = setChannels(on, id, reader);
        expect(set(next).each).toBe(each);
        expect(() => engine(next)).not.toThrow();
        expect(readChannels(next, reader)).toEqual({ id, usual: true });
      }
    },
  );

  it('begin 4 mm from the stringer and leave inside a squash’s corners', () => {
    const { fins: _, ...bare } = board;
    const next = setChannels(bare, 'four', reader);
    const [inner, outer, , backOuter] = channelPoints(next, at(next), reader);
    expect([inner!.out, outer!.out]).toEqual([expect.closeTo(0.4, 9), expect.closeTo(6, 9)]);
    expect(backOuter!.x).toBe(0);
    expect(backOuter!.out).toBeLessThan(
      reader.outline(board.outline, board.length).outAt(1 / board.length),
    );
    expect(channelWidths(next, at(next), reader)).toEqual({
      wide: expect.closeTo(2.4, 9),
      flat: expect.closeTo(0.8, 9),
    });
  });

  it('begin 3 mm off the box of a centre fin, all the way to the tail', () => {
    const next = setChannels(board, 'four', reader);
    const [inner, outer, back] = channelPoints(next, at(next), reader);
    // half of the FCS II box, 37.5 mm wide, and 3 mm
    const off = 3.75 / 2 + 0.3;
    expect([inner!.out, outer!.out, back!.out]).toEqual(
      [off, off + 5.6, off].map((cm) => expect.closeTo(cm, 9)),
    );
  });

  it('run straight back on a tail without corners, their points where the lines leave it', () => {
    const store = createCurvesStore({ name: 'Mid length', board: mid }, reader);
    store.getState().chooseTail('round');
    store.getState().chooseChannels('four');
    const made = store.getState().board;
    const [start, stop] = [set(made).front, set(made).back];
    expect(stop).toEqual(start);
    const outline = reader.outline(made.outline, made.length);
    const [, front, , outer] = channelPoints(made, at(made), reader);
    expect(outer!.x).toBeGreaterThan(0);
    expect(outer!.out).toBeCloseTo(outline.outAt(outer!.x / made.length), 2);
    // pulled there, the line passes through where the point was put, and the record has its place at the tail
    const pulled = moveChannelPoint(
      made,
      at(made),
      'back',
      'outer',
      outer!.stored(outer!.out - 0.5),
      reader,
    );
    const line = readSet(pulled, set(pulled), reader).lines!.lines.at(-1)!;
    expect(reader.outAt(line, outer!.x)).toBeCloseTo(front!.out - 0.5, 9);
  });

  it('follow the fins and the width in the same step, unless changed by hand', () => {
    const store = createCurvesStore({ name: '', board }, reader);
    const state = () => store.getState();
    const usual = () => readChannels(state().board, reader).usual;
    state().chooseChannels('eight');
    const chosen = state().board;
    for (const change of [
      // a single fin's long box is the same in every system
      () => state().chooseFinSystem('fcs-x2'),
      () => state().chooseFins('single'),
      () => state().setWidth(52),
      () => state().resize({ length: 200, width: 55, thickness: 6.5 }),
    ]) {
      const was = set(state().board);
      change();
      expect(set(state().board)).not.toEqual(was);
      expect(usual()).toBe(true);
    }
    for (let i = 0; i < 4; i++) state().undo();
    expect(state().board).toBe(chosen);
    state().moveChannelPoint(at(chosen), 'front', 'outer', 9);
    const own = set(state().board);
    state().chooseFins('single');
    expect(set(state().board)).toBe(own);
  });

  it('go with a concave, which keeps them, and none takes them out', () => {
    const next = setChannels(setBottom(board, 'single'), 'four', reader);
    expect(readBottom(next, reader).id).toBe('single');
    const vee = setBottom(next, 'vee');
    expect(vee.contours!.map(contourName)).toEqual(['Vee', 'Channels']);
    expect(set(vee)).toBe(set(next));
    expect(setChannels(next, 'none', reader).contours).toHaveLength(1);
    expect(setChannels(board, 'none', reader)).toBe(board);
  });
});

describe('a set under a hand', () => {
  const four = setChannels(board, 'four', reader);

  it('holds a pulled point where the channels are still wide enough', () => {
    for (const [end, side, out] of [
      ['front', 'inner', -5],
      ['front', 'outer', 0],
      ['back', 'inner', 50],
      ['back', 'outer', 0],
    ] as const)
      expect(() => engine(moveChannelPoint(four, at(four), end, side, out, reader))).not.toThrow();
    const wider = moveChannelPoint(four, at(four), 'front', 'outer', 8, reader);
    expect(channelPoints(wider, at(wider), reader)[1]!.out).toBeCloseTo(8, 9);
  });

  it('keeps its lines for another count and another flat, and its walls within a channel', () => {
    const many = setChannelCount(four, at(four), 4, reader);
    expect(set(many).each).toBe(4);
    expect(() => engine(many)).not.toThrow();
    const none = setChannelFlat(four, at(four), 0, reader);
    expect(set(none).land).toBe(0);
    expect(set(none).front).toEqual(set(four).front);
    for (const cm of [0.05, 0.2, 1.5, 99]) {
      const next = setChannelFlat(four, at(four), cm, reader);
      expect(() => engine(next)).not.toThrow();
      expect([set(next).front, set(next).back]).toEqual([set(four).front, set(four).back]);
    }
    // lines pulled together leave no room for a flat: they stay, and so does the set
    const tight = moveChannelPoint(none, at(none), 'front', 'outer', 0, reader);
    expect(setChannelFlat(tight, at(tight), 0.2, reader)).toBe(tight);
    const flat = setChannelProfile(
      setChannelWall(four, at(four), 0.8, reader),
      at(four),
      'flat',
      reader,
    );
    expect(set(flat).wall).toBeCloseTo(0.45, 9);
    expect(() => engine(flat)).not.toThrow();
  });

  it('keeps each set’s side, and says in the engine’s words why widths do not do', () => {
    const two = {
      ...four,
      contours: (['left', 'right'] as const).map((side) => ({ ...set(four), side })),
    };
    const six = setChannels(two, 'six', reader);
    expect(six.contours!.map((c) => c.kind === 'channels' && [c.each, c.side])).toEqual([
      [3, 'left'],
      [3, 'right'],
    ]);
    const one = setChannelCount(two, 1, 4, reader);
    expect(one.contours![0]).toBe(two.contours[0]);
    expect(one.contours![1]).toMatchObject({ each: 4, side: 'right' });
    const thin = { ...set(four), front: [0.02, 0.03] as const };
    expect(readSet(four, thin, reader).refused).toMatch(/channel/i);
    expect(channelPoints({ ...four, contours: [thin] }, 0, reader)).toEqual([]);
  });

  it('that fades out ends in front of a notch', () => {
    const fish = STARTERS.find((s) => s.name === 'Fish')!.board;
    const on = setChannels(fish, 'four', reader);
    const faded = setRunsOff(on, at(on), false);
    expect(set(faded).places[0]).toBeGreaterThan(fish.outline.points[0]!.at);
  });

  it('takes its ends as every contour does', () => {
    const later = moveContourEnd(four, channelsIn(four)!.i, 'nose', 80);
    expect(set(later).places[3] * board.length).toBeCloseTo(80, 9);
    expect(set(later).places[1]).toBe(0);
  });
});

it('says why a tail cannot be had where the channels cannot follow it, and leaves the board', () => {
  const why = 'The corner 5.4 cm from the tail is all but straight.';
  // the engine has no width to lay channels by on an outline it refuses
  const width: typeof reader.width = (outline, length) => {
    if (outline !== board.outline) throw Object.assign(new Error(why), { name: 'Refused' });
    return reader.width(outline, length);
  };
  const s = createCurvesStore({ name: 'Test', board }, { ...reader, width });
  s.getState().chooseChannels('four');
  const was = s.getState().board;
  s.getState().chooseTail('round');
  expect([s.getState().refusal, s.getState().board]).toEqual([why, was]);
  s.getState().undo();
  expect(s.getState().board).toBe(board);
});
