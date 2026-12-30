// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The outline of a board of curves seen from above, as pure functions: what is where, what a pointer is on, and the
 * drawing. The line is the engine's own (`engine.ts`). One side is drawn to be edited, the other is its mirror.
 */
import type { CurvesBoard, NotchSlope } from '@openshaper/board2/core';
import type { OutlineSpot } from '@openshaper/board2/core/outline-reader';
import {
  screenToWorld,
  worldToScreen,
  type Bounds,
  type ScreenPoint,
  type Viewport,
} from '@openshaper/render2d/viewport';
import { FROM_END, type NotchEnd, type Sided } from '@openshaper/store/curves';
import { fmtLen, type LengthUnit } from '../lengths';
import { placeOf, samePoint, slopeWidth, type BoardPoint, type NotchPoint } from './board-points';
import type { VolumeLine } from '../workers/nurbs-curves';
import { outlineOf } from './engine';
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
import { FITS } from './section-view';

export function outlineBounds(board: CurvesBoard): Bounds {
  const points = [...board.outline.points, ...(board.right?.outline?.points ?? [])];
  const out = Math.max(...points.map((p) => p.out));
  return { minX: 0, maxX: board.length, minY: -out, maxY: out };
}

/** The two widths of the slope into a notch, by name. */
export const SLOPES = [
  ['tips', 'Slope at the tips'],
  ['middle', 'Slope in the middle'],
] as const;

/** The two handles of the line where the slope into a notch starts. */
export const notchPoints = ({ holds }: NotchSlope): readonly NotchPoint[] =>
  SLOPES.map(([end]) => ({ curve: 'notch', end, ...holds[end] }));

/** Which of the slope's two widths have no room for all that was asked for. */
export const cramped = ({ reach }: NotchSlope, board: CurvesBoard): readonly NotchEnd[] =>
  SLOPES.map(([end]) => end).filter((end, i) => reach[i]! < FITS * slopeWidth(board, end));

/** The point under `at`, within `reach` px, of the outline's own and `more`; the nearest. */
export function outlinePointAt(
  board: CurvesBoard,
  vp: Viewport,
  at: ScreenPoint,
  reach: number,
  more: readonly BoardPoint[] = [],
): BoardPoint | null {
  let found: BoardPoint | null = null;
  let least = reach;
  const own = board.outline.points.map((_, i): BoardPoint => ({ curve: 'outline', i }));
  for (const point of [...own, ...more]) {
    const p = worldToScreen(vp, placeOf(board, point));
    const off = Math.hypot(p.x - at.x, p.y - at.y);
    if (off <= least) [found, least] = [point, off];
  }
  return found;
}

/** The place on the outline under `at`, or null within `reach` px of none. */
export function outlineSpotAt(
  board: CurvesBoard,
  vp: Viewport,
  at: ScreenPoint,
  reach: number,
): OutlineSpot | null {
  const { x, y } = screenToWorld(vp, at);
  const { spot, off } = outlineOf(board).nearest(x, y);
  return off * vp.scale <= reach ? spot : null;
}

export interface OutlineScene {
  readonly board: CurvesBoard;
  readonly vp: Viewport;
  readonly width: number;
  readonly height: number;
  readonly chosen: BoardPoint | null;
  readonly units: LengthUnit;
  /** The points are drawn: the board can be edited here. */
  readonly editable: boolean;
  /** The side in hand, whose half `board` is: drawn strong, the right one under the stringer. */
  readonly side?: Sided | undefined;
  /** The other half, drawn thin across the stringer. The board itself where the two are one. */
  readonly other?: CurvesBoard | undefined;
  /** The curvature is drawn as a comb beside the line. */
  readonly comb: boolean;
  /** The slope into the notch of the board that was drawn last. */
  readonly slope?: NotchSlope | null | undefined;
  /** The other side's, null where that is not cut; left out where the two are the same. */
  readonly slopeAcross?: NotchSlope | null | undefined;
  /** Its two handles are drawn. */
  readonly sloped?: boolean;
  /** Another board to compare with, its tail where this one's is. */
  readonly ghost?: CurvesBoard | undefined;
  /** A picture to trace over, under everything. */
  readonly picture?: Underlay | undefined;
  /** How much foam is where, where that is shown. */
  readonly along?: VolumeLine | null | undefined;
  /** A drag is on: the volume line is still that of the board before it. */
  readonly stale?: boolean;
}

