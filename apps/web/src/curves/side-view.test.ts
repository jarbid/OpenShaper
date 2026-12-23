// SPDX-License-Identifier: GPL-3.0-or-later
import { fitToBounds, worldToScreen, zoomAt } from '@openshaper/render2d';
import { describe, expect, it } from 'vitest';
import { STARTERS } from './engine';
import { pointAt, pointValue, sideBounds, thicknessAt } from './side-view';

const { board } = STARTERS[0]!;
const vp = fitToBounds(sideBounds(board), 900, 250, 36);
const screen = (curve: 'rocker' | 'deck', i: number, v = vp) =>
  worldToScreen(v, { x: board[curve][i]![0] * board.length, y: board[curve][i]![1] });

describe('the side view', () => {
  it('takes the point under the pointer, and nothing out of its reach', () => {
    expect(pointAt(board, vp, screen('rocker', 2), 12)).toEqual({ curve: 'rocker', i: 2 });
    expect(pointAt(board, vp, screen('deck', 2), 12)).toEqual({ curve: 'deck', i: 2 });
    const p = screen('rocker', 2);
    expect(pointAt(board, vp, { x: p.x + 13, y: p.y }, 12)).toBeNull();
  });

  it('takes the rocker’s point where the board is too thin to tell the two apart, and the deck’s zoomed in', () => {
    const nose = board.deck.length - 1;
    expect(pointAt(board, vp, screen('deck', nose), 12)).toEqual({ curve: 'rocker', i: nose });
    const near = zoomAt(vp, screen('deck', nose), 6);
    expect(pointAt(board, near, screen('deck', nose, near), 12)).toEqual({
      curve: 'deck',
      i: nose,
    });
  });

  it('reads the rocker over the lowest point of the board, and the thickness', () => {
    expect(pointValue(board, { curve: 'rocker', i: 0 })).toBeCloseTo(6.45, 1);
    expect(pointValue(board, { curve: 'deck', i: 2 })).toBeCloseTo(5.937, 3);
    expect(thicknessAt(board, 0)).toBeCloseTo(board.deck[0]![1] - board.rocker[0]![1], 12);
  });
});
