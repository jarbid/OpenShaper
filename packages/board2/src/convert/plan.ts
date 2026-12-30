// SPDX-License-Identifier: GPL-3.0-or-later
/** The old outline as the new board's: a curve through the fewest points for each of its smooth pieces. */
import { CONVERSION, CURVES_LIMITS } from '../clean/budget';
import { planThrough, readerOf } from '../core/curve';
import { planOf, plansOf } from '../core/outline';
import { Refused } from '../core/refuse';
import type { OutlineCurve, OutlinePart, OutlinePoint } from '../core/types';
import { TRIM } from '../params';
import { comesIn, isSquare, setsOut, turnOf, turnsOver } from './chain-pieces';
import type { OldBoard, OldSide, XY } from './old-board';
import { fewest } from './places';

/** Places on a new piece that are compared with the old one. */
const COMPARED = 200;

const between = ([ax, ay]: XY, [bx, by]: XY): number => Math.hypot(bx - ax, by - ay);

/** How far `p` is from the straight line between `a` and `b`. */
function fromLine(p: XY, a: XY, b: XY): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
  const s = Math.min(1, Math.max(0, t));
  return Math.hypot(a[0] + s * dx - p[0], a[1] + s * dy - p[1]);
}

/**
 * How far along a piece each of its points is, 0 to 1: half by the way there and half by how far it has turned, since a
 * round nose is short and turns most.
 */
function placesOn(piece: readonly XY[]): number[] {
  const way = [0];
  const turn = [0];
  const heading = (i: number): number =>
    Math.atan2(piece[i]![1] - piece[i - 1]![1], piece[i]![0] - piece[i - 1]![0]);
  for (let i = 1; i < piece.length; i++) {
    way.push(way[i - 1]! + between(piece[i - 1]!, piece[i]!));
    const by = i === 1 ? 0 : heading(i) - heading(i - 1);
    turn.push(turn[i - 1]! + Math.abs(Math.atan2(Math.sin(by), Math.cos(by))));
  }
  const [all, turned] = [way.at(-1)!, turn.at(-1)!];
  return way.map((w, i) =>
    turned > CONVERSION.square ? (w / all + turn[i]! / turned) / 2 : w / all,
  );
}

/**
 * The ends of a piece and those of its points that may be the new one's: any two have more than the room the engine asks for
 * between them, so whichever are taken do.
 */
function withSpace(piece: readonly XY[]): XY[] {
  const some = [piece[0]!, piece.at(-1)!];
  for (const p of piece)
    if (some.every((q) => between(p, q) >= 2 * CURVES_LIMITS.spacing)) some.splice(-1, 0, p);
  return some;
}

/** The points of one piece. `square`: whether it crosses the stringer squarely at its first and its last point. */
function pointsOn(piece: readonly XY[], square: readonly [boolean, boolean], length: number): XY[] {
  const some = withSpace(piece);
  const at = placesOn(some);
  const round = (v: number, digits: number): number => Number(v.toFixed(digits));
  /** The points at these places, each another one: where it turns at once, several places are at one point. */
  const pointsAt = (places: readonly number[]): XY[] => {
    const last = places.length - 1;
    let k = -1;
    return places.map((p, i) => {
      const there = at.findIndex((a) => a >= p);
      const free = some.length - 1 - (last - i);
      k = Math.max(k + 1, Math.min(there < 0 ? free : there, free));
      const [x, y] = some[k]!;
      return [round(x / length, 4) * length, round(y, 3)];
    });
  };
  const widest = some.reduce((k, p, i) => (p[1] > some[k]![1] ? i : k), 0);
  const inside = widest > 0 && widest < some.length - 1;
  const d = new Float64Array(6);
  const places = fewest({
    miss: (places) => {
      const curve = planThrough(pointsAt(places), square);
      const read = readerOf(curve);
      const end = curve.basis.domain[1];
      let i = 1;
      let most = 0;
      for (let k = 1; k < COMPARED; k++) {
        read((k / COMPARED) * end, d);
        const p: XY = [d[0]!, d[1]!];
        let least = fromLine(p, piece[i - 1]!, piece[i]!);
        // the nearest of the old one's lines is this one or one further on
        for (let j = i + 1; j < piece.length; j++) {
          const next = fromLine(p, piece[j - 1]!, piece[j]!);
          if (next > least) break;
          [least, i] = [next, j];
        }
        most = Math.max(most, least);
      }
      return most;
    },
    kept: CONVERSION.kept,
    apart: CONVERSION.piece,
    most: Math.min(CONVERSION.most, some.length),
    ...(inside && { fixed: round(at[widest]!, 4) }),
  });
  return pointsAt(places);
}

/** What the pieces are to a shaper: a piece that runs more across the board than along it is an end's own edge. */
function partsOf(pieces: readonly (readonly XY[])[]): OutlinePart[] {
  const rail = pieces.map((p) => {
    const [a, b] = [p[0]!, p.at(-1)!];
    return b[0] - a[0] > Math.abs(b[1] - a[1]);
  });
  const [first, last] = [rail.indexOf(true), rail.lastIndexOf(true)];
  return rail.map((_, i) => (i < first ? 'tail' : i > last ? 'nose' : 'rail'));
}

