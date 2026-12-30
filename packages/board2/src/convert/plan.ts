// SPDX-License-Identifier: GPL-3.0-or-later
/** The old outline as the new board's: a curve through the fewest points for each of its smooth pieces. */
import { CONVERSION, CURVES_LIMITS } from '../clean/budget';
import { planThrough, readerOf } from '../core/curve';
import { planOf } from '../core/outline';
import { Refused } from '../core/refuse';
import type { OutlineCurve, OutlinePart, OutlinePoint } from '../core/types';
import { TRIM } from '../params';
import { comesIn, setsOut, turnOf } from './chain-pieces';
import type { OldBoard, XY } from './old-board';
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

/** The outline with each radius that has no room made smaller until it has, as the older engine does. */
function withRoom(outline: OutlineCurve, length: number): OutlineCurve {
  try {
    planOf(outline, length);
    return outline;
  } catch (e) {
    const far = ({ at }: OutlinePoint): number => Math.abs(at * length - (e as Refused).at!);
    const { least } = CONVERSION.corner;
    const large = outline.points.filter((p) => (p.corner ?? 0) > least);
    if (!(e instanceof Refused) || e.at === undefined || large.length === 0) throw e;
    const it = large.reduce((a, b) => (far(b) < far(a) ? b : a));
    const smaller = { ...it, corner: Math.max(least, it.corner! * TRIM.cornerShrink) };
    return withRoom(
      { ...outline, points: outline.points.map((p) => (p === it ? smaller : p)) },
      length,
    );
  }
}

/** The radii of the corners, none too small to be built: where one hardly turns, a larger radius looks the same. */
function radiiOf({ pieces, corners }: OldBoard): (number | null)[] {
  const { least, arc } = CONVERSION.corner;
  const ways = pieces.map((p) => [setsOut(p), comesIn(p)] as const);
  return corners.map((radius, k) => {
    if (radius === null) return null;
    const turn = turnOf(ways[k - 1]?.[1] ?? [0, 1], ways[k]?.[0] ?? [0, -1]);
    return Math.max(radius, least, arc / turn);
  });
}

export function outlineOf(old: OldBoard): OutlineCurve {
  const { pieces, length } = old;
  const corners = radiiOf(old);
  const points: OutlinePoint[] = [];
  pieces.forEach((piece, k) => {
    const square = [
      k === 0 && corners[0] === null,
      k === pieces.length - 1 && corners.at(-1) === null,
    ] as const;
    pointsOn(piece, square, length).forEach(([x, out], i, all) => {
      // a corner is the end of one piece and the start of the next
      if (k > 0 && i === 0) return;
      const corner = i === 0 ? corners[0] : i === all.length - 1 ? corners[k + 1] : null;
      points.push({ at: Number((x / length).toFixed(4)), out, ...(corner && { corner }) });
    });
  });
  return withRoom({ points, parts: partsOf(pieces) }, length);
}