/** The spacing of the places the line is drawn through, px. */
const EVERY = 3;
/** A comb's tooth is this much of the board's length squared times the curvature: in proportion on any board, at any zoom. */
const COMB = 0.012;

/** The most of the volume line stands this far out, as a share of the half width: it has a scale of its own. */
const ALONG_HIGH = 0.8;

/**
 * The volume along the board as a line over the outline, as high as the section there is large, and the centre of volume
 * on it with its distance from the tail.
 */
function drawAlong(
  ctx: CanvasRenderingContext2D,
  { board, vp, width, units }: OutlineScene,
  { line, centreAt }: VolumeLine,
): void {
  let most = 0;
  for (let i = 1; i < line.length; i += 2) most = Math.max(most, line[i]!);
  if (most <= 0) return;
  const high = (ALONG_HIGH * outlineBounds(board).maxY) / most;
  const points = Array.from({ length: line.length / 2 }, (_, i) =>
    worldToScreen(vp, { x: line[2 * i]!, y: high * line[2 * i + 1]! }),
  );
  ctx.beginPath();
  trace(ctx, points);
  ctx.strokeStyle = INK.foam;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // the line's own height at the centre, between the two places beside it
  let i = 2;
  while (i < line.length - 2 && line[i]! < centreAt) i += 2;
  const [x0, a0, x1, a1] = line.slice(i - 2, i + 2) as [number, number, number, number];
  const at = a0 + ((a1 - a0) * (centreAt - x0)) / (x1 - x0);
  const foot = worldToScreen(vp, { x: centreAt, y: 0 });
  const head = worldToScreen(vp, { x: centreAt, y: high * at });
  ctx.beginPath();
  trace(ctx, [foot, head]);
  ctx.stroke();
  drawHandle(ctx, head, INK.foam, false);
  drawNote(
    ctx,
    `Centre of volume ${fmtLen(centreAt, units)} from the tail`,
    { x: foot.x, y: foot.y + 18 },
    width,
    INK.foam,
  );
}

/**
 * The line on the deck where the slope into a notch starts, on both sides, and where it has less room than was asked for
 * the one that was: broken, for the handles are on it.
 */
