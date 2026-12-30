// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board cut across, as pure functions: the points on it to take hold of, what a pointer is on, the drawing, and the
 * tape that marks the cut on the board in 3D. The line is the engine's own section of the surface. Heights are over the
 * rocker there. One side is drawn to be edited, the other is its mirror, or where the sides differ the other side.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import {
  worldToScreen,
  type Bounds,
  type ScreenPoint,
  type Viewport,
} from '@openshaper/render2d/viewport';
import type { SurfaceMark } from '@openshaper/render3d/surface-view';
import {
  APART,
  boardWidth,
  placesOf,
  sectionValue,
  type RailNumber,
  type SectionCurve,
} from '@openshaper/store/curves';
import { fmtLen, type LengthUnit } from '../lengths';
import { placeOf, samePoint, type BoardPoint, type CutPoint } from './board-points';
import { readChannelDepth, readContours, readCurve, READER } from './engine';
import { INK, drawGhost, drawHandle, drawNote, drawPaper, trace } from './paper';
import { deckOverRocker } from './side-view';
import type { CutView } from './use-curves-surface';

/** Where less than this share of a width has room, a panel says so. */
export const FITS = 0.95;

/** The part a drawing of a cut is there to shape. */
export type CutPart = 'deck' | 'rail' | 'bottom';

/** The cut stays this far from the board's ends, cm: at the end itself there is nothing to see. */
const INSIDE = 1;

/** `at` held on the board. */
export const holdCut = ({ length }: CurvesBoard, at: number): number =>
  Math.min(1 - INSIDE / length, Math.max(INSIDE / length, at));

/** The same for a hand that slides the cut: where the part has points, a place that near takes it. */
export function slideCut(board: CurvesBoard, part: CutPart, at: number): number {
  const held = holdCut(board, at);
  const near = placesOf(board, part).find((p) => Math.abs(p - held) * board.length < APART);
  return near ?? held;
}

/** How high the rocker is at the cut, cm. */
const footOf = ({ board, at }: CutView): number => readCurve(board.rocker, board.length)(at);

/** How far out its half reaches at the cut, cm. */
export const halfWidthAt = ({ line }: CutView): number =>
  line.reduce((most, v, i) => (i % 2 === 0 ? Math.max(most, v) : most), 0);

/** Behind a notch the board is two tips, and the line goes once round the one. */
const isTip = ({ line }: CutView): boolean => line[0]! > 0 && line[0] === line.at(-2);

/**
 * The points of a part on a cut: the deck's lines, the rail's two sides and its widest point, or the lines of the bottom's
 * own shape, which its contours are cut into.
 */
export function cutPoints(cut: CutView, part: CutPart): readonly CutPoint[] {
  const { board, at, line, width, rail } = cut;
  if (!rail) return [];
  const point = (
    of: SectionCurve,
    way: CutPoint['way'],
    [from, per]: readonly [number, number],
    beside: number,
  ): CutPoint => ({ curve: 'cut', of, at, way, from, per, beside });
  if (part !== 'rail') {
    const thick = deckOverRocker(board, at);
    const [lines, up, end] =
      part === 'deck'
        ? [board.deckLines, [thick, -thick] as const, rail.deckEnd]
        : [board.bottomLines, [0, 1] as const, 0];
    const [inner, outer] = [line[2 * end]!, line[2 * rail.widest]!];
    return lines.flatMap(({ share }, k) => {
      const out = share * width;
      return out > inner && out < outer ? [point({ part, line: k }, 'up', up, -out)] : [];
    });
  }
  const foot = footOf(cut);
  const out = (i: number): number => line[2 * i]!;
  const high = (i: number): number => line[2 * i + 1]! - foot;
  const edge = out(rail.widest);
  // a width is square to the outline, which a cut goes through at a slant, and near an end there may be room for less
  const side = (name: 'band' | 'tuck', i: number): CutPoint => {
    const per = (out(i) - edge) / sectionValue(board, { part, name }, at, READER);
    return point({ part, name }, 'out', [-edge, -per], high(i));
  };
  return [
    side('band', rail.deckEdge),
    point({ part, name: 'apex' }, 'up', [rail.low - foot, rail.high - rail.low], -edge),
    side('tuck', rail.bottomEdge),
  ];
}

