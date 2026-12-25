// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Handles on the board in 3D: dots that are pulled along a line of the board. What is seen, what is under the pointer and
 * where on its line a handle goes, as pure functions of places on the screen.
 */

/** A direction out of the board, board coordinates. */
export type Outward = readonly [number, number, number];

export interface SurfaceHandle {
  /** What it moves. Two dots of one id, on the two halves, move one value. */
  readonly id: string;
  /** Where it is, cm along the board. */
  readonly x: number;
  readonly color: string;
  /** The line it goes along: `[x0, y0, z0, …]` in board cm, x rising. */
  readonly line: Float32Array;
  /** The faces the line lies on: it is there to see while one of them is. */
  readonly faces: readonly Outward[];
  /** Places that take it too, each with its own face: the tape of a cut. */
  readonly grip?: { readonly points: Float32Array; readonly faces: Float32Array };
}

/** A face this near to edge on still counts as seen: from the side the stringer is the outline of what is seen. */
const EDGE_ON = -0.05;

/** Whether a face with the outward direction `n` turns to the camera, `toCamera` being the way to it. */
export const seen = (n: Outward, toCamera: Outward): boolean =>
  n[0] * toCamera[0] + n[1] * toCamera[1] + n[2] * toCamera[2] > EDGE_ON;

/** Seen this nearly end-on, the board's length is all one place: there is nothing to pull along. */
const END_ON = 0.97;

/** Whether the handles can be pulled from where the camera is: the lines go along x. */
export const alongSeen = (toCamera: Outward): boolean => Math.abs(toCamera[0]) < END_ON;

/** The place of a line at `x`, held to its ends. */
export function placeOnLine(line: Float32Array, x: number): [number, number, number] {
  const n = line.length / 3;
  let i = 0;
  while (i < n - 2 && line[3 * (i + 1)]! < x) i++;
  const [a, b] = [3 * i, 3 * Math.min(i + 1, n - 1)];
  const run = line[b]! - line[a]!;
  const t = run > 0 ? Math.min(1, Math.max(0, (x - line[a]!) / run)) : 0;
  return [0, 1, 2].map((k) => line[a + k]! + t * (line[b + k]! - line[a + k]!)) as [
    number,
    number,
    number,
  ];
}

/**
 * The x of the place of a line that is nearest to `at` on the screen. `screen` is the line as it is drawn, `[u0, v0, …]`
 * px, one pair for each of `line`'s places: the camera has no perspective, so x runs evenly along each piece of it.
 */
export function xNearest(
  line: Float32Array,
  screen: ArrayLike<number>,
  at: readonly [number, number],
): number {
  let [best, x] = [Infinity, line[0]!];
  for (let i = 0; i + 1 < line.length / 3; i++) {
    const [u, v] = [screen[2 * i]!, screen[2 * i + 1]!];
    const [du, dv] = [screen[2 * i + 2]! - u, screen[2 * i + 3]! - v];
    const long = du * du + dv * dv;
    const t = long > 0 ? Math.min(1, Math.max(0, ((at[0] - u) * du + (at[1] - v) * dv) / long)) : 0;
    const off = Math.hypot(at[0] - u - t * du, at[1] - v - t * dv);
    if (off < best) [best, x] = [off, line[3 * i]! + t * (line[3 * i + 3]! - line[3 * i]!)];
  }
  return x;
}

/** Dots this near to each other are taken as lying on one another, px. */
const SAME_DOT = 2;

/**
 * The handles under the pointer, in their own order: the dots within `reach` px that lie nearest, or else one whose grip
 * is that near. Where two dots lie on one another, the pointer's first move says which is meant.
 */
export function handlesAt(
  handles: readonly SurfaceHandle[],
  project: (x: number, y: number, z: number) => readonly [number, number],
  toCamera: Outward,
  at: readonly [number, number],
  reach: number,
): SurfaceHandle[] {
  const off = (x: number, y: number, z: number): number => {
    const [u, v] = project(x, y, z);
    return Math.hypot(u - at[0], v - at[1]);
  };
  if (!alongSeen(toCamera)) return [];
  const dots = handles
    .filter((h) => h.faces.some((n) => seen(n, toCamera)))
    .map((h) => ({ h, off: off(...placeOnLine(h.line, h.x)) }))
    .filter((d) => d.off <= reach);
  if (dots.length > 0) {
    const near = Math.min(...dots.map((d) => d.off));
    return dots.filter((d) => d.off <= near + SAME_DOT).map((d) => d.h);
  }
  const held = handles.find(({ grip }) => {
    if (!grip) return false;
    const { points: p, faces: f } = grip;
    for (let i = 0; i < p.length; i += 3)
      if (
        seen([f[i]!, f[i + 1]!, f[i + 2]!], toCamera) &&
        off(p[i]!, p[i + 1]!, p[i + 2]!) <= reach
      )
        return true;
    return false;
  });
  return held ? [held] : [];
}
