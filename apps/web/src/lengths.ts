// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Lengths as a person reads and types them. Every length inside the app is in centimetres; here one becomes millimetres,
 * centimetres, inches in sixteenths, or feet and inches, and what is typed becomes centimetres again.
 */

export type LengthUnitKey = 'mm' | 'cm' | 'in' | 'ftin';

export interface LengthUnit {
  /** What is remembered of the choice. */
  readonly key: LengthUnitKey;
  readonly label: string;
}

const CM = { mm: 0.1, cm: 1, m: 100, in: 2.54, ft: 30.48 } as const;

/** The unit a field's number is in: feet and inches are typed and stepped in inches. */
const fieldUnit = (u: LengthUnit): 'mm' | 'cm' | 'in' => (u.key === 'ftin' ? 'in' : u.key);

/** Shapers think in millimetres. */
export const DEFAULT_LENGTH_UNIT: LengthUnit = { key: 'mm', label: 'mm' };
export const LENGTH_UNITS: readonly LengthUnit[] = [
  DEFAULT_LENGTH_UNIT,
  { key: 'cm', label: 'cm' },
  { key: 'in', label: 'in' },
  { key: 'ftin', label: 'ft·in' },
];
export const lengthUnitByKey = (key: string | null): LengthUnit =>
  LENGTH_UNITS.find((u) => u.key === key) ?? DEFAULT_LENGTH_UNIT;

/** What a readout shows for a number that is not known. */
export const NO_VALUE = '—';

/** Inches are read to this part of one, as on a tape. */
const PARTS = 16;
/** From here on, in inches, feet are worth saying: a board's length, not its width. */
const FEET_FROM = 36;

const inches = (cm: number, feet: boolean): string => {
  let parts = Math.round((Math.abs(cm) / CM.in) * PARTS);
  if (parts === 0) return '0"';
  let text = cm < 0 ? '-' : '';
  if (feet && parts >= FEET_FROM * PARTS) {
    const foot = 12 * PARTS;
    text += `${Math.floor(parts / foot)}'`;
    parts %= foot;
    if (parts === 0) return text;
    text += ' ';
  }
  const whole = Math.floor(parts / PARTS);
  let over = parts % PARTS;
  let of = PARTS;
  while (over > 0 && over % 2 === 0) [over, of] = [over / 2, of / 2];
  return `${text}${[whole || '', over ? `${over}/${of}` : ''].filter(Boolean).join(' ')}"`;
};

/** "1879.6 mm", "187.96 cm", "74"", "6' 2"". */
export const fmtLen = (cm: number, u: LengthUnit): string => {
  switch (u.key) {
    case 'mm':
      return `${(cm / CM.mm).toFixed(1)} mm`;
    case 'cm':
      return `${cm.toFixed(2)} cm`;
    default:
      return inches(cm, u.key === 'ftin');
  }
};

/** A volume in litres, as boards are sold: "27.4L". */
export const fmtVol = (cm3: number): string =>
  Number.isFinite(cm3) ? `${(cm3 / 1000).toFixed(1)}L` : NO_VALUE;

/** A length as the number a field shows. */
export const cmToUnitNumber = (cm: number, u: LengthUnit): number => cm / CM[fieldUnit(u)];

/** How many decimals that number has. */
export const unitDecimals = (u: LengthUnit): number => ({ mm: 1, cm: 2, in: 3 })[fieldUnit(u)];

/** What stands after a field. */
export const unitSuffix = (u: LengthUnit): string => fieldUnit(u);

/** One arrow key's step, in the field's unit: half a millimetre, a millimetre, a sixteenth. */
export const fineLengthStep = (u: LengthUnit): number =>
  ({ mm: 0.5, cm: 0.1, in: 1 / PARTS })[fieldUnit(u)];

/** A small length to two figures, for which `fmtLen` is too coarse: "0.1 mm", "0.0039 in". */
export const fmtSmallLen = (cm: number, u: LengthUnit): string =>
  `${Number(cmToUnitNumber(cm, u).toPrecision(2))} ${unitSuffix(u)}`;

/** A message of the engine's with its lengths, which it gives as "0.012 cm", in the unit on screen. */
export const localizeLengths = (message: string, units: LengthUnit): string =>
  message.replace(/(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?) cm(?![\w²³])/gi, (_m, value: string) =>
    fmtSmallLen(Number(value), units),
  );

const VULGAR: Readonly<Record<string, string>> = {
  '½': '1/2',
  '¼': '1/4',
  '¾': '3/4',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};
/** "2 1/2", "1/2", "2.5", ".5". */
const NUMBER = String.raw`(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d*)?|\.\d+)`;
const TYPED = new RegExp(
  String.raw`^([+-])?\s*(?:${NUMBER}\s*(?:'|ft\.?|foot|feet)\s*)?(?:${NUMBER}\s*("|''|inches|inch|in\.?|mm|cm|m)?)?$`,
);

const valueOf = (text: string): number =>
  text
    .split(/\s+/)
    .map((part) => {
      const [over, under = '1'] = part.split('/');
      return Number(over) / Number(under);
    })
    .reduce((a, b) => a + b, 0);

/**
 * What was typed, in cm, or null when it is no length. A bare number is in the field's own unit, and one after feet in
 * inches; a unit that is typed counts, whatever the field's: 6'2, 19 1/4", 40mm, 1,5 and 5 ft 6 in are all lengths.
 */
export function parseLen(text: string, u: LengthUnit): number | null {
  const said = text
    .trim()
    .toLowerCase()
    .replace(/[′’]/g, "'")
    .replace(/[″”]/g, '"')
    .replace(/[½¼¾⅛⅜⅝⅞]/g, (c) => ` ${VULGAR[c]}`)
    .replace(/,/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  const m = TYPED.exec(said);
  if (!m || (m[2] === undefined && m[3] === undefined)) return null;
  const [, sign, feet, rest, mark = ''] = m;
  const metric = mark === 'mm' || mark === 'cm' || mark === 'm' ? mark : null;
  if (feet !== undefined && metric) return null;
  const unit = metric ?? (feet !== undefined || mark ? 'in' : fieldUnit(u));
  const cm =
    (feet === undefined ? 0 : valueOf(feet) * CM.ft) +
    (rest === undefined ? 0 : valueOf(rest) * CM[unit]);
  return Number.isFinite(cm) ? (sign === '-' ? -cm : cm) : null;
}