/** The point of `points` under `at`, within `reach` px; the nearest. */
export function cutPointAt(
  points: readonly CutPoint[],
  board: CurvesBoard,
  vp: Viewport,
  at: ScreenPoint,
  reach: number,
): CutPoint | null {
  let found: CutPoint | null = null;
  let least = reach;
  for (const point of points) {
    const p = worldToScreen(vp, placeOf(board, point));
    const off = Math.hypot(p.x - at.x, p.y - at.y);
    if (off <= least) [found, least] = [point, off];
  }
  return found;
}

/** A widest point as shapers say it, what is over it to what is under it: 0.4 of the way up is "60/40". */
export const apexText = (apex: number): string => {
  const under = Math.round(100 * apex);
  return `${100 - under}/${under}`;
};

/** The rail's numbers as they are said. */
export const RAIL_WORDS: Readonly<Record<RailNumber, string>> = {
  band: 'Rail on the deck',
  hardness: 'Fullness on the deck',
  tuck: 'Tuck',
  tuckShape: 'Fullness underneath',
  apex: 'Widest point',
};

/** What a chosen point says. */
export function pointNote({ board }: CutView, { of, at }: CutPoint, units: LengthUnit): string {
  const value = sectionValue(board, of, at, READER);
  if (of.part === 'rail') {
    const said = of.name === 'apex' ? apexText(value) : fmtLen(value, units);
    return `${RAIL_WORDS[of.name]} ${said}`;
  }
  const drop = of.part === 'deck' ? value * deckOverRocker(board, at) : -value;
  return `${fmtLen(Math.abs(drop), units)} ${drop < 0 ? 'over' : 'under'} the middle`;
}

/** The rail is seen through a window as high as this share of the board's thickness, from so far in to so far out, cm. */
const RAIL_WINDOW = { high: 0.85, in: 12, out: 1 } as const;

/** What a drawing shows when it is fitted: the whole board, or the rail there. Either is one size wherever the cut is. */
export function cutBounds(cut: CutView, part: CutPart): Bounds {
  const { board, line, rail } = cut;
  const { length, rocker, deck } = board;
  const [low, high] = [readCurve(rocker, length), readCurve(deck, length)];
  const thickest = Math.max(...deck.map(([at]) => high(at) - low(at)));
  if (part === 'rail' && rail) {
    const out = line[2 * rail.widest]!;
    const middle = (rail.low + rail.high) / 2 - footOf(cut);
    const reach = (RAIL_WINDOW.high * thickest) / 2;
    const [near, far] = [-out - RAIL_WINDOW.out, -out + RAIL_WINDOW.in];
    // the right rail is on the right
    const [minX, maxX] = cut.mirrored ? [-far, -near] : [near, far];
    return { minX, maxX, minY: middle - reach, maxY: middle + reach };
  }
  const half = boardWidth(board, READER) / 2;
  const other = cut.across ? boardWidth(cut.across.board, READER) / 2 : half;
  const [left, right] = cut.mirrored ? [other, half] : [half, other];
  return { minX: -left, maxX: right, minY: 0, maxY: thickest };
}

/** What the drawing is fitted for: the rail is somewhere else in every cut. */
export const cutFrame = (cut: CutView, part: CutPart): number => (part === 'rail' ? cut.at : 0);

/** Less than this between the bottom's own shape and its contours is none, cm. */
const SEEN = 0.005;

/**
 * What the card in hand does to the bottom at the cut, out to the rail. `contour`: its number where the card is one of
 * channels, and then it is what they cut; else it is the concaves and vees, all together. `own` is the bottom without
 * them there, and `most` where they are furthest from it.
 */
