// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual decks, rails and edges of a notch as small pictures, cut across and drawn from the numbers a choice puts on the
 * board.
 */
import {
  boardWidth,
  DECK_CHOICES,
  DECK_FALL,
  NOTCH_CHOICES,
  RAIL_CHOICES,
  USUAL_RAILS,
  usualNotch,
  type DeckPresetId,
  type NotchPresetId,
  type RailPresetId,
  type RailRow,
} from '@openshaper/store/curves';
import type { Picture } from '../components/picture';
import { readCurve, READER, STARTERS } from './engine';
import { deckOverRocker } from './side-view';

type Place = readonly [x: number, y: number];
const path = (points: readonly Place[]): string =>
  `M${points.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}`;
const STEPS = 12;
const along = (from: number, to: number): number[] =>
  Array.from({ length: STEPS + 1 }, (_, i) => from + ((to - from) * i) / STEPS);

/** A quarter of a rail: from its panel by the corner to the widest point, as full as `fullness`. */
function quarter(from: Place, corner: Place, to: Place, fullness: number): Place[] {
  const w = fullness / (1 - fullness);
  return along(0, 1).map((t): Place => {
    const [a, b, c] = [(1 - t) ** 2, 2 * w * t * (1 - t), t * t];
    const all = a + b + c;
    return [
      (a * from[0] + b * corner[0] + c * to[0]) / all,
      (a * from[1] + b * corner[1] + c * to[1]) / all,
    ];
  });
}

/**
 * A rail from the deck round to the bottom, cm in from the edge (minus) and up from the bottom: `deck` says how high the
 * deck is there, and how steeply it falls on its way out. A hard edge meets the flat bottom at a corner.
 */
function rail(
  [band, hardness, tuck, tuckShape, apex]: RailRow,
  deck: readonly [number, number],
  hard: boolean,
): Place[] {
  const [high, slope] = deck;
  const edge = high - slope * band;
  const widest = apex * edge;
  return [
    ...quarter([-band, high], [0, edge], [0, widest], hardness),
    ...quarter([-tuck, 0], [0, hard ? (2 / 3) * widest : 0], [0, widest], tuckShape).reverse(),
  ];
}

const { board } = STARTERS[0]!;
const [HALF, THICK] = [boardWidth(board, READER) / 2, deckOverRocker(board, 0.5)];
const USUAL = USUAL_RAILS['60-40-hard'].rows[2];

/** The board's middle, px, its half width and how thick it is drawn: taller than it is, or a dome would not show. */
const BOARD = { middle: 20, half: 18, top: 8, high: 13 } as const;

const deckOf = (id: DeckPresetId): Picture => {
  const { middle, half, top, high } = BOARD;
  const lines = [0.5, 0.75, 0.9].map((share, k) => [share, DECK_FALL[id][k]!] as const);
  // the deck and its mirror, so that it lies flat in the middle
  const fall = readCurve(
    [...[...lines].reverse().map(([s, v]) => [-s, v] as const), [0, 0], ...lines].map(
      ([s, v]) => [(s + 1) / 2, v] as const,
    ),
    2,
  );
  const deckAt = (share: number): number => THICK * (1 - fall((share + 1) / 2));
  const from = 1 - USUAL[0] / HALF;
  const slope = (deckAt(from - 0.01) - deckAt(from)) / (0.01 * HALF);
  const side: Place[] = [
    ...along(0, from).map((s): Place => [s * HALF, deckAt(s)]),
    ...rail(USUAL, [deckAt(from), slope], false).map(([x, y]): Place => [HALF + x, y]),
  ];
  const px = (sign: 1 | -1) =>
    side.map(([x, y]): Place => [middle + (sign * x * half) / HALF, top + high * (1 - y / THICK)]);
  return {
    line: `${path([...px(1), ...px(-1).reverse()])}Z`,
    // a straight edge across the top shows how far it falls
    faint: path([
      [middle - half, top],
      [middle + half, top],
    ]),
  };
};

export const DECK_PICTURES = Object.fromEntries(
  DECK_CHOICES.map(({ id }) => [id, deckOf(id)]),
) as Record<DeckPresetId, Picture>;

/** Where the outline and the bottom are in a rail's box, px, how large it is drawn, how high and how deep it is, cm. */
const RAIL = { edge: 34, floor: 25, scale: 5, high: 3.4, slope: 0.22, deep: 6 } as const;

/** The rail of the middle of the board over the tail's own underside: what makes it that choice, in one picture. */
const railOf = (id: RailPresetId): Picture => {
  const { edge, floor, scale, high, slope, deep } = RAIL;
  const { rows, hardTail } = USUAL_RAILS[id];
  const [tail, , middle] = rows;
  const [band, hardness, , , apex] = middle;
  const [, , tuck, tuckShape] = hardTail ? tail : middle;
  const deck = (out: number): number => high + slope * out;
  const all: Place[] = [
    [-deep, deck(deep)],
    ...rail([band, hardness, tuck, tuckShape, apex], [deck(band), slope], hardTail),
    [-deep, 0],
  ];
  const widest = floor - scale * apex * high;
  return {
    line: path(all.map(([x, y]): Place => [edge + scale * x, floor - scale * y])),
    // how high it is widest
    faint: path([
      [edge - scale * deep, widest],
      [edge, widest],
    ]),
  };
};

export const RAIL_PICTURES = Object.fromEntries(
  RAIL_CHOICES.map(({ id }) => [id, railOf(id)]),
) as Record<RailPresetId, Picture>;

/** The tail cut along the stringer, with a swallow's notch on the right. */
const notchOf = (id: NotchPresetId): Picture => {
  const { edge, floor, scale, high, deep } = RAIL;
  let side = rail(USUAL_RAILS['60-40-hard'].rows[0], [high, 0], true);
  if (id !== 'rail') {
    const { reach, hardness, line, upright } = usualNotch(id, 'swallow');
    const foot = upright * high;
    // a line on the deck starts the slope at an angle: its corner lies two thirds of the way down
    const corner: Place = [0, high - (2 / 3) * line * (high - foot)];
    side = [...quarter([-reach[1], high], corner, [0, foot], hardness), [0, 0]];
  }
  const all: Place[] = [[-deep, high], ...side, [-deep, 0]];
  return { line: path(all.map(([x, y]): Place => [edge + scale * x, floor - scale * y])) };
};

export const NOTCH_PICTURES = Object.fromEntries(
  NOTCH_CHOICES.map(({ id }) => [id, notchOf(id)]),
) as Record<NotchPresetId, Picture>;
