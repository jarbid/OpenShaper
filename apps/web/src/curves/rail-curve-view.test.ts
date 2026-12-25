// SPDX-License-Identifier: GPL-3.0-or-later
import { STARTERS } from '@openshaper/board2/starters';
import { createCurvesStore } from '@openshaper/store/curves';
import { describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../lengths';
import { movePoint, nudgePoint, placeOf, type RailPoint } from './board-points';
import { READER } from './engine';
import { nudgeStep } from './panel-parts';
import { scaleOf } from './rail-curve-view';

const board = STARTERS.find((s) => s.name === 'Shortboard')!.board;
const units = lengthUnitByKey('mm');

describe('a point of a rail number on its drawing', () => {
  it('is moved where the hand is, and no other curve with it', () => {
    const store = createCurvesStore({ name: 'A', board }, READER);
    const point: RailPoint = { curve: 'railNumber', name: 'hardness', i: 1 };
    const { x, y } = placeOf(board, point);
    movePoint(store.getState(), point, x, y * 1.1);
    const moved = store.getState().board;
    expect(moved.rail.hardness[1]![1]).toBeCloseTo(board.rail.hardness[1]![1] * 1.1, 12);
    expect(moved.outline).toBe(board.outline);
  });

  it('steps by its own value with an arrow key: a hundredth of a share, the unit’s step of a width', () => {
    for (const [name, step] of [
      ['apex', 0.01],
      ['band', nudgeStep(units, false)],
    ] as const) {
      const store = createCurvesStore({ name: 'A', board }, READER);
      nudgePoint(store.getState(), { curve: 'railNumber', name, i: 1 }, [0, 1], units, false);
      const [at, value] = store.getState().board.rail[name][1]!;
      expect(value - board.rail[name][1]![1]).toBeCloseTo(step, 12);
      expect(at).toBe(board.rail[name][1]![0]);
    }
  });

  it('has a scale in round lengths of the screen’s unit, or in quarters', () => {
    expect(scaleOf('band', units).map(([, text]) => text)).toHaveLength(6);
    expect(scaleOf('tuckShape', units).map(([v]) => v)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });
});
