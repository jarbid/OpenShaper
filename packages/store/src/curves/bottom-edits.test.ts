// SPDX-License-Identifier: GPL-3.0-or-later
import { buildCurves, type Contour, type CurvesBoard } from '@openshaper/board2/core';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import {
  addContour,
  BOTTOM_CHOICES,
  contourDepth,
  contourAt,
  contourName,
  contoursIn,
  createCurvesStore,
  middleThickness,
  moveContour,
  moveContourEnd,
  readBottom,
  removeContour,
  runsOff,
  setBottom,
  setContourDepth,
  setContourSize,
  setLength,
  setRunsOff,
  setSectionValue,
  setThickness,
  USUAL_BOTTOMS,
} from './index';
import { reader } from './test-support/reader';

const board = setBottom(STARTERS[0]!.board, 'flat');
const ids = BOTTOM_CHOICES.map((c) => c.id);
const single = setBottom(board, 'single');
const first = (b: CurvesBoard): Contour => contoursIn(b)[0]!;
const placesCm = (b: CurvesBoard, i = 0) =>
  contoursIn(b)[i]!.places.map((p) => Math.round(p * b.length * 100) / 100);
const built = (b: CurvesBoard) => {
  const r = buildCurves(b);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

describe('a usual bottom', () => {
  it('is what the board then reads as, at its usual numbers, and twice is no change', () => {
    for (const { board: from } of STARTERS)
      for (const id of ids) {
        const next = setBottom(from, id);
        expect(readBottom(next, reader)).toEqual({ id, usual: true });
        expect(setBottom(next, id)).toBe(next);
      }
  });

  it('leaves nothing of the one before it, and Flat no trace', () => {
    for (const id of ids) expect(setBottom(setBottom(board, id), 'flat')).toEqual(board);
    const belly = setSectionValue(board, { part: 'bottom', line: 1 }, 0.5, 0.4, reader);
    expect(readBottom(belly, reader)).toEqual({ id: null, usual: false });
    expect(setBottom(belly, 'flat')).toEqual(board);
    expect(setBottom(belly, 'vee').bottomLines).toEqual(board.bottomLines);
  });

  it('has the last of its contours that is at a place, or none', () => {
    const both = setBottom(board, 'single-double');
    const [one, two] = contoursIn(both).map((c) => c.places);
    expect(contourAt(both, two![3] - 0.01)).toBe(1);
    expect(contourAt(both, (two![3] + one![3]) / 2)).toBe(0);
    expect([contourAt(both, 1), contourAt(board, 0.5)]).toEqual([-1, -1]);
  });

  it('is still itself at other numbers, and says so', () => {
    const deeper = setContourDepth(single, 0, 0.5, reader);
    expect(readBottom(deeper, reader)).toEqual({ id: 'single', usual: false });
    const faded = setRunsOff(single, 0, false);
    expect(readBottom(faded, reader)).toEqual({ id: 'single', usual: false });
    // one of no depth is not there
    const both = addContour(single, 'vee');
    expect(readBottom(both, reader).id).toBe('single-vee');
    const gone = setContourDepth(both, 1, 0, reader);
    expect(readBottom(gone, reader)).toEqual({ id: 'single', usual: false });
    // a single pulled under the nose is no single, and two of them are none of the choices
    const nose = moveContourEnd(moveContourEnd(single, 0, 'nose', 175), 0, 'tail', 110);
    expect(contourName(first(nose))).toBe('Nose concave');
    expect(readBottom(nose, reader)).toEqual({ id: null, usual: false });
    expect(readBottom(addContour(single, 'concave'), reader).id).toBeNull();
  });
});

describe('the depth of a contour', () => {
  it('is what was asked for at its deepest, and the rest keeps its share of it', () => {
    const law: Contour = {
      ...(first(single) as Extract<Contour, { kind: 'concave' }>),
      depth: [
        [0, 0.1],
        [0.4, 0.4],
        [1, 0.2],
      ],
    };
    const at = { ...single, contours: [law] };
    // the curve is deepest a little past its middle point
    const was = contourDepth(law, board.length, reader);
    expect(was).toBeGreaterThan(0.4);
    expect(was).toBeLessThan(0.45);
    const next = setContourDepth(at, 0, 0.6, reader);
    expect(contourDepth(first(next), board.length, reader)).toBeCloseTo(0.6, 9);
    first(next).depth.forEach(([place, d], k) => {
      expect(place).toBe(law.depth[k]![0]);
      expect(d / law.depth[k]![1]).toBeCloseTo(0.6 / was, 9);
    });
  });

  it('is an even one after none, and no deeper than a board is made', () => {
    const none = setContourDepth(single, 0, 0, reader);
    expect(first(none).depth.map((p) => p[1])).toEqual([0, 0]);
    expect(first(setContourDepth(none, 0, 0.25, reader)).depth.map((p) => p[1])).toEqual([
      0.25, 0.25,
    ]);
    expect(contourDepth(first(setContourDepth(single, 0, 50, reader)), 180, reader)).toBe(2);
    expect(setContourDepth(single, 0, NaN, reader)).toBe(single);
    expect(setContourDepth(single, 1, 0.5, reader)).toBe(single);
    expect(setContourDepth(single, 0, 0.3, reader)).toBe(single);
  });
});

describe('where a contour is', () => {
  const { length } = board;

  it('goes by its ends, which take their fades along', () => {
    const vee = setBottom(board, 'vee');
    const [start, full, fade, end] = placesCm(vee);
    const back = moveContourEnd(vee, 0, 'tail', start! + 6);
    expect(placesCm(back)).toEqual([start! + 6, full! + 6, fade, end]);
    const on = moveContourEnd(vee, 0, 'nose', end! + 20);
    expect(placesCm(on)).toEqual([start, full, fade! + 20, end! + 20]);
    // no room left: the fade gives way, down to what a hand can make
    const tight = placesCm(moveContourEnd(vee, 0, 'nose', 0));
    expect(tight).toEqual([start, full, full, expect.closeTo(full! + 10, 1)]);
    const late = placesCm(moveContourEnd(vee, 0, 'tail', length));
    expect(late).toEqual([expect.closeTo(fade! - 10, 1), fade, fade, end]);
    expect(placesCm(moveContourEnd(vee, 0, 'nose', 2 * length))[3]).toBeCloseTo(length, 2);
  });

  it('runs off the tail when it is pulled there, and fades out when it is pulled in again', () => {
    const vee = setBottom(board, 'vee');
    const off = moveContourEnd(vee, 0, 'tail', 1);
    expect(first(off).places.slice(0, 2)).toEqual([0, 0]);
    expect(runsOff(first(off))).toBe(true);
    const back = moveContourEnd(off, 0, 'tail', 8);
    expect(runsOff(first(back))).toBe(false);
    expect(placesCm(back)[0]).toBeCloseTo(8, 6);
    expect(setRunsOff(off, 0, true)).toBe(off);
    expect(first(setRunsOff(vee, 0, true)).places.slice(2)).toEqual(first(vee).places.slice(2));
    expect(setRunsOff(setRunsOff(vee, 0, true), 0, false)).toEqual(vee);
    // one that is short gets the room to fade
    const short = moveContourEnd(off, 0, 'nose', 0);
    expect(placesCm(short)).toEqual([0, 0, 0, 10]);
    expect(moveContourEnd(short, 0, 'tail', 8)).toBe(short);
    built(setRunsOff(short, 0, false));
  });

  it('goes by each of its four places, held between the others', () => {
    const vee = setBottom(board, 'vee');
    const [start, full, fade, end] = placesCm(vee);
    expect(placesCm(moveContour(vee, 0, 'full', 30))).toEqual([start, 30, fade, end]);
    expect(placesCm(moveContour(vee, 0, 'full', 300))).toEqual([start, fade, fade, end]);
    expect(placesCm(moveContour(vee, 0, 'full', 0))[1]).toBeCloseTo(start! + 10, 1);
    expect(placesCm(moveContour(vee, 0, 'start', -5))).toEqual([0, full, fade, end]);
    expect(placesCm(moveContour(vee, 0, 'end', 0))[3]).toBeCloseTo(fade! + 10, 1);
    // off the tail it has neither of the first two
    expect(moveContour(single, 0, 'start', 20)).toBe(single);
    expect(moveContour(single, 0, 'full', 20)).toBe(single);
    expect(moveContour(vee, 0, 'end', NaN)).toBe(vee);
  });

  it('can be built however short a hand makes it, with room for a board half as long', () => {
    const vee = setBottom(board, 'vee');
    for (const b of [
      moveContourEnd(vee, 0, 'nose', 0),
      moveContourEnd(vee, 0, 'tail', length),
      moveContour(moveContour(vee, 0, 'full', 0), 0, 'fade', 300),
    ]) {
      built(b);
      const [start, full, fade, end] = placesCm(setLength(b, length / 2, reader));
      // the least the engine takes
      for (const over of [full! - start!, end! - fade!]) expect(over).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('how wide a contour is', () => {
  it('is held to what the engine draws smoothly', () => {
    expect(first(setContourSize(single, 0, 'out', 0.1))).toMatchObject({ out: 0.25 });
    expect(first(setContourSize(single, 0, 'out', 7))).toMatchObject({ out: 1 });
    expect(setContourSize(single, 0, 'keel', 0.4)).toBe(single);
    const two = setBottom(board, 'single-double');
    expect(contoursIn(setContourSize(two, 1, 'from', 0.9))[1]).toMatchObject({ from: 0.5 });
    expect(contoursIn(setContourSize(two, 1, 'to', 0))[1]).toMatchObject({ to: 0.3 });
    expect(first(setContourSize(setBottom(board, 'vee'), 0, 'keel', 0))).toMatchObject({
      keel: 0.05,
    });
  });
});

it('has one more contour or one less, and no list when there is none', () => {
  const one = addContour(board, 'double');
  expect(contoursIn(one).map(contourName)).toEqual(['Double concave']);
  expect(removeContour(one, 0)).toEqual(board);
  expect('contours' in removeContour(one, 0)).toBe(false);
  expect(removeContour(one, 1)).toBe(one);
  for (const kind of ['concave', 'double', 'vee'] as const)
    expect(contoursIn(addContour(single, kind))[1]).toEqual(
      {
        concave: USUAL_BOTTOMS.single[0],
        double: USUAL_BOTTOMS['single-double'][1],
        vee: USUAL_BOTTOMS.vee[0],
      }[kind],
    );
});

it('is as thick as a calliper reads it, hollow or not', () => {
  const was = middleThickness(board, reader);
  expect(middleThickness(single, reader)).toBeCloseTo(was - 0.3, 6);
  const next = setThickness(single, 6.5, reader);
  expect(middleThickness(next, reader)).toBeCloseTo(6.5, 9);
  expect(contoursIn(next)).toBe(contoursIn(single));
  expect(middleThickness(setThickness(board, 6.5, reader), reader)).toBeCloseTo(6.5, 9);
});

describe('in the store', () => {
  const open = () => createCurvesStore({ name: 'Shortboard', board }, reader);

  it('is a step to undo by the name a shaper gives it', () => {
    const store = open();
    const s = () => store.getState();
    s().chooseBottom('single');
    s().setContourDepth(0, 0.5);
    s().setRunsOff(0, false);
    s().removeContour(0);
    expect(s().past.map((p) => p.label)).toEqual([
      'Bottom: Single concave',
      'Concave: depth',
      'Concave: fades out',
      'Concave: delete',
    ]);
    s().setContourDepth(0, 0.5);
    expect(s().past).toHaveLength(4);
    for (let i = 0; i < 4; i++) s().undo();
    expect(s().board).toBe(board);
  });

  it('takes back what an edit just made, and nothing that was opened, undone or done again', () => {
    const store = open();
    const s = () => store.getState();
    s().takeBack(board, 'thin');
    expect(s().refusal).toBeNull();
    s().chooseBottom('vee');
    const thin = s().board;
    s().undo();
    s().redo();
    s().takeBack(thin, 'thin');
    expect(s().board).toBe(thin);
    s().setContourDepth(0, 1);
    const thinner = s().board;
    s().takeBack(thin, 'an answer that comes late');
    expect(s().board).toBe(thinner);
    s().takeBack(thinner, 'thin');
    expect(s().board).toBe(thin);
    expect(s().refusal).toBe('thin');
    s().open('Other', single);
    s().takeBack(single, 'thin');
    expect(s().board).toBe(single);
  });
});
