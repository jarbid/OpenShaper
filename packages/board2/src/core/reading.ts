// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the stored numbers come to at a place on the board (docs/design/core-design.md, 2.1): read off the exact shape a
 * surface goes through, for a drawing that takes hold of them.
 */
import type { CurvesDraft } from './build';
import type { PanelName } from './heights';
import { ACROSS } from './section';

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

/** The rail at the share `s` of the half outline, from the nose. */
export function railAt({ shape }: Pick<CurvesDraft, 'shape'>, s: number): RailThere {
  const { controls, change } = shape.section(s);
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