function drawSlope(
  ctx: CanvasRenderingContext2D,
  { board, vp, side, slope, slopeAcross }: OutlineScene,
) {
  const up = side === 'right' ? -1 : 1;
  const draw = (of: NotchSlope | null | undefined, sign: number, asked: boolean): void => {
    if (!of || (asked && cramped(of, board).length === 0)) return;
    const line = asked ? of.asked : of.line;
    ctx.beginPath();
    trace(
      ctx,
      Array.from({ length: line.length / 2 }, (_, i) =>
        worldToScreen(vp, { x: line[2 * i]!, y: sign * line[2 * i + 1]! }),
      ),
    );
    ctx.setLineDash(asked ? [3, 4] : []);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = INK.second;
  for (const asked of [false, true]) {
    draw(slope, up, asked);
    draw(slopeAcross === undefined ? slope : slopeAcross, -up, asked);
  }
}

/** The curvature comb of each smooth piece of the rail, on the outside of its bend (`combTeeth` of `side-view.ts`). */
export function outlineTeeth(board: CurvesBoard, vp: Viewport): readonly (readonly Tooth[])[] {
  const size = COMB * board.length * board.length;
  return outlineOf(board)
    .bends(TOOTH / vp.scale)
    .map((piece) =>
      piece.map(({ x, y, nx, ny, k }) => {
        const tooth = size * k;
        return [
          worldToScreen(vp, { x, y }),
          worldToScreen(vp, { x: x + tooth * nx, y: y + tooth * ny }),
        ] as const;
      }),
    );
}

export function drawOutlineView(ctx: CanvasRenderingContext2D, s: OutlineScene): void {
  const { board, vp, width, height, chosen, units, editable, comb, ghost, picture, along, slope } =
    s;
  const { length } = board;
  drawPaper(ctx, vp, width, height, picture);
  if (ghost) {
    // its left above the stringer and its right under it, as this board's
    for (const [of, sign] of [
      ['left', 1],
      ['right', -1],
    ] as const)
      drawGhost(
        ctx,
        outlineOf(ghost, of)
          .line(EVERY / vp.scale)
          .map(({ x, y }) => worldToScreen(vp, { x, y: sign * y })),
      );
  }
  const read = outlineOf(board);
  const line = read.line(EVERY / vp.scale);
  // +1 where the half in hand is above the stringer, -1 where it is under it
  const up = s.side === 'right' ? -1 : 1;
  const across = s.other && s.other !== board ? outlineOf(s.other) : read;
  const side = line.map(({ x, y }) => worldToScreen(vp, { x, y: up * y }));
  const mirror = (across === read ? line : across.line(EVERY / vp.scale)).map(({ x, y }) =>
    worldToScreen(vp, { x, y: -up * y }),
  );
  ctx.beginPath();
  trace(ctx, [...side, ...mirror.reverse()]);
  ctx.closePath();
  ctx.fillStyle = INK.fill;
  ctx.fill();

  // where shapers measure: a foot from each end, and the widest place
  ctx.beginPath();
  for (const at of [FROM_END / length, read.widest[0], 1 - FROM_END / length]) {
    trace(ctx, [
      worldToScreen(vp, { x: at * length, y: up * read.outAt(at) }),
      worldToScreen(vp, { x: at * length, y: -up * across.outAt(at) }),
    ]);
  }
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1;
  ctx.strokeStyle = INK.axis;
  ctx.stroke();
  ctx.setLineDash([]);

  const stringer = worldToScreen(vp, { x: 0, y: 0 }).y;
  const inHand = ({ x, y }: ScreenPoint): ScreenPoint => ({ x, y: up > 0 ? y : 2 * stringer - y });
  if (comb)
    for (const piece of outlineTeeth(board, vp))
      drawComb(
        ctx,
        piece.map(([a, b]) => [inHand(a), inHand(b)] as const),
      );
  // with one side in hand the other is thin
  const one = s.side === 'left' || s.side === 'right';
  for (const [points, colour, thick] of [
    [mirror, INK.second, one ? 1 : 2],
    [side, INK.line, 2],
  ] as const) {
    ctx.beginPath();
    trace(ctx, points);
    ctx.lineWidth = thick;
    ctx.strokeStyle = colour;
    ctx.stroke();
  }
  if (one || across !== read)
    for (const [name, sign] of [
      ['Left', 1],
      ['Right', -1],
    ] as const) {
      const at = worldToScreen(vp, { x: length / 2, y: (sign * read.widest[1]) / 2 });
      drawNote(ctx, name, at, width, INK.second);
    }
  if (board.notch) drawSlope(ctx, s);
  if (along) {
    ctx.globalAlpha = s.stale ? 0.4 : 1;
    drawAlong(ctx, s, along);
    ctx.globalAlpha = 1;
  }
  if (!editable) return;

  board.outline.points.forEach(({ out }, i) => {
    const point: BoardPoint = { curve: 'outline', i };
    const on = chosen?.curve === 'outline' && chosen.i === i;
    const p = inHand(worldToScreen(vp, placeOf(board, point)));
    drawHandle(ctx, p, on ? INK.chosen : INK.line, on);
    if (on && out > 0) {
      // where each side has its own outline, this one reaches so far
      const said = s.other && s.other.outline !== board.outline ? 'From the stringer' : 'Width';
      const far = said === 'Width' ? 2 * out : out;
      drawNote(ctx, `${said} ${fmtLen(far, units)}`, { x: p.x, y: p.y - 13 }, width);
    }
  });
  if (!slope || !board.notch || !s.sloped) return;
  notchPoints(slope).forEach((point, i) => {
    const on = samePoint(point, chosen);
    const p = inHand(worldToScreen(vp, placeOf(board, point)));
    drawHandle(ctx, p, on ? INK.chosen : INK.second, on);
    const said = `${SLOPES[i]![1]} ${fmtLen(slopeWidth(board, point.end), units)}`;
    if (on) drawNote(ctx, said, { x: p.x, y: p.y - 13 }, width);
  });
}
