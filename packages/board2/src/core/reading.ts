// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the stored numbers come to at a place on the board (docs/design/core-design.md, 2.1): read off the exact shape a
 * surface goes through, for a drawing that takes hold of them.
 */
import type { CurvesDraft, SideShape } from './build';
import { alongBoard, mix, readerOf } from './curve';
import type { PanelName } from './heights';
import { ACROSS } from './section';
import { otherAt, sideOf } from './sides';
import type { CurvesBoard, NotchEdge, Side } from './types';

/** The rail at one place of the outline. */
export interface RailThere {
  /** How far it reaches in from the outline on the deck and under the board, cm: as stored, or less where there is no room. */
  readonly band: number;
  readonly tuck: number;
  /** Where the bottom and the deck, carried on, would meet the outline, cm: the widest point is a share of the way up. */
  readonly low: number;
  readonly high: number;
  /** The angle at each of its joins, degrees: 0 where there is no hard edge. */
  readonly angle: Readonly<Record<PanelName, number>>;
}

/** The rail at the share `s` of the half outline, from the nose; `right`: of the right one, where the two sides differ. */
export function railAt({ shape }: Pick<CurvesDraft, 'shape'>, s: number, right = false): RailThere {
  const { controls, change } = ((right && shape.right) || shape).section(s);
  const last = ACROSS.count - 1;
  /** A join: how far in it is, its panel's slope on the way out, and the angle its edge adds. */
  const join = (at: number, beside: number) => {
    const [width, height] = [controls[2 * at]!, controls[2 * at + 1]!];
    const [run, rise] = [width - controls[2 * beside]!, controls[2 * beside + 1]! - height];
    const [edgeRun, edgeRise] = change
      ? [run - change[2 * beside]!, rise + change[2 * beside + 1]!]
      : [run, rise];
    const turn = Math.atan2(edgeRise, edgeRun) - Math.atan2(rise, run);
    return {
      width,
      corner: height + (rise / run) * width,
      angle: Math.abs(turn) * (180 / Math.PI),
    };
  };
  const [deck, bottom] = [join(0, 1), join(last, last - 1)];
  return {
    band: deck.width,
    tuck: bottom.width,
    low: bottom.corner,
    high: deck.corner,
    angle: { deck: deck.angle, bottom: bottom.angle },
  };
}

/** The width that the lines of the deck and the bottom are shares of, `x` cm from the tail. */
export function lineWidthAt({ shape }: Pick<CurvesDraft, 'shape'>, x: number): number {
  const out = new Float64Array(3);
  shape.width(x, out);
  return out[0]!;
}

/** Where one of the two widths of a notch's slope is taken hold of. */
export interface NotchHold {
  /** On the cut, cm, and which way is square to it into the board. */
  readonly x: number;
  readonly y: number;
  readonly nx: number;
  readonly ny: number;
  /** How far in the slope is asked to start there at a width of 0, cm, and how much further for each cm of it. */
  readonly from: number;
  readonly per: number;
}

/** The slope of a notch's edge, from above. */
export interface NotchSlope {
  /** Where it starts on the deck, and where it was asked to, from the tip to the middle: `[x0, y0, …]`, cm. */
  readonly line: readonly number[];
  readonly asked: readonly number[];
  /** The two widths that have room, cm, and how wide it is where the cut is deepest. */
  readonly reach: NotchEdge['reach'];
  readonly deepest: number;
  readonly holds: Readonly<Record<'tips' | 'middle', NotchHold>>;
}

/** How far in a rail is asked to start on the deck: so many cm at widths of 0, and so much more for each cm of the two. */
type Asked = Readonly<Record<'rail' | 'tips' | 'middle', number>>;

/** That of a side by itself, at the share s of its outline and x. */
function askedOn(
  board: CurvesBoard,
  side: Side,
  { notch }: SideShape,
): (s: number, x: number) => Asked {
  const band = readerOf(alongBoard(sideOf(board, side).rail.band, board.length));
  const d = new Float64Array(3);
  return (s, x) => {
    band(x, d);
    const { rail, tips, middle } = notch?.shares(s) ?? { rail: 1, tips: 0, middle: 0 };
    return { rail: rail * d[0]!, tips, middle };
  };
}

/**
 * The slope down into the notch, or null where the notch has no edge of its own; `right`: that of the right side, where
 * the two differ. Its y is outward.
 */
export function notchSlope(
  c: Pick<CurvesDraft, 'board' | 'shape' | 'outline' | 'right'>,
  right = false,
): NotchSlope | null {
  const { board, shape } = c;
  const on = (side: Side, half: SideShape, { outline }: Pick<CurvesDraft, 'outline'>) => ({
    half,
    outline,
    asked: askedOn(board, side, half),
  });
  const sides = [
    on('left', shape, c),
    ...(shape.right ? [on('right', shape.right, c.right!)] : []),
  ];
  const [own, other] = right ? sides.reverse() : sides;
  const { notch, section, plan } = own!.half;
  if (!board.notch || !notch) return null;
  const [tips, middle] = board.notch.reach;
  const askedAt = (s: number, x: number): Asked => {
    const a = own!.asked(s, x);
    if (!other) return a;
    // near the stringer the other side has a say
    const { t, there } = otherAt(s, plan.length, other.half.plan.length);
    const b = other.asked(there, x);
    const both = (of: keyof Asked): number => mix(a[of], b[of], t);
    return { rail: both('rail'), tips: both('tips'), middle: both('middle') };
  };
  const places = Array.from(own!.outline)
    .filter((s) => s >= notch.tip[1])
    .map((s) => {
      const { x, y, nx, ny, controls } = section(s);
      const { rail, ...share } = askedAt(s, x);
      return { x, y, nx, ny, width: controls[0]!, rail, share, most: notch.shares(s) };
    });
  const most = (of: 'tips' | 'middle') =>
    places.reduce((a, b) => (b.most[of] > a.most[of] ? b : a));
  const hold = (of: 'tips' | 'middle', other: number): NotchHold => {
    const { x, y, nx, ny, rail, share } = most(of);
    const from = rail + other * share[of === 'tips' ? 'middle' : 'tips'];
    return { x, y, nx, ny, from, per: share[of] };
  };
  return {
    line: places.flatMap(({ x, y, nx, ny, width }) => [x + width * nx, y + width * ny]),
    asked: places.flatMap(({ x, y, nx, ny, rail, share }) => {
      const width = rail + share.tips * tips + share.middle * middle;
      return [x + width * nx, y + width * ny];
    }),
    reach: notch.reach,
    deepest: most('middle').width,
    holds: { tips: hold('tips', middle), middle: hold('middle', tips) },
  };
}
