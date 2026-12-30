// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The spec sheet of a board of curves in words and lines (docs/design/curves-exports.md). The numbers and their words
 * are the card's own (`curves/number-rows.ts`), so that paper and screen cannot differ.
 */
import {
  drawBoard,
  heightAt,
  measuredNumbers,
  numbersAt,
  shapeNumbers,
} from '@openshaper/board2/clean';
import type { CurvesBoard, CurvesSurface } from '@openshaper/board2/core';
import type { SheetSpec } from '@openshaper/export/sheets';
import {
  BOTTOM_CHOICES,
  contourDepth,
  FIN_CHOICES,
  readBottom,
  readFins,
} from '@openshaper/store/curves';
import { READER } from '../curves/engine';
import { FIN_BLADES, FIN_SYSTEMS, LONG_BOXES, takesLongBox } from '../curves/fin-words';
import { GROUPS, saysMore, sizeText, type Numbers } from '../curves/number-rows';
import { fmtLen, fmtVol, lengthUnitByKey, type LengthUnit, type LengthUnitKey } from '../lengths';

/** What the shaper says of the sheet; any of it may be left empty. */
export interface SpecWords {
  readonly shaper: string;
  readonly customer: string;
  readonly note: string;
  readonly date: string;
}

/** The cuts drawn across: those of the usual places that show how the board changes. */
const DRAWN_CUTS = ['Tail 12 in', 'Middle', 'Nose 12 in'];
/** Letters to a line of a note. */
const NOTE_LINE = 105;

