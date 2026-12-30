// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where each fin and its box lie on a board, seen from below as from above: all that needs no surface, so that a drawing
 * can follow a hand. `fins.ts` stands the same fins on the surface.
 */
import { BOX_OUTLINE } from '../clean/budget';
import { boxesOf, figurePieces, type Box, type Figure } from './fin-boxes';
import type { FinSet, Side } from './types';

/** One hole in plan: its middle, board cm, and what is in it (`fin-boxes.ts`). */
export interface BoxPlan extends Omit<Box, 'along'> {
  readonly x: number;
  readonly y: number;
}

/** A fin as it lies on the board; a pair is two of these. */
export interface FinPlan {
  /** Which record of the set it is. */
  readonly fin: number;
  /** 1 on the left (y > 0), -1 on the right, 0 on the stringer. */
  readonly side: -1 | 0 | 1;
  /** In a shaper's words, "front left fin". */
  readonly name: string;
  /** The back and the front of its base, board cm. */
  readonly back: readonly [x: number, y: number];
  readonly front: readonly [x: number, y: number];
  readonly boxes: readonly BoxPlan[];
}

const SIDES = ['left', 'right'] as const;

/**
 * The fins of a set on a board `length` cm long, whose outline is `outAt(share, side)` cm out at a share of the length. `toe`
 * turns a fin's front to the stringer about the back of its base.
 */
export function planFins(
  set: FinSet,
  length: number,
  outAt: (share: number, side: Side) => number,
): FinPlan[] {
  /** A fin as it stands on the left, `out` cm from the stringer. */
  const onLeft = (fin: number, name: string, out: number, toe: number, shallow: boolean) => {
    const f = set.fins[fin]!;
    const x = f.at * length;
    const [dx, dy] = [Math.cos(toe), -Math.sin(toe)];
    const boxes = boxesOf(set, f, shallow).map(({ along, ...box }) => ({
      ...box,
      x: x + (f.base / 2 + along) * dx,
      y: out + (f.base / 2 + along) * dy,
    }));
    const front = [x + f.base * dx, out + f.base * dy] as const;
    return { fin, side: 1 as const, name, back: [x, out] as const, front, boxes };
  };
  const over = ([x, y]: readonly [number, number]): [number, number] => [x, -y];
  return set.fins.flatMap((f, fin): FinPlan[] => {
    // a centre fin and a quad's rears take the shallow box
    if (f.where === 'centre') return [{ ...onLeft(fin, 'centre fin', 0, 0, true), side: 0 }];
    return SIDES.filter((side) => f.where === 'pair' || f.where === side).map((side) => {
      // front and rear go by the fins of its own side, as shapers call them
      const beside = set.fins
        .filter((q) => q.where === 'pair' || q.where === side)
        .map((q) => q.at);
      const [rearmost, forward] = [Math.min(...beside), Math.max(...beside)];
      const row = beside.length < 2 ? 'side' : f.at < forward ? 'rear' : 'front';
      const left = onLeft(
        fin,
        `${row} ${side} fin`,
        outAt(f.at, side) - f.inset,
        (f.toe * Math.PI) / 180,
        f.at === rearmost && rearmost < forward,
      );
      if (side === 'left') return left;
      const boxes = left.boxes.map((b) => ({ ...b, y: -b.y }));
      return { ...left, side: -1, back: over(left.back), front: over(left.front), boxes };
    });
  });
}

/**
 * A figure of a box in plan as a closed run of straight pieces, `chord` cm off its arcs at most: of the box itself, or
 * `along` cm in front of its middle. With `step`, no two places next to each other are further apart than that.
 */
export function boxOutline(
  figure: Figure,
  box: Pick<BoxPlan, 'x' | 'y'>,
  { back, front }: Pick<FinPlan, 'back' | 'front'>,
  { along = 0, chord = BOX_OUTLINE.drawn as number, step = Infinity } = {},
): [number, number][] {
  const size = Math.hypot(front[0] - back[0], front[1] - back[1]);
  const [dx, dy] = [(front[0] - back[0]) / size, (front[1] - back[1]) / size];
  const at = (a: number, out: number): [number, number] => [
    box.x + (along + a) * dx - out * dy,
    box.y + (along + a) * dy + out * dx,
  ];
  return figurePieces(figure).flatMap((p) => {
    const line = !('r' in p);
    const turn = line ? 0 : p.to - p.from;
    const run = line ? Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]) : p.r * Math.abs(turn);
    const bent = line ? 1 : Math.abs(turn) / (2 * Math.acos(Math.max(-1, 1 - chord / p.r)));
    const n = Math.max(1, Math.ceil(bent), Math.ceil(run / step));
    return Array.from({ length: n }, (_, i) => {
      const t = i / n;
      if (!('r' in p))
        return at(p.from[0] + t * (p.to[0] - p.from[0]), p.from[1] + t * (p.to[1] - p.from[1]));
      const a = p.from + t * turn;
      return at(p.centre[0] + p.r * Math.cos(a), p.centre[1] + p.r * Math.sin(a));
    });
  });
}
