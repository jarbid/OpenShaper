// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * One of the rail's numbers from tail to nose, as pure functions: what is where, what a pointer is on, and the drawing.
 * Along is the board's length, cm; up is the number, stretched so that all it may be can be seen.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import {
  screenToWorld,
  worldToScreen,
  type Bounds,
  type ScreenPoint,
  type Viewport,
} from '@openshaper/render2d/viewport';
import { RAIL_RANGE, type RailNumber } from '@openshaper/store/curves';
import { cmToUnitNumber, fmtLen, type LengthUnit } from '../lengths';
import { readCurve } from './engine';
import { INK, drawGhost, drawHandle, drawNote, gridStep, trace } from './paper';
import { apexText } from './section-view';
import { lineAlong } from './side-view';

/** The rail's numbers as they are said. */
export const RAIL_WORDS: Readonly<Record<RailNumber, string>> = {
  apex: 'Widest point',
  band: 'Rail on the deck',
  hardness: 'Fullness on the deck',
  tuck: 'Tuck',
  tuckShape: 'Fullness underneath',
};

/** Whether a number is a width, cm; the others are shares. */
export const isWidth = (name: RailNumber): name is 'band' | 'tuck' =>
  name === 'band' || name === 'tuck';

/** The top of the scale: the widest a width may be, or all of a share. */
const topOf = (name: RailNumber): number => (isWidth(name) ? RAIL_RANGE[name].max : 1);
/** The drawing is this high, as a share of the board's length. */
const HIGH = 0.4;

/** What a number of 1 is up the drawing, cm. It does not follow the points, so nothing is rescaled under a hand. */
export const stretchOf = (length: number, name: RailNumber): number =>
  (HIGH * length) / topOf(name);

export const railBounds = ({ length }: CurvesBoard): Bounds => ({
  minX: 0,
  maxX: length,
  minY: 0,
  maxY: HIGH * length,
});

const screenPoints = (board: CurvesBoard, name: RailNumber, vp: Viewport): ScreenPoint[] => {
  const up = stretchOf(board.length, name);
  return board.rail[name].map(([at, v]) => worldToScreen(vp, { x: at * board.length, y: v * up }));
};

/** The number of the point under `at`, within `reach` px; the nearest. */
export function railPointAt(
  board: CurvesBoard,
  name: RailNumber,
  vp: Viewport,
  at: ScreenPoint,
  reach: number,
): number | null {
  let found: number | null = null;
  let least = reach;
  screenPoints(board, name, vp).forEach((p, i) => {
    const off = Math.hypot(p.x - at.x, p.y - at.y);
    if (off <= least) [found, least] = [i, off];
  });
  return found;
}

/** Where along the board, 0 to 1, a pointer on the line is; null further than `reach` px from it. */
export function railLineAt(
  board: CurvesBoard,
  name: RailNumber,
  vp: Viewport,
  at: ScreenPoint,
  reach: number,
): number | null {
  const share = screenToWorld(vp, at).x / board.length;
  if (!(share > 0 && share < 1)) return null;
  const y = readCurve(board.rail[name], board.length)(share) * stretchOf(board.length, name);
  return Math.abs(worldToScreen(vp, { x: 0, y }).y - at.y) <= reach ? share : null;
}

/** A value of a number in words. */
export function railText(name: RailNumber, value: number, units: LengthUnit): string {
  if (isWidth(name)) return fmtLen(value, units);
  return name === 'apex' ? apexText(value) : `${Math.round(100 * value)}%`;
}

/** The lines of the scale: quarters of a share, or round lengths in the screen's unit. */
export function scaleOf(
  name: RailNumber,
  units: LengthUnit,
): readonly (readonly [number, string])[] {
  if (!isWidth(name)) return [0, 0.25, 0.5, 0.75, 1].map((v) => [v, `${100 * v}%`]);
  const per = cmToUnitNumber(1, units);
  const top = topOf(name) * per;
  const ten = 10 ** Math.floor(Math.log10(top / 5));
  const step = [1, 2, 5, 10].map((n) => n * ten).find((s) => s >= top / 5)!;
  return Array.from({ length: Math.floor(top / step + 1e-9) + 1 }, (_, k) => [
    (k * step) / per,
    fmtLen((k * step) / per, units),
  ]);
}

export interface RailScene {
  readonly board: CurvesBoard;
  readonly name: RailNumber;
  readonly vp: Viewport;
  readonly width: number;
  readonly height: number;
  readonly units: LengthUnit;
  readonly editable: boolean;
  /** The number of the chosen point, or null. */
  readonly chosen: number | null;
  /** Where the board is cut, 0 to 1. */
  readonly at: number;
  /** Another board to compare with, its tail where this one's is. */
  readonly ghost?: CurvesBoard | undefined;
}

export function drawRailCurve(ctx: CanvasRenderingContext2D, s: RailScene): void {
  const { board, name, vp, width, height, units, editable, chosen, at, ghost } = s;
  const up = stretchOf(board.length, name);
  const across = (x: number): number => Math.round(worldToScreen(vp, { x, y: 0 }).x) + 0.5;
  const level = (v: number): number => Math.round(worldToScreen(vp, { x: 0, y: v * up }).y) + 0.5;
  const rule = (color: string, from: ScreenPoint, to: ScreenPoint): void => {
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  const upright = (color: string, x: number): void =>
    rule(color, { x: across(x), y: 0 }, { x: across(x), y: height });
  ctx.fillStyle = INK.paper;
  ctx.fillRect(0, 0, width, height);
  const step = gridStep(vp.scale);
  for (let x = step; x < board.length; x += step) upright(INK.grid, x);
  upright(INK.axis, 0);
  upright(INK.axis, board.length);
  ctx.font = '11px system-ui, sans-serif';
  for (const [v, text] of scaleOf(name, units)) {
    rule(v === 0 ? INK.axis : INK.grid, { x: 0, y: level(v) }, { x: width, y: level(v) });
    ctx.fillStyle = INK.second;
    ctx.fillText(text, 4, level(v) - 3);
  }
  upright(INK.chosen, at * board.length);

  const line = (of: CurvesBoard): ScreenPoint[] => {
    const read = readCurve(of.rail[name], of.length);
    return lineAlong((share) => read(share) * up, of.length, vp);
  };
  if (ghost) drawGhost(ctx, line(ghost));
  ctx.beginPath();
  trace(ctx, line(board));
  ctx.strokeStyle = INK.line;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (!editable) return;
  screenPoints(board, name, vp).forEach((p, i) => {
    const on = chosen === i;
    drawHandle(ctx, p, on ? INK.chosen : INK.line, on);
    if (on)
      drawNote(ctx, railText(name, board.rail[name][i]![1], units), { x: p.x, y: p.y - 13 }, width);
  });
}
