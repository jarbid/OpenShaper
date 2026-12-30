// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The tail half of the board from above with its fins: each fin's base and its box, true to scale, as pure functions like
 * those of `outline-view.ts`.
 */
import type { CurvesBoard, FinPlan } from '@openshaper/board2/core';
import {
  worldToScreen,
  type Bounds,
  type ScreenPoint,
  type Viewport,
} from '@openshaper/render2d/viewport';
import { contoursIn } from '@openshaper/store/curves';
import { fmtLen, type LengthUnit } from '../lengths';
import type { BoardPoint, FinPoint } from './board-points';
import { channelEdges } from './ContourBands';
import { boxOutline, outlineOf, planFins } from './engine';
import { halfOf } from './half';
import { drawNote, drawPaper, INK, trace } from './paper';

export function finsBounds(board: CurvesBoard): Bounds {
  const points = [...board.outline.points, ...(board.right?.outline?.points ?? [])];
  const out = Math.max(...points.map((p) => p.out));
  return { minX: 0, maxX: board.length / 2, minY: -out, maxY: out };
}

export const finPlans = (board: CurvesBoard): readonly FinPlan[] => {
  if (!board.fins) return [];
  const read = { left: outlineOf(board, 'left'), right: outlineOf(board, 'right') };
  return planFins(board.fins, board.length, (at, side) => read[side].outAt(at));
};

/** How far `p` is from the line between `a` and `b`, px. */
function offLine(p: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

const onScreen = (vp: Viewport, [x, y]: readonly [number, number]): ScreenPoint =>
  worldToScreen(vp, { x, y });

/** The fin whose base is within `reach` px of `at`; the nearest. */
export function finAt(
  board: CurvesBoard,
  vp: Viewport,
  at: ScreenPoint,
  reach: number,
): FinPoint | null {
  let found: FinPoint | null = null;
  let least = reach;
  for (const { fin, side, back, front } of finPlans(board)) {
    const off = offLine(at, onScreen(vp, back), onScreen(vp, front));
    if (off <= least) [found, least] = [{ curve: 'fin', i: fin, side: side === -1 ? -1 : 1 }, off];
  }
  return found;
}

export interface FinsScene {
  readonly board: CurvesBoard;
  readonly vp: Viewport;
  readonly width: number;
  readonly height: number;
  readonly chosen: BoardPoint | null;
  readonly units: LengthUnit;
}

/** The spacing of the places the outline is drawn through, px. */
const EVERY = 3;
/** How far the drawn edge of a box may lie off its arcs, px. */
const EDGE_OFF = 0.25;
/** How much of a box's ink its slots have. */
const SLOT_INK = 0.55;
/** A base is drawn about as thick as a blade, cm. */
const BLADE = 0.7;

export function drawFinsView(ctx: CanvasRenderingContext2D, s: FinsScene): void {
  const { board, vp, width, height, chosen, units } = s;
  drawPaper(ctx, vp, width, height);
  const line = outlineOf(board).line(EVERY / vp.scale);
  const side = line.map((p) => worldToScreen(vp, p));
  const mirror = outlineOf(board, 'right')
    .line(EVERY / vp.scale)
    .map(({ x, y }) => worldToScreen(vp, { x, y: -y }));
  ctx.beginPath();
  trace(ctx, [...side, ...mirror.reverse()]);
  ctx.closePath();
  ctx.fillStyle = INK.fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK.second;
  ctx.stroke();

  // the channels' edges under the fins, so that it is seen where a box is clear of them
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  const halves = [halfOf(board, 'left'), halfOf(board, 'right')] as const;
  for (const set of contoursIn(board))
    if (set.kind === 'channels')
      for (const edge of channelEdges(halves, set))
        trace(
          ctx,
          edge.map((p) => onScreen(vp, p)),
        );
  ctx.lineWidth = 1;
  ctx.strokeStyle = INK.base;
  ctx.stroke();
  ctx.restore();

  const i = chosen?.curve === 'fin' ? chosen.i : null;
  let note: { readonly text: string; readonly at: ScreenPoint } | null = null;
  for (const plan of finPlans(board)) {
    const on = plan.fin === i;
    const [back, front] = [onScreen(vp, plan.back), onScreen(vp, plan.front)];
    ctx.beginPath();
    trace(ctx, [back, front]);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(3, BLADE * vp.scale);
    ctx.strokeStyle = on ? INK.chosen : INK.fins;
    ctx.stroke();
    ctx.lineCap = 'butt';

    // the boxes over the bases, so that both are seen: each hole, and fainter the slots in it
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#FFFFFF';
    const chord = EDGE_OFF / vp.scale;
    const stroke = (outline: readonly (readonly [number, number])[]): void => {
      ctx.beginPath();
      trace(
        ctx,
        [...outline, outline[0]!].map((p) => onScreen(vp, p)),
      );
      ctx.stroke();
    };
    for (const box of plan.boxes) {
      stroke(boxOutline(box.layers[0]!.figure, box, plan, { chord }));
      ctx.globalAlpha = SLOT_INK;
      for (const s of box.slots) stroke(boxOutline(s.figure, box, plan, { along: s.along, chord }));
      ctx.globalAlpha = 1;
    }

    const held = chosen?.curve === 'fin' && on && (plan.side === chosen.side || plan.side === 0);
    if (held) {
      const f = board.fins!.fins[plan.fin]!;
      const from = `${fmtLen(f.at * board.length, units)} from the tail`;
      const rail = f.where !== 'centre' ? `, ${fmtLen(f.inset, units)} from the rail` : '';
      note = { text: from + rail, at: { x: back.x, y: back.y - 14 } };
    }
  }
  if (note) drawNote(ctx, note.text, note.at, width);
}