export function hollowAt(
  { board, at, line, width, rail }: CutView,
  contour?: number,
): {
  readonly own: readonly (readonly [out: number, up: number])[];
  /** Its point of the cut, and how deep it is there, cm. */
  readonly most: readonly [i: number, depth: number];
} | null {
  if (!rail || !board.contours) return null;
  const x = at * board.length;
  const set = contour === undefined ? undefined : board.contours[contour];
  const channels = set?.kind === 'channels' ? readChannelDepth(board, set) : null;
  const added = readContours(board);
  const depths = Array.from({ length: rail.bottomEdge + 1 }, (_, i) =>
    channels ? channels.at(x, line[2 * i]!) : added(x, line[2 * i]! / width),
  );
  const i = depths.reduce((best, d, k) => (Math.abs(d) > Math.abs(depths[best]!) ? k : best), 0);
  if (Math.abs(depths[i]!) < SEEN) return null;
  return {
    own: depths.map((d, k) => [line[2 * k]!, line[2 * k + 1]! - d] as const),
    // a channel's own depth, which no point of the drawing need be on
    most: [i, channels ? channels.deepest(x) : Math.abs(depths[i]!)],
  };
}

export interface CutScene {
  readonly cut: CutView;
  readonly part: CutPart;
  readonly points: readonly CutPoint[];
  readonly vp: Viewport;
  readonly width: number;
  readonly height: number;
  readonly chosen: BoardPoint | null;
  readonly units: LengthUnit;
  /** The points are drawn: the board can be edited here. */
  readonly editable: boolean;
  /** The chosen contour of the bottom, by its number in the board's list. */
  readonly contour?: number | undefined;
  /** Another board cut as far from its tail, to compare with. */
  readonly ghost?: CutView | null | undefined;
}

/** The room at the foot of the drawing for the line under it, px. */
const CAPTION = 34;

/** Where the depth of a hollow is written: under both of its lines. */
const under = (a: ScreenPoint, b: ScreenPoint): ScreenPoint => ({
  x: a.x,
  y: Math.max(a.y, b.y) + 20,
});

export function drawCut(ctx: CanvasRenderingContext2D, s: CutScene): void {
  const { cut, part, points, vp, width, height, chosen, units, editable, ghost, contour } = s;
  const { board, rail } = cut;
  drawPaper(ctx, vp, width, height);
  // the half in hand is on the left (1) or the right (-1) of the drawing
  const hand = cut.mirrored ? -1 : 1;
  const on = (foot: number, sign: number, y: number, z: number): ScreenPoint =>
    // seen from the tail, so the board's left, where y is plus, is on the left
    worldToScreen(vp, { x: -sign * y, y: z - foot });
  // one half of a cut, each board's rocker at the same height
  const halfAt = (of: CutView, sign: number): ScreenPoint[] => {
    const foot = footOf(of);
    return Array.from({ length: of.line.length / 2 }, (_, i) =>
      on(foot, sign, of.line[2 * i]!, of.line[2 * i + 1]!),
    );
  };
  // both halves: the one in hand, and across the stringer from it its mirror or the other side
  const halves = (of: CutView): [ScreenPoint[], ScreenPoint[]] => [
    halfAt(of, hand),
    halfAt(of.across ?? of, -hand),
  ];
  if (ghost) for (const half of halves(ghost)) drawGhost(ctx, half);
  const [side, mirror] = halves(cut);
  if (side.length === 0 && mirror.length === 0) return;
  ctx.beginPath();
  if (isTip(cut) || isTip(cut.across ?? cut)) {
    trace(ctx, side);
    trace(ctx, mirror);
  } else trace(ctx, [...side, ...[...mirror].reverse()]);
  ctx.fillStyle = INK.fill;
  ctx.fill();

  const stroke = (path: readonly ScreenPoint[], colour: string, wide: number): void => {
    ctx.beginPath();
    trace(ctx, path);
    ctx.strokeStyle = colour;
    ctx.lineWidth = wide;
    ctx.stroke();
  };
  if (part === 'bottom')
    for (const [of, sign, half] of [
      [cut, hand, side],
      [cut.across ?? cut, -hand, mirror],
    ] as const) {
      const hollow = hollowAt(of, contour);
      if (!hollow) continue;
      const { own, most } = hollow;
      const flat = own.map(([y, z]) => on(footOf(of), sign, y, z));
      ctx.beginPath();
      trace(ctx, [...flat, ...half.slice(0, own.length).reverse()]);
      ctx.fillStyle = INK.hollow;
      ctx.fill();
      stroke(flat, INK.base, 1);
      // its depth is said once, on the side in hand
      if (of !== cut) continue;
      const [i, depth] = most;
      const note = under(on(footOf(of), sign, ...own[i]!), half[i]!);
      // at life size the hollow may be at the foot of the drawing, where the line that says where the cut is stands
      const low = { x: note.x, y: Math.min(note.y, height - CAPTION) };
      drawNote(ctx, fmtLen(depth, units), low, width, INK.line);
    }
  // with one side in hand the other is thin
  stroke(mirror, INK.second, cut.across ? 1 : 2);
  stroke(side, INK.second, 2);
  // the part that is shaped here
  if (rail) {
    const [from, to] = {
      deck: [rail.deckEdge, rail.deckEnd] as const,
      rail: [rail.bottomEdge, rail.deckEdge] as const,
      bottom: [0, rail.bottomEdge] as const,
    }[part];
    // thinner where it runs beside another line, a few mm off
    stroke(
      side.slice(from, to + 1),
      INK.line,
      part === 'bottom' && hollowAt(cut, contour) ? 1.5 : 3,
    );
  }
  if (!editable) return;
  for (const point of points) {
    const on = samePoint(chosen, point);
    const at = placeOf(board, point);
    const p = worldToScreen(vp, { x: hand * at.x, y: at.y });
    drawHandle(ctx, p, on ? INK.chosen : INK.line, on);
    if (on) drawNote(ctx, pointNote(cut, point, units), { x: p.x, y: p.y - 13 }, width);
  }
}

