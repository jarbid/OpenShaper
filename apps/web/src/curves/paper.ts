// SPDX-License-Identifier: GPL-3.0-or-later
/** What the drawings of the new screen are drawn on: the paper, its grid and its two axes, and the colours. */
import {
  screenToWorld,
  worldToScreen,
  type ScreenPoint,
  type Viewport,
} from '@openshaper/render2d/viewport';
import type { Frame } from './picture-placing';

export const INK = {
  paper: '#0A1424',
  grid: 'rgba(138,155,179,0.13)',
  axis: 'rgba(138,155,179,0.42)',
  /** The line a drawing is about, and its points. */
  line: '#22D3EE',
  /** The line beside it. */
  second: '#C7D2E0',
  /** A shape that the drawn one is made on. */
  base: 'rgba(199,210,224,0.55)',
  chosen: '#F97316',
  comb: 'rgba(253,186,116,0.7)',
  /** Another board, laid under this one to compare with. */
  ghost: 'rgba(196,167,255,0.75)',
  fill: 'rgba(34,211,238,0.08)',
  /** How much foam is where along the board. */
  foam: '#34D399',
  /** What a concave takes out of the board, or a vee. */
  hollow: 'rgba(34,211,238,0.5)',
} as const;

/** The grid's lines are at least this far apart, px. */
const APART = 48;

/** The spacing of the grid, cm: one, two or five of a power of ten. */
export function gridStep(scale: number): number {
  const least = APART / scale;
  const ten = 10 ** Math.floor(Math.log10(least));
  return [1, 2, 5, 10].map((n) => n * ten).find((step) => step >= least)!;
}

export function drawPaper(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  width: number,
  height: number,
  picture?: Underlay,
): void {
  ctx.fillStyle = INK.paper;
  ctx.fillRect(0, 0, width, height);
  if (picture) drawPicture(ctx, vp, picture);
  const step = gridStep(vp.scale);
  const [from, to] = [
    screenToWorld(vp, { x: 0, y: height }),
    screenToWorld(vp, { x: width, y: 0 }),
  ];
  const lines = (color: string, xs: readonly number[], ys: readonly number[]): void => {
    ctx.beginPath();
    for (const x of xs) {
      const at = Math.round(worldToScreen(vp, { x, y: 0 }).x) + 0.5;
      ctx.moveTo(at, 0);
      ctx.lineTo(at, height);
    }
    for (const y of ys) {
      const at = Math.round(worldToScreen(vp, { x: 0, y }).y) + 0.5;
      ctx.moveTo(0, at);
      ctx.lineTo(width, at);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  const between = (a: number, b: number): number[] => {
    const first = Math.ceil(a / step);
    return Array.from(
      { length: Math.max(0, Math.floor(b / step) - first + 1) },
      (_, i) => first + i,
    )
      .filter((k) => k !== 0)
      .map((k) => k * step);
  };
  lines(INK.grid, between(from.x, to.x), between(from.y, to.y));
  // the tail, and the ground or the stringer
  lines(INK.axis, [0], [0]);
}

/** A picture under a drawing, where `frame` has it (`picture-placing.ts`). */
export interface Underlay {
  readonly image: CanvasImageSource & { readonly width: number };
  readonly frame: Frame;
  /** How strongly it shows, 0 to 1. */
  readonly strength: number;
}

export function drawPicture(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  { image, frame, strength }: Underlay,
): void {
  const at = worldToScreen(vp, frame.at);
  // one of the picture's own pixels, across and down, on the screen
  const px = vp.scale / image.width;
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.transform(frame.u.x * px, -frame.u.y * px, frame.v.x * px, -frame.v.y * px, at.x, at.y);
  ctx.drawImage(image, 0, 0);
  ctx.restore();
}

/** A line through places on the screen, added to the path. */
export function trace(ctx: CanvasRenderingContext2D, points: readonly ScreenPoint[]): void {
  points.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
}

/** Another board's line: thin and quiet, under the drawing of this one. */
export function drawGhost(ctx: CanvasRenderingContext2D, points: readonly ScreenPoint[]): void {
  ctx.beginPath();
  trace(ctx, points);
  ctx.strokeStyle = INK.ghost;
  ctx.lineWidth = 1.25;
  ctx.stroke();
}

/** A tooth of a curvature comb: from the curve to as far out as it bends there. */
export type Tooth = readonly [ScreenPoint, ScreenPoint];
/** The spacing of a comb's teeth, px. */
export const TOOTH = 7;

export function drawComb(ctx: CanvasRenderingContext2D, teeth: readonly Tooth[]): void {
  ctx.beginPath();
  for (const tooth of teeth) trace(ctx, tooth);
  trace(
    ctx,
    teeth.map((t) => t[1]),
  );
  ctx.strokeStyle = INK.comb;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** A point to take hold of. */
export function drawHandle(
  ctx: CanvasRenderingContext2D,
  { x, y }: ScreenPoint,
  colour: string,
  chosen: boolean,
): void {
  ctx.beginPath();
  ctx.arc(x, y, chosen ? 6 : 4.5, 0, 2 * Math.PI);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = INK.paper;
  ctx.stroke();
}

/** What a point says, over or under it and inside a drawing `width` wide at either end of the board. */
export function drawNote(
  ctx: CanvasRenderingContext2D,
  text: string,
  { x, y }: ScreenPoint,
  width: number,
  colour: string = INK.chosen,
): void {
  ctx.font = '12px system-ui, sans-serif';
  const w = ctx.measureText(text).width;
  ctx.fillStyle = colour;
  ctx.fillText(text, Math.min(width - w - 8, Math.max(8, x - w / 2)), y);
}
