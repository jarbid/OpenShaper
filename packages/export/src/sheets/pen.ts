// SPDX-License-Identifier: GPL-3.0-or-later
/** What the sheets draw with, in cm: lines, words and a ruler. */
import { POINTS_PER_CM } from '../paper';
import { esc, n } from '../pdf-core';

export const INCH = 2.54;

/** A line: the one to cut along, the stringer, or one that only helps. */
export type Style = 'cut' | 'stringer' | 'help';
const STYLES: Readonly<Record<Style, string>> = {
  cut: '0 G 0.7 w [] 0 d',
  stringer: '0 G 0.4 w [12 3 2 3] 0 d',
  help: '0.55 G 0.4 w [3 2] 0 d',
};

/** A colour as PDF takes it: red, green and blue, 0 to 1 each. */
export type Colour = `${number} ${number} ${number}`;

/** Draws in cm; (x0, y0) is where the drawing's own origin lies on the piece. */
export function pen(x0 = 0, y0 = 0) {
  const ops: string[] = [];
  const px = (x: number): string => n((x + x0) * POINTS_PER_CM);
  const py = (y: number): string => n((y + y0) * POINTS_PER_CM);
  return {
    ops,
    line(points: readonly number[], style: Style, colour?: Colour): void {
      ops.push(STYLES[style], ...(colour ? [`${colour} RG`] : []));
      ops.push(`${px(points[0]!)} ${py(points[1]!)} m`);
      for (let i = 2; i < points.length; i += 2)
        ops.push(`${px(points[i]!)} ${py(points[i + 1]!)} l`);
      ops.push('S');
    },
    text(x: number, y: number, words: string, size = 8, colour?: Colour): void {
      ops.push(
        `${colour ? `${colour} rg` : '0 g'} BT /F1 ${size} Tf ${px(x)} ${py(y)} Td (${esc(words)}) Tj ET`,
      );
    },
  };
}

/** A ruler to hold a tape to: `length` cm from (x, y), a tick every `step` cm, with the words for it under it. */
export function ruler(
  p: ReturnType<typeof pen>,
  x: number,
  y: number,
  length: number,
  step: number,
  words: string,
) {
  p.line([x, y, x + length, y], 'cut');
  const ticks = Math.round(length / step);
  for (let i = 0; i <= ticks; i++) {
    const at = x + (length * i) / ticks;
    p.line([at, y, at, y + (i === 0 || i === ticks ? 0.6 : 0.3)], 'cut');
  }
  p.text(x, y - 0.45, words);
}

/**
 * A cut across with both its halves, `[y, z, …]` y outward, as one line seen from the tail: up the left one, which lies
 * to the left, and back down the right. Where only one side reaches the place, that side's line is all of it.
 */
export function whole(left: readonly number[], right: readonly number[]): number[] {
  const out = left.map((v, i) => (i % 2 ? v : -v));
  for (let i = right.length - 2; i >= 0; i -= 2) out.push(right[i]!, right[i + 1]!);
  if (left.length && right.length) out.push(out[0]!, out[1]!);
  return out;
}
