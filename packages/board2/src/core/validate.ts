// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What a stored board must keep to before anything is built from it (docs/design/core-design.md, 3.3). A board
 * that breaks a rule is refused with the place, never corrected: a file is what the shaper saved. The outline's
 * own geometry (a radius with no room, a line over the stringer) is checked where it is worked out, outline.ts.
 */
import { makeCompatible, makeCurve } from '@openshaper/geom';
import { CURVES, CURVES_LIMITS } from '../clean/budget';
import { RAIL_LIMITS } from '../defaults';
import { checkChannels } from './channels';
import { alongBoard, rangeOf } from './curve';
import { checkNotch } from './notch';
import { atLeast, mm, onSide, placeOf, Refused } from './refuse';
import type {
  Contour,
  CrossLine,
  CurvePoints,
  CurvesBoard,
  FinSet,
  HardEdge,
  OutlineCurve,
  Places,
  RailCurves,
} from './types';

const points = (message: string, at?: number): Refused => new Refused('points', message, at);
const outline = (message: string, at?: number): Refused => new Refused('outline', message, at);

/** Checks a part of which the right side may have one of its own. Then a refusal names the side. */
function checkEach<T>(left: T, right: T | undefined, check: (own: T) => void): void {
  if (right === undefined) return check(left);
  onSide('left', () => check(left));
  onSide('right', () => check(right));
}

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
    if (!atLeast(b - a, CURVES_LIMITS.spacing))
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
    if (!(atLeast(share - from, CURVES_LIMITS.shares) && share < CURVES.reach))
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
  p.forEach((q, i) => {
    const x = q.at * length;
    if (q.corner !== undefined && !(q.corner > 0))
      throw outline(`The corner ${placeOf(x)} has no radius.`, x);
    const before = p[i - 1];
    if (
      before &&
      !atLeast(Math.hypot((q.at - before.at) * length, q.out - before.out), CURVES_LIMITS.spacing)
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

/** The two sides of the outline together: from the tail to the nose, and at both ends one point on the stringer. */
function checkMeeting(left: OutlineCurve, right: OutlineCurve, length: number): void {
  const places = [...left.points, ...right.points].map((p) => p.at);
  if (Math.min(...places) !== 0 || Math.max(...places) !== 1)
    throw outline('The outline must reach from the tail to the nose.');
  for (const end of ['tail', 'nose'] as const) {
    const [p, q] = [left, right].map((o) => o.points[end === 'tail' ? 0 : o.points.length - 1]!);
    if (p!.at !== q!.at || p!.corner !== q!.corner)
      throw outline(
        `The two sides of the outline do not meet on the stringer at the ${end}.`,
        p!.at * length,
      );
  }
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
    const under = !atLeast(least[1], low);
    if (!under && atLeast(high, most[1])) continue;
    const [x, value] = under ? least : most;
    throw new Refused(
      'rail',
      `The ${RAIL[name]} runs ${under ? `under ${low}` : `over ${high}`} ${placeOf(x)}, to ${value.toFixed(3)}. Move its points, or add one there.`,
      x,
    );
  }
}

/** What is wrong with something that comes in and goes along the board, and where: a share of its length. */
type Wrong = (message: string, at?: number) => Refused;

/** Its four places: in order, and at least `least` cm to come in and to fade. */
function checkPlaces(places: Places, length: number, least: number, wrong: Wrong): void {
  const [start, full, fade, end] = places;
  if (!places.every(Number.isFinite)) throw wrong('has a number that is missing.');
  if (!(0 <= start && start <= full && full <= fade && fade <= end && end <= 1))
    throw wrong(
      'has its places out of order. From tail to nose: where it starts, is full, fades and ends.',
    );
  if (full > 0 && !atLeast((full - start) * length, least))
    throw wrong(
      `comes in too suddenly ${placeOf(start * length)}. Give it at least ${mm(least)}.`,
      start,
    );
  if (fade < 1 && !atLeast((end - fade) * length, least))
    throw wrong(
      `fades out too suddenly ${placeOf(fade * length)}. Give it at least ${mm(least)}.`,
      fade,
    );
}

const CONTOUR = { concave: 'concave', double: 'double concave', vee: 'vee' } as const;

/**
 * The contours of the bottom: each a depth, wide enough, with room to come in and fade. They may lie over each other. Of
 * channels there is one set to a side.
 */
function checkContours(contours: readonly Contour[], length: number): void {
  const { fade, wide, keel } = CURVES_LIMITS.contour;
  const sets = contours.filter((c) => c.kind === 'channels');
  if (['left', 'right'].some((side) => sets.filter((c) => (c.side ?? side) === side).length > 1))
    throw new Refused('contours', 'A side has one set of channels. Change the one it has.');
  for (const c of contours) {
    if (c.kind === 'channels') {
      checkCurve("channels' depth", c.depth, length);
      checkChannels(c, length);
      continue;
    }
    const wrong: Wrong = (message, at) =>
      new Refused('contours', `The ${CONTOUR[c.kind]} ${message}`, at && at * length);
    checkCurve(`${CONTOUR[c.kind]}'s depth`, c.depth, length);
    if (!c.depth.every(([, depth]) => depth >= 0)) throw wrong('has a depth under 0.');
    checkPlaces(c.places, length, fade, wrong);
    const [inner, outer, least] =
      c.kind === 'vee'
        ? [0, c.keel, keel]
        : c.kind === 'concave'
          ? [0, c.out, wide]
          : [c.from, c.to, wide];
    if (!(inner >= 0 && atLeast(outer - inner, least) && atLeast(CURVES.reach, outer)))
      throw wrong(
        c.kind === 'vee'
          ? `has a keel that is not between ${keel} and ${CURVES.reach} of the width.`
          : `is too narrow or too wide. A hollow is at least ${wide} of the width, from the stringer out.`,
      );
  }
}

/** The hard edges: each with its places in order and room to come in and fade, and none over another on its side. */
function checkEdges(edges: readonly HardEdge[], length: number): void {
  const wrongWith =
    ({ seam, side }: HardEdge): Wrong =>
    (message, at) =>
      new Refused(
        'edges',
        `The ${side ? `${side} side's ` : ''}hard edge at the ${seam} ${message}`,
        at && at * length,
      );
  for (const e of edges) {
    const wrong = wrongWith(e);
    if (!Number.isFinite(e.hard)) throw wrong('has a number that is missing.');
    if (!(e.hard >= 0 && e.hard <= 1))
      throw wrong(`cannot be ${e.hard} hard: 0 is smooth and 1 is fully hard.`);
    checkPlaces(e.places, length, CURVES_LIMITS.fade, wrong);
  }
  for (const side of ['left', 'right'] as const)
    for (const seam of ['deck', 'bottom'] as const) {
      const along = edges
        .filter((e) => e.seam === seam && (e.side ?? side) === side)
        .sort((a, b) => a.places[0] - b.places[0] || a.places[3] - b.places[3]);
      along.slice(1).forEach((e, i) => {
        if (!atLeast((e.places[0] - along[i]!.places[3]) * length, 0))
          throw wrongWith(e)(
            `lies over another one ${placeOf(e.places[0] * length)}. Move them apart, or make them one.`,
            e.places[0],
          );
      });
    }
}

/** The most a fin turns or leans, degrees: a splayed keel stands at about half of it. */
const MOST_TURN = 45;

/** The fins: each on the board, with a size and an angle a fin can have. */
function checkFins({ fins }: FinSet, length: number): void {
  fins.forEach(({ where, at, inset, base, depth, sweep, toe, cant }, k) => {
    const wrong = (message: string): Refused =>
      new Refused('fins', `Fin ${k + 1} ${message}`, Number.isFinite(at) ? at * length : undefined);
    if (![at, inset, base, depth, sweep, toe, cant].every(Number.isFinite))
      throw wrong('has a number that is missing.');
    if (!(base > 0 && depth > 0)) throw wrong('has no size.');
    if (!(at >= 0 && atLeast(length - (at * length + base), 0)))
      throw wrong('is not on the board.');
    if (where === 'centre' ? inset !== 0 : !(inset >= 0))
      throw wrong(
        'is off its place. A centre fin is on the stringer, the others inside the outline.',
      );
    if (![sweep, toe, cant].every((a) => Math.abs(a) <= MOST_TURN))
      throw wrong(`turns or leans over ${MOST_TURN} degrees.`);
  });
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
  const { length, right } = board;
  if (!(Number.isFinite(length) && length > 0)) throw points('The board has no length.');
  const outlines = [board.outline, right?.outline ?? board.outline] as const;
  checkEach(board.outline, right?.outline, (o) => checkOutline(o, length));
  checkMeeting(...outlines, length);
  checkCurve('rocker', board.rocker, length);
  checkCurve('deck', board.deck, length);
  checkLines('deck', board.deckLines, length);
  checkLines('bottom', board.bottomLines, length);
  checkEach(board.rail, right?.rail, (r) => checkRail(r, length));
  checkContours(board.contours ?? [], length);
  checkEdges(board.edges, length);
  if (board.notch) checkNotch(board.notch, outlines, length);
  if (board.fins) checkFins(board.fins, length);
  checkStringer(board);
}
