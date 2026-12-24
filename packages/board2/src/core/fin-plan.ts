// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where each fin and its box lie on a board, seen from below as from above: all that needs no surface, so that a drawing
 * can follow a hand. `fins.ts` stands the same fins on the surface.
 *
 * The sizes of the boxes are cm. Nothing here is a maker's drawing: a box is its plan length and width and its depth, and
 * which of these a maker confirms is said in docs/design/feature-presets.md 5.
 */
import type { Fin, FinSet } from './types';

/** One straight-sided pocket in plan, as `Pocket` has it in space. */
export interface BoxPlan {
  readonly shape: 'slot' | 'plug';
  /** The middle of it, board cm. */
  readonly x: number;
  readonly y: number;
  readonly length: number;
  readonly width: number;
  readonly depth: number;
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

const INCH = 2.54;

/** A box's pockets from the middle of the fin's base, positive to the nose. */
interface Cut {
  readonly shape: BoxPlan['shape'];
  readonly along: number;
  readonly length: number;
  readonly width: number;
}

const slot = (along: number, length: number, width: number): Cut => ({
  shape: 'slot',
  along: along * INCH,
  length: length * INCH,
  width: width * INCH,
});
const plug = (along: number, across: number): Cut => ({
  shape: 'plug',
  along: along * INCH,
  length: across * INCH,
  width: across * INCH,
});

const SHORT_BOXES: Readonly<Record<FinSet['system'], readonly Cut[]>> = {
  'glass-on': [],
  futures: [slot(0, 4.5, 0.3125)],
  'fcs-ii': [slot(1, 1.5, 0.31), slot(-1.1, 0.85, 0.31)],
  'fcs-x2': [plug(1.5, 0.625), plug(-1.5, 0.625)],
};

/** A single fin's long box, which every system takes: its length is a source's, its width and depth are our own. */
const LONG_BOX = { length: 10.5, width: 1, depth: 1 } as const;
/** How deep a box is cut, inches: Futures has a deep box for the rail fins and a shallow one for the centre and the rears. */
const DEPTH = { deep: 0.75, shallow: 0.5 } as const;

const isLong = (f: Fin): boolean => f.blade === 'single' || f.blade === 'noserider';

/** The pockets of one fin: their places along its base from the middle of it, and their sizes. */
function cutsOf(set: FinSet, f: Fin, shallow: boolean): readonly (Cut & { depth: number })[] {
  if (set.system === 'glass-on') return [];
  if (isLong(f))
    return [{ ...slot(0, LONG_BOX.length, LONG_BOX.width), depth: LONG_BOX.depth * INCH }];
  const depth = (set.system === 'futures' && shallow ? DEPTH.shallow : DEPTH.deep) * INCH;
  return SHORT_BOXES[set.system].map((c) => ({ ...c, depth }));
}

/** How to call a fin of a set: the pairs from the front, as shapers do. */
function nameOf(set: FinSet, i: number): string {
  const f = set.fins[i]!;
  if (f.where === 'centre') return 'centre fin';
  const pairs = set.fins.filter((q) => q.where === 'pair');
  if (pairs.length < 2) return 'side fin';
  return pairs.some((q) => q.at > f.at) ? 'rear fin' : 'front fin';
}

/**
 * The fins of a set on a board `length` cm long, whose outline is `outAt(share)` cm out at a share of the length. `toe`
 * turns a fin's front to the stringer about the back of its base.
 */
export function planFins(set: FinSet, length: number, outAt: (share: number) => number): FinPlan[] {
  const rearmost = Math.min(...set.fins.filter((f) => f.where === 'pair').map((f) => f.at));
  const forward = Math.max(...set.fins.filter((f) => f.where === 'pair').map((f) => f.at));
  return set.fins.flatMap((f, fin) => {
    const x = f.at * length;
    const y = f.where === 'centre' ? 0 : outAt(f.at) - f.inset;
    const toe = f.where === 'centre' ? 0 : (f.toe * Math.PI) / 180;
    const [dx, dy] = [Math.cos(toe), -Math.sin(toe)];
    // a quad's rears and a centre fin take the shallow box
    const shallow = f.where === 'centre' || (f.at === rearmost && rearmost < forward);
    const boxes = cutsOf(set, f, shallow).map(({ along, shape, ...size }) => ({
      shape,
      x: x + (f.base / 2 + along) * dx,
      y: y + (f.base / 2 + along) * dy,
      length: size.length,
      width: size.width,
      depth: size.depth,
    }));
    const left: FinPlan = {
      fin,
      side: f.where === 'centre' ? 0 : 1,
      name: nameOf(set, fin),
      back: [x, y],
      front: [x + f.base * dx, y + f.base * dy],
      boxes,
    };
    if (f.where === 'centre') return [left];
    const over = ([a, b]: readonly [number, number]): [number, number] => [a, -b];
    const named = (side: string): string => left.name.replace(' fin', ` ${side} fin`);
    return [
      { ...left, name: named('left') },
      {
        ...left,
        side: -1 as const,
        name: named('right'),
        back: over(left.back),
        front: over(left.front),
        boxes: boxes.map((b) => ({ ...b, y: -b.y })),
      },
    ];
  });
}

/** Straight pieces round a plug's circle, on paper and where its foam is checked. */
const ROUND = 24;

/** The mouth of a box in plan, round once: a slot's four corners, or a plug's circle. */
export function boxOutline(
  { shape, x, y, length, width }: BoxPlan,
  { back, front }: Pick<FinPlan, 'back' | 'front'>,
): [number, number][] {
  const size = Math.hypot(front[0] - back[0], front[1] - back[1]);
  const [dx, dy] = [(front[0] - back[0]) / size, (front[1] - back[1]) / size];
  const at = (along: number, out: number): [number, number] => [
    x + along * dx - out * dy,
    y + along * dy + out * dx,
  ];
  if (shape === 'plug')
    return Array.from({ length: ROUND }, (_, i) => {
      const a = (2 * Math.PI * i) / ROUND;
      return at((length / 2) * Math.cos(a), (width / 2) * Math.sin(a));
    });
  const [l, w] = [length / 2, width / 2];
  return [at(-l, -w), at(l, -w), at(l, w), at(-l, w)];
}