/** Half the tape's width, and how far it stands off the board, cm: more than the board bends under it. */
const TAPE = { half: 0.2, off: 0.1 } as const;

/** A tape round the board at the cut, for the 3D view: one ring, or one round each tip of the tail. */
export function tapeOf(cut: CutView):
  | (SurfaceMark & {
      /** The way out of the board at each corner of the strip. */ faces: Float32Array;
    })
  | null {
  const { board, at } = cut;
  // the two halves by the sides they are on
  const [left, right] = cut.mirrored ? [cut.across!, cut] : [cut, cut.across ?? cut];
  if (left.line.length < 6 && right.line.length < 6) return null;
  const x = at * board.length;
  const half = ({ line }: CutView, sign: 1 | -1) =>
    Array.from(
      { length: line.length / 2 },
      (_, i) => [sign * line[2 * i]!, line[2 * i + 1]!] as const,
    );
  const [side, other] = [half(left, 1), half(right, -1).reverse()];
  // every ring goes the same way round, and its first place is not there twice
  const rings =
    isTip(left) || isTip(right)
      ? [side.slice(1), other.slice(1)].filter((ring) => ring.length > 0)
      : [[...side, ...other.slice(1, -1)]];
  const positions: number[] = [];
  const faces: number[] = [];
  const indices: number[] = [];
  for (const ring of rings) {
    const first = positions.length / 3;
    const m = ring.length;
    ring.forEach(([y, z], i) => {
      const [a, b] = [ring[(i + m - 1) % m]!, ring[(i + 1) % m]!];
      const [dy, dz] = [b[0] - a[0], b[1] - a[1]];
      const off = TAPE.off / (Math.hypot(dy, dz) || 1);
      // it goes from the bottom out and up: out of the board is to its right
      for (const along of [-TAPE.half, TAPE.half]) {
        positions.push(x + along, y + dz * off, z - dy * off);
        faces.push(0, (dz * off) / TAPE.off, (-dy * off) / TAPE.off);
      }
      const [here, next] = [first + 2 * i, first + 2 * ((i + 1) % m)];
      indices.push(here, next, here + 1, here + 1, next, next + 1);
    });
  }
  return {
    positions: Float32Array.from(positions),
    indices: Uint32Array.from(indices),
    faces: Float32Array.from(faces),
  };
}
