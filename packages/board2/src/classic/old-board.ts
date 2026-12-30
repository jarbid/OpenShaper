// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board of BoardCAD, Shape3D or SurfCAD, as the readers of their files give it, read for the conversion
 * (convert/old-board.ts): straight off its own lofted sections.
 */
import {
  csWidth,
  getLength,
  getWidthAtPos,
  loftPoint,
  loftSection,
  tessellateBoard,
} from '@openshaper/kernel';
import type { BezierBoard, Vec2 } from '@openshaper/kernel';
import { CONVERSION } from '../clean/budget';
import { leftHalf } from '../convert/apart';
import {
  comesIn,
  isSquare,
  onceEach,
  piecesOf,
  setsOut,
  toStringer,
  turnOf,
} from '../convert/chain-pieces';
import type { OldBoard, OldSection, XY } from '../convert/old-board';
import { finsFrom } from '../convert/old-fins';
import { cutAway, roundCut } from '../convert/tail-cut';
import { TRIM } from '../params';
import { panelCurve, sectionRail } from '../trim/station';
import { chainOf, namesOf, tailCutIn } from './layers';
import type { Layer } from './layers';

/** Points on half a section. */
const SAMPLES = 1200;
/** Half the stretch its outline's direction is read over, cm. */
const BESIDE = 0.05;

/** The radius of a corner that turns this much: the usual one, or less where that cuts off too much of it. */
const radiusOf = (turn: number, usual: number): number =>
  Math.min(usual, CONVERSION.corner.cut / (1 / Math.cos(turn / 2) - 1));

/** The board without the sections that its engine cannot widen, such as one that a file has at the very tip of a round tail. */
const withShape = (board: BezierBoard): BezierBoard => ({
  ...board,
  crossSections: board.crossSections.filter(
    (s, i, { length }) => i === 0 || i === length - 1 || csWidth(s) >= CONVERSION.narrow,
  ),
});

/**
 * `layers`: the 3D layers of a Shape3D board, which its own curves know nothing of. `cut`: the one of them that is a cut
 * through its tail.
 */
export function readKernel(
  from: BezierBoard,
  layers: readonly Layer[] = [],
  cut = tailCutIn(from, layers),
): OldBoard {
  const board = withShape(from);
  const length = getLength(board);
  // both of its ends on the stringer
  const back = (p: readonly XY[]): readonly XY[] => [...p].reverse();
  const [first, ...rest] = piecesOf(onceEach(chainOf(board.outline)));
  const started = [...toStringer(back(first!)).map(back).reverse(), ...rest];
  const whole = [...started.slice(0, -1), ...toStringer(started.at(-1)!)];
  const round = cut && roundCut(cut.edge, whole);
  const pieces = round ?? whole;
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
        corner: { deck: section.rocker + deck.shoulder, bottom: section.rocker + bottom.shoulder },
      };
    },
    contours: [],
    edges: [],
    ...(fins.set && { fins: fins.set }),
    leftOut: [
      ...namesOf(board, round ? layers.filter((l) => l !== cut!.layer) : layers),
      ...fins.leftOut,
    ],
    // these boards are cut square there
    notch: CONVERSION.notch,
    ...(round && { uncut: () => readKernel(from, layers, null) }),
    surface() {
      const mesh = tessellateBoard(board, { targetFaceSize: CONVERSION.measure.face });
      const up = (p: number): number => mesh.normals[3 * p + 2]!;
      const part = (p: number) =>
        up(p) > Math.SQRT1_2 ? 'deck' : up(p) < -Math.SQRT1_2 ? 'bottom' : 'rail';
      const half = leftHalf(mesh, part);
      return round ? cutAway(half, cut!.edge) : half;
    },
  };
}
