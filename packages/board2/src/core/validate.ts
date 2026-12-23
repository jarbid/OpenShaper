// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What a stored board must keep to before anything is built from it (docs/design/core-design.md, 3.3). A board
 * that breaks a rule is refused with the place, never corrected: a file is what the shaper saved. The outline's
 * own geometry (a radius with no room, a line over the stringer) is checked where it is worked out, outline.ts.
 */
import { makeCompatible, makeCurve } from '@openshaper/geom';
import { CURVES, CURVES_LIMITS } from '../clean/budget';
import { RAIL_LIMITS } from '../defaults';
import { alongBoard, rangeOf } from './curve';
import { placeOf, Refused } from './refuse';
import type { CrossLine, CurvePoints, CurvesBoard, OutlineCurve, RailCurves } from './types';

const points = (message: string, at?: number): Refused => new Refused('points', message, at);
const outline = (message: string, at?: number): Refused => new Refused('outline', message, at);

const mm = (cm: number): string => `${(10 * cm).toFixed(0)} mm`;

/** A curve along the board: from the tail to the nose, its points in order and not on top of each other. */
function checkCurve(name: string, curve: CurvePoints, length: number): void {
  if (curve.length < 2)
    throw points(`The ${name} needs at least two points: one at the tail and one at the nose.`);
  if (!curve.flat().every(Number.isFinite))
    throw points(`The ${name} has a point that is not a number.`);
  if (curve[0]![0] !== 0 || curve[curve.length - 1]![0] !== 1)
    throw points(`The ${name} must run from the tail to the nose.`);
  for (let i = 1; i < curve.length; i++) {
    const [a, b] = [curve[i - 1]![0] * length, curve[i]![0] * length];
    if (!(b - a >= CURVES_LIMITS.spacing))
      throw points(
        `Two points of the ${name} are too close together or out of order ${placeOf(b)}. Keep them at least ${mm(CURVES_LIMITS.spacing)} apart.`,
        b,
      );
  }
}

/** The lines beside a centre line: from the stringer outward, none on top of another. */
function checkLines(which: 'deck' | 'bottom', lines: readonly CrossLine[], length: number): void {
  if (lines.length === 0) throw points(`The ${which} needs at least one line beside the centre.`);
  let from = 0;
  lines.forEach(({ share, points: curve }, k) => {
    if (!(share - from >= CURVES_LIMITS.shares && share < CURVES.reach))
      throw points(
        `Line ${k + 1} of the ${which} is not clear of the one before it. Lines run from the centre outward.`,
      );
    from = share;
    checkCurve(`${which}'s line ${k + 1}`, curve, length);
  });
}

function checkOutline(o: OutlineCurve, length: number): void {
  const p = o.points;
  const last = p.length - 1;
  if (p.length < 2) throw outline('The outline needs a point at the tail and one at the nose.');
  if (!p.every((q) => [q.at, q.out, q.corner ?? 0].every(Number.isFinite)))
    throw outline('The outline has a point that is not a number.');
  if (p[0]!.out !== 0 || p[last]!.out !== 0)
    throw outline('The outline must start and end on the stringer.');
  if (Math.min(...p.map((q) => q.at)) !== 0 || Math.max(...p.map((q) => q.at)) !== 1)
    throw outline('The outline must reach from the tail to the nose.');
  p.forEach((q, i) => {
    const x = q.at * length;
    if (q.corner !== undefined && !(q.corner > 0))
      throw outline(`The corner ${placeOf(x)} has no radius.`, x);
    const before = p[i - 1];
    if (
      before &&
      !(Math.hypot((q.at - before.at) * length, q.out - before.out) >= CURVES_LIMITS.spacing)
    )
      throw outline(
        `Two points of the outline are too close together ${placeOf(x)}. Keep them at least ${mm(CURVES_LIMITS.spacing)} apart.`,
        x,
      );
  });
  const corners = p.slice(1, -1).filter((q) => q.corner !== undefined).length;
  if (o.parts.length !== corners + 1)
    throw outline(
      `The outline has ${corners + 1} smooth pieces between its corners, but ${o.parts.length} are named.`,
    );
  if (!o.parts.includes('rail')) throw outline('The outline has no rail.');
}

/** The rail's numbers in the words of the rail panel. */
const RAIL: Record<keyof RailCurves, string> = {
  band: "rail's band width",
  hardness: "rail's hardness",
  tuck: "rail's tuck",
  tuckShape: "rail's tuck shape",
  apex: "rail's apex",
};

/** Every rail number, all along its curve and not only at its points: a smooth curve can dip between two. */
function checkRail(rail: RailCurves, length: number): void {
  for (const name of Object.keys(RAIL) as (keyof RailCurves)[]) {
    checkCurve(RAIL[name], rail[name], length);
    const [low, high] = RAIL_LIMITS[name];
    const { least, most } = rangeOf(alongBoard(rail[name], length));
    const under = least[1] < low;
    if (!under && !(most[1] > high)) continue;
    const [x, value] = under ? least : most;
    throw new Refused(
      'rail',
      `The ${RAIL[name]} runs ${under ? `under ${low}` : `over ${high}`} ${placeOf(x)}, to ${value.toFixed(3)}. Move its points, or add one there.`,
      x,
    );
  }
}

/** The deck lies over the bottom all along the stringer. */
function checkStringer(board: CurvesBoard): void {
  const [deck, rocker] = makeCompatible([
    alongBoard(board.deck, board.length),
    alongBoard(board.rocker, board.length),
  ]).curves;
  const thickness = makeCurve({
    dim: 1,
    basis: deck!.basis,
    points: Array.from(
      { length: deck!.basis.count },
      (_, i) => deck!.cw[2 * i]! - rocker!.cw[2 * i]!,
    ),
  });
  const [x, value] = rangeOf(thickness).least;
  if (!(value > 0))
    throw new Refused(
      'heights',
      `The deck meets the bottom on the stringer ${placeOf(x)}. Make the board thicker there.`,
      x,
    );
}

/** Throws {@link Refused} where the board breaks a rule. */
export function checkBoard(board: CurvesBoard): void {
  const { length } = board;
  if (!(Number.isFinite(length) && length > 0)) throw points('The board has no length.');
  checkOutline(board.outline, length);
  checkCurve('rocker', board.rocker, length);
  checkCurve('deck', board.deck, length);
  checkLines('deck', board.deckLines, length);
  checkLines('bottom', board.bottomLines, length);
  checkRail(board.rail, length);
  checkStringer(board);
}