type Outline = Pick<OldBoard, 'pieces' | 'corners'>;

/** What an outline turns by at each of its corners beside the stringer, radians. */
const turnsOf = (pieces: Outline['pieces']): number[] =>
  pieces.slice(1).map((p, k) => turnOf(comesIn(pieces[k]!), setsOut(p)));

/**
 * The radii of the corners, none too small to be built: where one hardly turns, a larger radius looks the same. `other`: the
 * pieces it goes on into over the stringer.
 */
function radiiOf({ pieces, corners }: Outline, other: Outline['pieces']): (number | null)[] {
  const { least, arc } = CONVERSION.corner;
  const [tail, nose] = turnsOver(pieces, other);
  return [tail, ...turnsOf(pieces), nose].map((turn, k) => {
    const radius = corners[k]!;
    return radius === null ? null : Math.max(radius, least, arc / turn);
  });
}

/** A curve through each of the pieces. `other`: those of the other side, or the same ones again. */
function curveOf(
  { pieces, corners: radii }: Outline,
  other: Outline['pieces'],
  length: number,
): OutlineCurve {
  const corners = radiiOf({ pieces, corners: radii }, other);
  const points: OutlinePoint[] = [];
  pieces.forEach((piece, k) => {
    const square = [
      k === 0 && corners[0] === null && isSquare(setsOut(piece)),
      k === pieces.length - 1 && corners.at(-1) === null && isSquare(comesIn(piece)),
    ] as const;
    pointsOn(piece, square, length).forEach(([x, out], i, all) => {
      // a corner is the end of one piece and the start of the next
      if (k > 0 && i === 0) return;
      const corner = i === 0 ? corners[0] : i === all.length - 1 ? corners[k + 1] : null;
      points.push({ at: Number((x / length).toFixed(4)), out, ...(corner && { corner }) });
    });
  });
  return { points, parts: partsOf(pieces) };
}

/** The left outline, and the right one if that is another. */
type Outlines = readonly [OutlineCurve, OutlineCurve?];

/** The outlines with each radius that has no room made smaller until it has, as the older engine does. */
function withRoom(outlines: Outlines, length: number): Outlines {
  const [left, right] = outlines;
  const both = right ? [left, right] : [left];
  try {
    if (right) plansOf([left, right], length);
    else planOf(left, length);
    return outlines;
  } catch (e) {
    const far = ({ at }: OutlinePoint): number => Math.abs(at * length - (e as Refused).at!);
    const { least } = CONVERSION.corner;
    const large = both.flatMap((o) => o.points.filter((p) => (p.corner ?? 0) > least));
    if (!(e instanceof Refused) || e.at === undefined || large.length === 0) throw e;
    const it = large.reduce((a, b) => (far(b) < far(a) ? b : a));
    const corner = Math.max(least, it.corner! * TRIM.cornerShrink);
    // on the stringer the two sides have one corner
    const isIt = (p: OutlinePoint): boolean =>
      p === it || (p.out === 0 && it.out === 0 && p.at === it.at);
    const [first, second] = both.map((o) => ({
      ...o,
      points: o.points.map((p) => (isIt(p) ? { ...p, corner } : p)),
    }));
    return withRoom([first!, second], length);
  }
}

/** Whether somewhere one outline is farther from another than a new one may be from its old one. */
const leaves = (one: OldSide['pieces'], other: OldSide['pieces']): boolean =>
  one.flat().some(
    (p) =>
    other.every((piece) => piece.slice(1).every((q, i) => fromLine(p, piece[i]!, q) > CONVERSION.kept)), // prettier-ignore
  );

/** How far each corner beside the stringer is rounded off, cm. */
function cutsOf(outline: Outline): number[] {
  const radii = radiiOf(outline, outline.pieces);
  return turnsOf(outline.pieces).map((turn, k) => radii[k + 1]! * (1 / Math.cos(turn / 2) - 1));
}

/** Whether the corners of two outlines that lie on each other are not the same. */
function roundsOther(one: Outline, other: Outline): boolean {
  const [a, b] = [cutsOf(one), cutsOf(other)];
  return a.length !== b.length || a.some((cut, k) => Math.abs(cut - b[k]!) > CONVERSION.kept);
}

/** The outline, and the right side's own if that is another. */
export function outlinesOf({
  right,
  length,
  ...left
}: Outline & { readonly length: number; readonly right?: Outline }): Outlines {
  const other = right?.pieces ?? left.pieces;
  const own =
    right && (leaves(other, left.pieces) || leaves(left.pieces, other) || roundsOther(left, right));
  return withRoom(
    [curveOf(left, other, length), own ? curveOf(right, left.pieces, length) : undefined],
    length,
  );
}
