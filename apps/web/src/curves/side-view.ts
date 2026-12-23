// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The side view of a board of curves, as pure functions: what is where, what a pointer is on, and the drawing. The two
 * lines are the engine's own (`engine.ts`), drawn through as many places as the screen can tell apart.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import {
  clear,
  defaultStyle,
  drawGrid,
  worldToScreen,
  type Bounds,
  type ScreenPoint,
  type Viewport,
} from '@openshaper/render2d';
import { fmtLen, type LengthUnit } from '../format';
import { lowestOf, readCurve } from './engine';

/** The curves the side view edits (docs/design/engine-requirements.md): along the stringer, and nothing across the board. */
export type SideCurve = 'rocker' | 'deck';

/** A point of a curve, the first at the tail. */
export interface SidePoint {
  readonly curve: SideCurve;
  readonly i: number;
}

export const samePoint = (a: SidePoint | null, b: SidePoint | null): boolean =>
  a?.curve === b?.curve && a?.i === b?.i;

const CURVES: readonly SideCurve[] = ['rocker', 'deck'];
/** The spacing of the places a line is drawn through, px. */
const EVERY = 2;
const DECK_COLOUR = '#C7D2E0';
const FILL = 'rgba(34,211,238,0.08)';

export function sideBounds({ length, rocker, deck }: CurvesBoard): Bounds {
  return {
    minX: 0,
    maxX: length,
    minY: Math.min(0, lowestOf(rocker, length)),
    maxY: Math.max(...rocker.map((p) => p[1]), ...deck.map((p) => p[1])),
  };
}

/** The point under `at`, within `reach` px; the nearer of two. */
export function pointAt(
  board: CurvesBoard,
  vp: Viewport,
  at: ScreenPoint,
  reach: number,
): SidePoint | null {
  const screen = (curve: SideCurve): ScreenPoint[] =>
    board[curve].map(([share, y]) => worldToScreen(vp, { x: share * board.length, y }));
  const on = { rocker: screen('rocker'), deck: screen('deck') };
  let found: SidePoint | null = null;
  let least = reach;
  for (const curve of CURVES)
    on[curve].forEach((p, i) => {
      const off = Math.hypot(p.x - at.x, p.y - at.y);
      if (off > least || (curve === 'deck' && hidden(p, on.rocker))) return;
      [found, least] = [{ curve, i }, off];
    });
  return found;
}

/** A deck point this near a rocker point, px, is not to be told from it: the rocker's is taken. Zoomed in, both can be. */
const TOGETHER = 9;
const hidden = (deck: ScreenPoint, rocker: readonly ScreenPoint[]): boolean =>
  rocker.some((p) => Math.hypot(p.x - deck.x, p.y - deck.y) < TOGETHER);

/** How thick the board is along the stringer at a place, cm. */
export function thicknessAt({ rocker, deck, length }: CurvesBoard, at: number): number {
  return readCurve(deck, length)(at) - readCurve(rocker, length)(at);
}

/** What a chosen point says of the board, cm: the rocker there over the board's lowest point, or its thickness there. */
export function pointValue(board: CurvesBoard, { curve, i }: SidePoint): number {
  const [at, height] = board[curve][i]!;
  return curve === 'rocker'
    ? height - lowestOf(board.rocker, board.length)
    : thicknessAt(board, at);
}

export interface SideScene {
  readonly board: CurvesBoard;
  readonly vp: Viewport;
  readonly width: number;
  readonly height: number;
  readonly chosen: SidePoint | null;
  readonly units: LengthUnit;
  /** The points are drawn: the board can be edited here. */
  readonly editable: boolean;
}

export function drawSideView(ctx: CanvasRenderingContext2D, s: SideScene): void {
  const { board, vp, width, height, chosen, units, editable } = s;
  const { length } = board;
  clear(ctx, width, height);
  drawGrid(ctx, vp, width, height);

  const steps = Math.max(2, Math.ceil((length * vp.scale) / EVERY));
  const line = (curve: SideCurve): ScreenPoint[] => {
    const read = readCurve(board[curve], length);
    return Array.from({ length: steps + 1 }, (_, k) =>
      worldToScreen(vp, { x: (k / steps) * length, y: read(k / steps) }),
    );
  };
  const trace = (points: readonly ScreenPoint[]): void =>
    points.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  const [rocker, deck] = [line('rocker'), line('deck')];
  ctx.beginPath();
  trace([...rocker, ...[...deck].reverse()]);
  ctx.closePath();
  ctx.fillStyle = FILL;
  ctx.fill();
  ctx.lineWidth = defaultStyle.curveWidth;
  for (const [points, colour] of [
    [deck, DECK_COLOUR],
    [rocker, defaultStyle.curve],
  ] as const) {
    ctx.beginPath();
    trace(points);
    ctx.strokeStyle = colour;
    ctx.stroke();
  }
  if (!editable) return;

  const places = board.rocker.map(([share, y]) => worldToScreen(vp, { x: share * length, y }));
  // the deck's first, so that a rocker point is over one it covers
  for (const curve of ['deck', 'rocker'] as const)
    board[curve].forEach(([share, y], i) => {
      const p = worldToScreen(vp, { x: share * length, y });
      const on = samePoint(chosen, { curve, i });
      if (curve === 'deck' && !on && hidden(p, places)) return;
      ctx.beginPath();
      ctx.arc(p.x, p.y, on ? 6 : 4.5, 0, 2 * Math.PI);
      ctx.fillStyle = on
        ? defaultStyle.pointSelected
        : curve === 'rocker'
          ? defaultStyle.curve
          : DECK_COLOUR;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#0A1424';
      ctx.stroke();
      if (!on) return;
      ctx.font = '12px system-ui, sans-serif';
      const value = fmtLen(pointValue(board, { curve, i }), units);
      const text = `${curve === 'rocker' ? 'Rocker' : 'Thickness'} ${value}`;
      const w = ctx.measureText(text).width;
      // beside the point, and inside the drawing at either end of the board
      const x = Math.min(width - w - 8, Math.max(8, p.x - w / 2));
      ctx.fillStyle = defaultStyle.pointSelected;
      ctx.fillText(text, x, curve === 'rocker' ? p.y + 22 : p.y - 13);
    });
}
