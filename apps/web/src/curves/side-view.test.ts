// SPDX-License-Identifier: GPL-3.0-or-later
import type { CurvesBoard } from '@openshaper/board2/core';
import { fitToBounds, worldToScreen, zoomAt } from '@openshaper/render2d/viewport';
import { setBottom } from '@openshaper/store/curves';
import { describe, expect, it } from 'vitest';
import { readCurve, STARTERS } from './engine';
import { gridStep } from './paper';
import {
  combTeeth,
  isInner,
  lineAt,
  pointAt,
  pointValue,
  rockerIndex,
  sideBounds,
  deckOverRocker,
  thicknessAt,
} from './side-view';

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

  it('finds the line under the pointer and where along the board, and neither off it nor off the board', () => {
    const on = (x: number, y: number) => worldToScreen(vp, { x: x * board.length, y });
    const between = readCurve(board.rocker, board.length)(0.4);
    const hit = lineAt(board, vp, on(0.4, between), 12)!;
    expect(hit.curve).toBe('rocker');
    expect(hit.at).toBeCloseTo(0.4, 9);
    const deck = readCurve(board.deck, board.length)(0.4);
    expect(lineAt(board, vp, on(0.4, deck), 12)!.curve).toBe('deck');
    expect(lineAt(board, vp, on(0.4, deck + 10), 12)).toBeNull();
    expect(lineAt(board, vp, on(1.01, board.rocker.at(-1)![1]), 12)).toBeNull();
  });

  it('knows the rocker point under a deck point, and which can go', () => {
    expect(rockerIndex(board, { curve: 'deck', i: 3 })).toBe(3);
    const apart = {
      ...board,
      deck: board.deck.map(([at, z]) => [at === 0 ? 0 : at * 0.99, z] as const),
    };
    expect(rockerIndex(apart, { curve: 'deck', i: 3 })).toBeNull();
    expect(isInner(board, { curve: 'deck', i: 3 })).toBe(true);
    expect(isInner(board, { curve: 'rocker', i: 0 })).toBe(false);
    expect(isInner(apart, { curve: 'deck', i: 3 })).toBe(false);
  });

  it('draws the curvature: even teeth on a parabola, none on a straight line, on the outside of the bend', () => {
    // z = a (x - L/2)^2 / L: curvature 2a/L at the lowest place, exactly
    const a = 0.2;
    const { length } = board;
    const places = [0, 0.25, 0.5, 0.75, 1];
    const bowl = { ...board, rocker: places.map((t) => [t, a * length * (t - 0.5) ** 2] as const) };
    const teeth = combTeeth(bowl, 'rocker', vp).map(([p, q]) => (q.y - p.y) / vp.scale);
    const lowest = Math.max(...teeth);
    expect(lowest).toBeCloseTo(0.03 * length ** 2 * ((2 * a) / length), 3);
    // a level bowl: the tooth falls off as (1 + slope^2)^-2 and no more
    expect(teeth[0]! / lowest).toBeCloseTo((1 + a * a) ** -2, 3);
    const straight = { ...board, rocker: places.map((t) => [t, 3 * t] as const) };
    for (const [p, q] of combTeeth(straight, 'rocker', vp)) expect(q.y - p.y).toBeCloseTo(0, 6);
  });

  it('reads the rocker over the lowest point of the board, and the thickness', () => {
    expect(pointValue(board, { curve: 'rocker', i: 0 })).toBeCloseTo(6.31, 2);
    expect(pointValue(board, { curve: 'deck', i: 2 })).toBeCloseTo(6.17, 3);
    expect(thicknessAt(board, 0)).toBeCloseTo(board.deck[0]![1] - board.rocker[0]![1], 12);
  });

  it('reads a thickness as a calliper does: less by the hollow of a concave, and none of a vee', () => {
    const [flat, hollow, vee] = (['flat', 'single', 'vee'] as const).map((id) =>
      setBottom(board, id),
    ) as [CurvesBoard, CurvesBoard, CurvesBoard];
    expect(thicknessAt(hollow, 0.5)).toBeCloseTo(thicknessAt(flat, 0.5) - 0.3, 9);
    expect(deckOverRocker(hollow, 0.5)).toBe(deckOverRocker(flat, 0.5));
    expect(thicknessAt(vee, 0.15)).toBe(thicknessAt(flat, 0.15));
    const at = hollow.deck[2]![0];
    expect(pointValue(hollow, { curve: 'deck', i: 2 })).toBeCloseTo(thicknessAt(hollow, at), 12);
  });
});

describe('the paper', () => {
  it('has a grid of one, two or five of a power of ten, never closer than a finger', () => {
    for (let scale = 0.05; scale < 400; scale *= 1.07) {
      const step = gridStep(scale);
      expect(step * scale).toBeGreaterThanOrEqual(48);
      expect(step * scale).toBeLessThan(2.5 * 48 + 1e-9);
      expect([1, 2, 5]).toContain(
        Number((step / 10 ** Math.floor(Math.log10(step * 1.0001))).toFixed(6)),
      );
    }
  });
});
