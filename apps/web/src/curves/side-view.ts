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
  screenToWorld,
  worldToScreen,
  type Bounds,
  type ScreenPoint,
  type Viewport,
} from '@openshaper/render2d';
import { fmtLen, type LengthUnit } from '../format';
import { bendCurve, lowestOf, readCurve } from './engine';

/** The curves the side view edits (docs/design/engine-requirements.md): along the stringer, and nothing across the board. */
export type SideCurve = 'rocker' | 'deck';

/** A point of a curve, the first at the tail. */
export interface SidePoint {
  readonly curve: SideCurve;
  readonly i: number;
}

export const samePoint = (a: SidePoint | null, b: SidePoint | null): boolean =>
  a?.curve === b?.curve && a?.i === b?.i;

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
  /** The curve whose curvature is drawn as a comb beside it, or null. */
  readonly comb: SideCurve | null;
}

/** The spacing of a comb's teeth, px. */
const TOOTH = 7;
/** A comb's tooth is this much of the board's length squared times the curvature: in proportion on any board, at any zoom. */
const COMB = 0.03;
const COMB_COLOUR = 'rgba(249,168,96,0.75)';

/**
 * The curvature comb: a tooth square to the curve at every place, as long as the curve bends there, on the outside of
 * the bend. A fair curve's teeth end on a smooth line; a bump, a flat or a kink stands out. A curve that bends the
 * other way has its teeth on the other side.
 */
export function combTeeth(
  board: CurvesBoard,
  curve: SideCurve,
  vp: Viewport,
): readonly (readonly [ScreenPoint, ScreenPoint])[] {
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
  const { board, vp, width, height, chosen, units, editable, comb } = s;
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
  if (comb) {
    const teeth = combTeeth(board, comb, vp);
    ctx.beginPath();
    for (const [a, b] of teeth) {
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    trace(teeth.map((t) => t[1]));
    ctx.strokeStyle = COMB_COLOUR;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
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
