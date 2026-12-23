// SPDX-License-Identifier: GPL-3.0-or-later
/** What the drawings of the new screen are drawn on: the paper, its grid and its two axes, and the colours. */
import { screenToWorld, worldToScreen, type Viewport } from '@openshaper/render2d/viewport';

export const INK = {
  paper: '#0A1424',
  grid: 'rgba(138,155,179,0.13)',
  axis: 'rgba(138,155,179,0.42)',
  /** The line a drawing is about, and its points. */
  line: '#22D3EE',
  /** The line beside it. */
  second: '#C7D2E0',
  chosen: '#F97316',
  comb: 'rgba(253,186,116,0.7)',
  fill: 'rgba(34,211,238,0.08)',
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
): void {
  ctx.fillStyle = INK.paper;
  ctx.fillRect(0, 0, width, height);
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