function wrapped(text: string): string[] {
  const lines: string[] = [];
  // a word too long for a line, such as a link, is broken where the line ends
  const words = text.match(new RegExp(`\\S{1,${NOTE_LINE}}`, 'g')) ?? [];
  for (const word of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + word.length < NOTE_LINE)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

const named = <T>(list: readonly (readonly [T, string])[], id: T): string =>
  list.find(([key]) => key === id)![1];

/** The bottom as the Bottom step names it, then each contour, then whether it is shaped besides. */
function bottomWords(board: CurvesBoard, len: (cm: number) => string): string[] {
  const { id } = readBottom(board, READER);
  const contours = (board.contours ?? []).flatMap((contour) => {
    const deepest = contourDepth(contour, board.length, READER);
    return deepest > 0 ? [{ ...contour, deepest }] : [];
  });
  const shaped = board.bottomLines.some((line) => line.points.some(([, height]) => height !== 0));
  if (contours.length === 0 && !shaped) return ['Flat: no concave and no vee.'];
  const kinds = {
    concave: 'Concave',
    double: 'Double concave',
    vee: 'Vee',
    channels: 'Channels',
  } as const;
  const shapes = { wedge: 'wedges', round: 'round', flat: 'with flat floors' } as const;
  return [
    ...(id && contours.length ? [`${BOTTOM_CHOICES.find((q) => q.id === id)!.label}.`] : []),
    ...contours.map((contour) => {
      const { kind, deepest, places } = contour;
      const side = 'side' in contour && contour.side ? ` on the ${contour.side} side` : '';
      const [start, end] = [places[0] * board.length, places[3] * board.length];
      const named =
        contour.kind === 'channels'
          ? `${kinds[kind]}${side || ' on each side'}: ${contour.each}, ${shapes[contour.profile]}`
          : `${kinds[kind]}${side}`;
      return `${named}, ${len(deepest)} deep, from ${len(start)} to ${len(end)} from the tail.`;
    }),
    ...(shaped ? ['The bottom also has a shape of its own across.'] : []),
  ];
}

/** "521.0 wide, left 264.0, right 257.0", at the widest place. */
export function sidesText(
  { width, widestAt }: Pick<Numbers, 'width' | 'widestAt'>,
  { outline, right }: { outline: readonly number[]; right: readonly number[] },
  len: (cm: number) => string,
): string {
  const [left, other] = [outline, right].map((line) => len(heightAt(line, widestAt!)));
  return `${len(width!)} wide, left ${left}, right ${other}`;
}

function finWords(board: CurvesBoard, len: (cm: number) => string): string[] {
  const { fins, length } = board;
  if (!fins || fins.fins.length === 0) return ['No fins.'];
  const setup = FIN_CHOICES.find((q) => q.id === readFins(board).id);
  return [
    `${setup ? `${setup.label}, ` : ''}${named(FIN_SYSTEMS, fins.system)}. Places are of the back of each base.`,
    ...fins.fins.flatMap((fin) => [
      `${named(FIN_BLADES, fin.blade)}${{ pair: ', a pair', centre: ', centre', left: ', left only', right: ', right only' }[fin.where]}: ${len(fin.at * length)} from the tail${
        fin.where !== 'centre' ? `, ${len(fin.inset)} in from the rail` : ''
      }`,
      `    base ${len(fin.base)}, depth ${len(fin.depth)}${
        fin.where !== 'centre' ? `, toe ${fin.toe.toFixed(1)}°, cant ${fin.cant.toFixed(1)}°` : ''
      }${takesLongBox(fins, fin) ? `, long box ${named(LONG_BOXES, fins.longBox ?? '')}` : ''}`,
    ]),
  ];
}

function placesOf(c: CurvesSurface, unit: LengthUnit, cuts: ReturnType<typeof drawBoard>['cuts']) {
  const places = [
    { name: 'Tail tip', x: 0 },
    ...cuts.filter((cut) => cut.name).map(({ name, x }) => ({ name, x })),
    { name: 'Nose tip', x: c.length },
  ];
  const read = numbersAt(
    c,
    places.map((p) => p.x),
  );
  const len = (cm: number | undefined): string => (cm === undefined ? '-' : fmtLen(cm, unit));
  return {
    head: ['Place', 'From tail', 'Width', 'Thick', 'Rocker'],
    rows: places.map(({ name, x }, i) => [
      name,
      len(x),
      len(read[i]!.width),
      len(read[i]!.thickness),
      len(read[i]!.rocker),
    ]),
  };
}

export function specOf(
  c: CurvesSurface,
  board: CurvesBoard,
  name: string,
  units: LengthUnitKey,
  words: SpecWords,
  fins: SheetSpec['fins'],
): SheetSpec {
  const unit = lengthUnitByKey(units);
  const len = (cm: number): string => fmtLen(cm, unit);
  const numbers: Numbers = { ...shapeNumbers(c), ...measuredNumbers(c) };
  const { outline, right, deck, bottom, cuts, missed } = drawBoard(c);
  return {
    name,
    headline: `${sizeText(numbers, unit)}  -  ${fmtVol(numbers.volume!)}`,
    said: [
      words.shaper && `Shaped by ${words.shaper}`,
      words.customer && `For ${words.customer}`,
      words.date,
      words.note,
    ].flatMap(wrapped),
    outline,
    ...(right && { right }),
    deck,
    bottom,
    fins,
    cuts: DRAWN_CUTS.flatMap((wanted) => {
      const cut = cuts.find((q) => q.name.split(', ').includes(wanted));
      if (!cut || cut.tip) return [];
      const other = cut.right && { right: cut.right };
      return [{ label: [wanted], base: cut.base, line: cut.line, ...other }];
    }),
    numbers: GROUPS.map(({ title, rows }) => ({
      title,
      rows: rows
        .filter((row) => saysMore(row, numbers, unit))
        .map((row) => [row.label, row.text(row.of(numbers)!, unit)] as const),
    })),
    places: placesOf(c, unit, cuts),
    words: [
      { title: 'Bottom', lines: bottomWords(board, len) },
      { title: 'Fins', lines: finWords(board, len) },
      ...(right ? [{ title: 'Width', lines: [sidesText(numbers, { outline, right }, len)] }] : []),
      ...(missed.length
        ? [
            {
              title: 'Not in the table',
              lines: [
                `The board is in pieces across at ${missed.map((m) => len(m.x)).join(', ')}.`,
              ],
            },
          ]
        : []),
    ],
  };
}
