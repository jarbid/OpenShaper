// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board of BoardCAD, Shape3D or SurfCAD, as the readers of their files give it, read for the conversion
 * (convert/old-board.ts): straight off its own lofted sections.
 */
import {
  getLength,
  getWidthAtPos,
  loftPoint,
  loftSection,
  tessellateBoard,
} from '@openshaper/kernel';
import type { BezierBoard, Vec2 } from '@openshaper/kernel';
import { CONVERSION } from '../clean/budget';
import { leftHalf } from '../convert/apart';
import { comesIn, isSquare, piecesOf, setsOut } from '../convert/chain-pieces';
import type { OldBoard, OldSection, XY } from '../convert/old-board';
import { finsFrom } from '../convert/old-fins';
import { TRIM } from '../params';
import type { Chain } from '../types';
import { panelCurve, sectionRail } from '../trim/station';

/** Points on half a section. */
const SAMPLES = 1200;
/** Half the stretch its outline's direction is read over, cm. */
const BESIDE = 0.05;

const turnOf = ([ax, ay]: XY, [bx, by]: XY): number =>
  Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));

/**
 * Its outline, with a corner where it turns by itself. What the file says of a knot does not count: a "smooth" one with
 * its handles on it is as sharp as any.
 */
function outlineOf({ outline: { knots } }: BezierBoard): Chain {
  const all = knots.map((k): readonly [XY, XY, XY] => [
    [k.tangentToPrev.x, k.tangentToPrev.y],
    [k.end.x, k.end.y],
    [k.tangentToNext.x, k.tangentToNext.y],
  ]);
  /** The way from or to `p`, by the nearest of the points beside it that is not `p` itself. */
  const way = (p: XY, beside: readonly XY[]): XY => {
    const q = beside.find(([x, y]) => x !== p[0] || y !== p[1]) ?? p;
    return [q[0] - p[0], q[1] - p[1]];
  };
  return {
    knots: all.map(([before, p, after], i) => {
      const [prev, next] = [all[i - 1], all[i + 1]];
      const [x, y] = prev ? way(p, [before, prev[2], prev[1]]) : [0, 0];
      const on = next ? way(p, [after, next[0], next[1]]) : ([0, 0] as const);
      return { p, in: before, out: after, smooth: turnOf([-x, -y], on) < CONVERSION.corner.turn };
    }),
  };
}

/** The radius of a corner that turns this much: the usual one, or less where that cuts off too much of it. */
function radiusOf(turn: number, usual: number): number {
  const { cut, least } = CONVERSION.corner;
  return Math.max(least, Math.min(usual, cut / (1 / Math.cos(turn / 2) - 1)));
}

export function readKernel(board: BezierBoard): OldBoard {
  const length = getLength(board);
  const pieces = piecesOf(outlineOf(board));
  // an outline may end beside the stringer: its end is then cut straight across
  const [first, last] = [pieces[0]![0]!, pieces.at(-1)!.at(-1)!];
  if (first[1] > 0) pieces.unshift([[first[0], 0], first]);
  if (last[1] > 0) pieces.push([last, [last[0], 0]]);
  const [start, end] = [setsOut(pieces[0]!), comesIn(pieces.at(-1)!)];
  const half = (x: number): number => getWidthAtPos(board, x) / 2;
  const fins = finsFrom(board.fins, length, half);
  return {
    length,
    pieces,
    corners: [
      isSquare(start)
        ? null
        : radiusOf(
            turnOf([-start[0], start[1]], start),
            start[0] < 0 ? TRIM.radiusCrotch : TRIM.radiusTail,
          ),
      ...pieces
        .slice(1)
        .map((p, i) => radiusOf(turnOf(comesIn(pieces[i]!), setsOut(p)), TRIM.radiusTail)),
      isSquare(end) ? null : radiusOf(turnOf(end, [-end[0], end[1]]), TRIM.radiusNose),
    ],
    at(place) {
      // at its very ends a section is a false one
      const x = Math.min(length - CONVERSION.inside, Math.max(CONVERSION.inside, place));
      const section = loftSection(board, x)!;
      const ring = Array.from({ length: 2 * SAMPLES + 1 }, (_, i) =>
        loftPoint(section, i / (2 * SAMPLES)),
      );
      const widest = ring.reduce((k, p, i) => (p.x > ring[k]!.x ? i : k), 0);
      const flat = (points: readonly Vec2[]) =>
        Float64Array.from(points.flatMap((p) => [p.x, p.y]));
      const lower = flat(ring.slice(0, widest + 1));
      const upper = flat(ring.slice(widest).reverse());
      const [a, b] = [Math.max(0, x - BESIDE), Math.min(length, x + BESIDE)];
      const slope = (half(b) - half(a)) / (b - a);
      const { recipe, deck, bottom } = sectionRail(lower, upper, 1 / Math.hypot(1, slope));
      const heights = {
        deck: panelCurve(upper, -1, deck.width),
        bottom: panelCurve(lower, 1, bottom.width),
      };
      const out = ring[widest]!.x;
      const height: OldSection['height'] = (which, y) => section.rocker + heights[which](y);
      return {
        half: out,
        edge: { deck: out - deck.width, bottom: out - bottom.width },
        height,
        rail: recipe,
        corner: { deck: height('deck', out), bottom: height('bottom', out) },
      };
    },
    contours: [],
    edges: [],
    ...(fins.set && { fins: fins.set }),
    leftOut: fins.leftOut,
    surface() {
      const mesh = tessellateBoard(board, { targetFaceSize: CONVERSION.measure.face });
      const up = (p: number): number => mesh.normals[3 * p + 2]!;
      const part = (p: number) =>
        up(p) > Math.SQRT1_2 ? 'deck' : up(p) < -Math.SQRT1_2 ? 'bottom' : 'rail';
      return leftHalf(mesh, part);
    },
  };
}
