// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board's numbers in words: the rows of the card over the 3D view and of the spec sheet, so that the two cannot
 * differ.
 */
import type { MeasuredNumbers, ShapeNumbers } from '@openshaper/board2/clean';
import {
  cmToUnitNumber,
  fmtLen,
  fmtVol,
  unitDecimals,
  unitSuffix,
  type LengthUnit,
} from '../lengths';

/** What is known of a board: the measured part comes once it is let go of. */
export type Numbers = ShapeNumbers & Partial<MeasuredNumbers>;

/** "6' 2" × 19 1/4" × 2 7/16"", and in metric the unit once. */
export function sizeText({ length, width, middleThickness }: Numbers, units: LengthUnit): string {
  const sizes = [length, width, middleThickness];
  if (units.key === 'in' || units.key === 'ftin')
    return sizes.map((v) => fmtLen(v, units)).join(' × ');
  const figure = (v: number) => cmToUnitNumber(v, units).toFixed(unitDecimals(units));
  return `${sizes.map(figure).join(' × ')} ${unitSuffix(units)}`;
}

const SQUARE_FOOT = 30.48 ** 2;
const areaText = (cm2: number, units: LengthUnit): string =>
  units.key === 'in' || units.key === 'ftin'
    ? `${(cm2 / SQUARE_FOOT).toFixed(2)} sq ft`
    : `${(cm2 / 1e4).toFixed(2)} m²`;

/** Where along the board, said from its middle. */
function fromMiddle(cm: number, units: LengthUnit): string {
  // nearer than half a centimetre is the middle to anybody with a tape
  if (Math.abs(cm) < 0.5) return 'in the middle';
  return `${fmtLen(Math.abs(cm), units)} ${cm > 0 ? 'ahead of' : 'behind'} the middle`;
}

export interface Row {
  readonly label: string;
  readonly of: (n: Numbers) => number | undefined;
  readonly text: (value: number, units: LengthUnit) => string;
  /** It is measured off a board that was let go of: a drag leaves it as it was. */
  readonly measured?: boolean;
  /** It is a size, so what an edit did to it is said too. */
  readonly sized?: boolean;
  /** Left out where it says nothing more than this row. */
  readonly unless?: (n: Numbers) => number | undefined;
}

const length = (label: string, of: Row['of'], unless?: Row['unless']): Row => ({
  label,
  of,
  text: fmtLen,
  sized: true,
  ...(unless && { unless }),
});
/** A row of what only a board let go of has. */
const measured = (row: Row): Row => ({ ...row, measured: true });
const place = (label: string, of: (n: Numbers) => number | undefined): Row => ({
  label,
  of: (n) => {
    const at = of(n);
    return at === undefined ? undefined : at - n.length / 2;
  },
  text: fromMiddle,
});

export const GROUPS: readonly { readonly title: string; readonly rows: readonly Row[] }[] = [
  {
    title: 'Size',
    rows: [
      length('Length', (n) => n.length),
      length('Width', (n) => n.width),
      place('Widest', (n) => n.widestAt),
      length('Thickness in the middle', (n) => n.middleThickness),
      measured({ label: 'Volume', of: (n) => n.volume, text: (v) => fmtVol(v), sized: true }),
      length(
        'Thickest',
        (n) => n.thickness,
        (n) => n.middleThickness,
      ),
      place('Thickest at', (n) => n.thickestAt),
    ],
  },
  {
    title: 'Ends',
    rows: [
      length('Nose width, a foot in', (n) => n.noseWidth),
      length('Tail width, a foot in', (n) => n.tailWidth),
      measured(length('Nose rocker', (n) => n.noseRocker)),
      measured(length('Tail rocker', (n) => n.tailRocker)),
      measured(
        length(
          'Nose, lying on a table',
          (n) => n.noseOnTable,
          (n) => n.noseRocker,
        ),
      ),
      measured(
        length(
          'Tail, lying on a table',
          (n) => n.tailOnTable,
          (n) => n.tailRocker,
        ),
      ),
    ],
  },
  {
    title: 'Balance and area',
    rows: [
      measured(place('Centre of volume', (n) => n.centreAt)),
      measured({ label: 'Outline area', of: (n) => n.planArea, text: areaText, sized: true }),
      measured({
        label: 'Glass and paint area',
        of: (n) => n.surfaceArea,
        text: areaText,
        sized: true,
      }),
    ],
  },
];

/** Whether a row says anything of `n` that the row it is left out for does not. */
export function saysMore(row: Row, n: Numbers, units: LengthUnit): boolean {
  const value = row.of(n);
  const already = row.unless?.(n);
  return (
    value === undefined ||
    already === undefined ||
    row.text(value, units) !== row.text(already, units)
  );
}
