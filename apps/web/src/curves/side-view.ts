// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The side view of a board of curves, as pure functions: what is where, what a pointer is on, and the drawing. The two
 * lines are the engine's own (`engine.ts`), drawn through as many places as the screen can tell apart.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import {
  screenToWorld,
  worldToScreen,
  type Bounds,
  type ScreenPoint,
  type Viewport,
} from '@openshaper/render2d/viewport';
import { fmtLen, type LengthUnit } from '../lengths';
import { bendCurve, lowestOf, readCurve, READER } from './engine';
import {
  INK,
  TOOTH,
  drawComb,
  drawGhost,
  drawHandle,
  drawNote,
  drawPaper,
  trace,
  type Tooth,
  type Underlay,
} from './paper';

/** The curves the side view edits (docs/design/engine-requirements.md): along the stringer, and nothing across the board. */
export type SideCurve = 'rocker' | 'deck';

/** A point of a curve, the first at the tail. */
export interface SidePoint {
  readonly curve: SideCurve;
  readonly i: number;
}

/** The rocker's point a chosen point stands on: itself, or the one under a deck point; null where there is none. */
export function rockerIndex(board: CurvesBoard, { curve, i }: SidePoint): number | null {
  if (curve === 'rocker') return i;
  const k = board.rocker.findIndex((p) => p[0] === board.deck[i]?.[0]);
  return k < 0 ? null : k;
}

/** Whether a point can go: it is over a rocker point that is not an end of the board. */
export function isInner(board: CurvesBoard, point: SidePoint): boolean {
  const k = rockerIndex(board, point);
  return k !== null && k > 0 && k < board.rocker.length - 1;
}

const CURVES: readonly SideCurve[] = ['rocker', 'deck'];
/** The spacing of the places a line is drawn through, px. */
const EVERY = 2;

/** A line along a board of this length, `height` at a share of it, through as many places as the screen tells apart. */
export function lineAlong(
  height: (share: number) => number,
  length: number,
  vp: Viewport,
): ScreenPoint[] {
  const steps = Math.max(2, Math.ceil((length * vp.scale) / EVERY));
  return Array.from({ length: steps + 1 }, (_, k) =>
    worldToScreen(vp, { x: (k / steps) * length, y: height(k / steps) }),
  );
}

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

/** Where along the board, 0 to 1, a pointer on one of the two lines is, and which; null within `reach` px of neither. */
export function lineAt(
  board: CurvesBoard,
  vp: Viewport,
  at: ScreenPoint,
  reach: number,
): { readonly curve: SideCurve; readonly at: number } | null {
  const share = screenToWorld(vp, at).x / board.length;
  if (!(share > 0 && share < 1)) return null;
  const off = (curve: SideCurve): number => {
    const y = readCurve(board[curve], board.length)(share);
    return Math.abs(worldToScreen(vp, { x: share * board.length, y }).y - at.y);
  };
  const curve = off('deck') < off('rocker') ? 'deck' : 'rocker';
  return off(curve) <= reach ? { curve, at: share } : null;
}

/** How high the deck is over the rocker at a place, cm: what the deck's fall towards the rails is a share of. */
export function deckOverRocker({ rocker, deck, length }: CurvesBoard, at: number): number {
  return readCurve(deck, length)(at) - readCurve(rocker, length)(at);
}

/** How thick the board is along the stringer at a place, cm, as a calliper reads it: less by the hollow of a concave. */
export const thicknessAt = (board: CurvesBoard, at: number): number =>
  deckOverRocker(board, at) - READER.lift(board)(at);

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
  /** The curve whose curvature is drawn as a comb beside it, or null. */
  readonly comb: SideCurve | null;
  /** Another board to compare with, its tail where this one's is. */
  readonly ghost?: CurvesBoard | undefined;
  /** A picture to trace over, under everything. */
  readonly picture?: Underlay | undefined;
}

/** A comb's tooth is this much of the board's length squared times the curvature: in proportion on any board, at any zoom. */
const COMB = 0.03;

/**
 * The curvature comb: a tooth square to the curve at every place, as long as the curve bends there, on the outside of
 * the bend. A fair curve's teeth end on a smooth line; a bump, a flat or a kink stands out. A curve that bends the
 * other way has its teeth on the other side.
 */
export function combTeeth(board: CurvesBoard, curve: SideCurve, vp: Viewport): readonly Tooth[] {
  const { length } = board;
  const [read, bend] = [readCurve(board[curve], length), bendCurve(board[curve], length)];
  const n = Math.max(2, Math.ceil((length * vp.scale) / TOOTH));
  return Array.from({ length: n + 1 }, (_, k) => {
    const [x, y] = [(k / n) * length, read(k / n)];
    const { slope, curvature } = bend(k / n);
    const tooth = (COMB * length * length * curvature) / Math.hypot(1, slope);
    return [
      worldToScreen(vp, { x, y }),
      worldToScreen(vp, { x: x + tooth * slope, y: y - tooth }),
    ] as const;
  });
}

export function drawSideView(ctx: CanvasRenderingContext2D, s: SideScene): void {
  const { board, vp, width, height, chosen, units, editable, comb, ghost, picture } = s;
  const { length } = board;
  drawPaper(ctx, vp, width, height, picture);

  const line = (of: CurvesBoard, curve: SideCurve): ScreenPoint[] =>
    lineAlong(readCurve(of[curve], of.length), of.length, vp);
  if (ghost) for (const curve of ['rocker', 'deck'] as const) drawGhost(ctx, line(ghost, curve));
  const [rocker, deck] = [line(board, 'rocker'), line(board, 'deck')];
  ctx.beginPath();
  trace(ctx, [...rocker, ...[...deck].reverse()]);
  ctx.closePath();
  ctx.fillStyle = INK.fill;
  ctx.fill();
  if (comb) drawComb(ctx, combTeeth(board, comb, vp));
  ctx.lineWidth = 2;
  for (const [points, colour] of [
    [deck, INK.second],
    [rocker, INK.line],
  ] as const) {
    ctx.beginPath();
    trace(ctx, points);
    ctx.strokeStyle = colour;
    ctx.stroke();
  }
  if (!editable) return;

  const places = board.rocker.map(([share, y]) => worldToScreen(vp, { x: share * length, y }));
  // the deck's first, so that a rocker point is over one it covers
  for (const curve of ['deck', 'rocker'] as const)
    board[curve].forEach(([share, y], i) => {
      const p = worldToScreen(vp, { x: share * length, y });
      const on = chosen?.curve === curve && chosen.i === i;
      if (curve === 'deck' && !on && hidden(p, places)) return;
      drawHandle(ctx, p, on ? INK.chosen : curve === 'rocker' ? INK.line : INK.second, on);
      if (!on) return;
      const value = fmtLen(pointValue(board, { curve, i }), units);
      if (curve === 'rocker') drawNote(ctx, `Rocker ${value}`, { x: p.x, y: p.y + 22 }, width);
      else drawNote(ctx, `Thickness ${value}`, { x: p.x, y: p.y - 13 }, width);
    });
}
