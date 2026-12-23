// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Tail panel's words and numbers, with no React: the dials' steps and what a position on one means, how a length is
 * written and typed in the display unit, and the plain reasons a dial is off.
 */
import { isNotchedShape, type TailShapeName } from '@openshaper/store/rails';
import {
  cmToUnitNumber,
  fineLengthStep,
  fmtLen,
  parseTypedLen,
  unitDecimals,
  type LengthUnit,
} from '../format';

/** A name with its first letter capital: how a corner's name starts a line. */
export const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Positions on a slider, from the least a dial holds to the most, where it has no {@link DialStops}. */
export const DIAL_STEPS = 200;

/** A range a dial holds a number to. */
export interface DialRange {
  readonly min: number;
  readonly max: number;
}

const held = (value: number, range: DialRange): number =>
  Math.min(range.max, Math.max(range.min, value));

/**
 * The positions of a slider over a range: 0 to {@link DIAL_STEPS}, or, with `stop` (cm), the multiples of it that are in the
 * range, so that a drag lands on a number a shaper says: a half inch of length, a centimetre.
 */
export function dialEnds(range: DialRange, stop?: number): readonly [number, number] {
  return stop === undefined
    ? [0, DIAL_STEPS]
    : [Math.ceil(range.min / stop), Math.floor(range.max / stop)];
}

/** The slider position of a value, held to the range. A range of no width is the least end. */
export function dialPosition(value: number, range: DialRange, stop?: number): number {
  if (stop !== undefined) {
    const [least, most] = dialEnds(range, stop);
    return Math.min(most, Math.max(least, Math.round(value / stop)));
  }
  const span = range.max - range.min;
  if (!(span > 0)) return 0;
  return Math.round(((held(value, range) - range.min) / span) * DIAL_STEPS);
}

/** The value (cm) at a slider position. */
export function dialFromPosition(position: number, range: DialRange, stop?: number): number {
  if (stop !== undefined) return position * stop;
  const span = range.max - range.min;
  return range.min + (Math.min(DIAL_STEPS, Math.max(0, position)) / DIAL_STEPS) * span;
}

/** How far (in stops) a value may be from a stop and still be on it: round-off, not a length anyone typed. */
const ON_STOP = 1e-6;

/** Where an arrow key takes a value that goes by stops: to the next stop that way, `stops` of them away. */
export const stopFrom = (value: number, stops: number, stop: number): number =>
  stop *
  (stops > 0
    ? Math.floor(value / stop + ON_STOP) + stops
    : Math.ceil(value / stop - ON_STOP) + stops);

/** An arrow key's step, cm: the display unit's fine step (a millimetre in cm, half a millimetre in mm, a sixteenth of an inch), ten times that with Shift. */
export const lengthStep = (units: LengthUnit, big: boolean): number =>
  (fineLengthStep(units) * (big ? 10 : 1)) / cmToUnitNumber(1, units);

/** A length as a field shows it: the number in the display unit, at the unit's decimals. */
export const lengthNumber = (cm: number, units: LengthUnit): string =>
  cmToUnitNumber(cm, units).toFixed(unitDecimals(units));

/**
 * A length of the whole board as a field shows it: 6' 2", 18 1/2" where the display unit is feet and inches, which is how a
 * board is ordered, and the plain number of {@link lengthNumber} in any other.
 */
export const boardNumber = (cm: number, units: LengthUnit): string =>
  units.large ? fmtLen(cm, units) : lengthNumber(cm, units);

/** Typed text as a length (cm), or null when it is not a number. */
export const parseLength = (text: string, units: LengthUnit): number | null =>
  parseTypedLen(text, units);

/** Why the width dial is off, or null when it is on. */
export function widthOffReason(shape: TailShapeName): string | null {
  return shape === 'custom'
    ? 'This tail is drawn by hand, and a width would replace it. Choose a tail first.'
    : null;
}

/** Why the notch depth dial is off, or null when it is on. */
export function notchOffReason(shape: TailShapeName): string | null {
  if (shape === 'custom') {
    return 'This tail is drawn by hand, and a notch would replace it. Choose Swallow or Fish first.';
  }
  return isNotchedShape(shape)
    ? null
    : 'This tail has no notch. Choose Swallow or Fish to cut one.';
}

/** How far (cm) a number may be past the most a tail holds before it counts as held: the rounding of that most. */
const HELD_SLACK = 1e-9;

/**
 * What to say when a number asked for was held at the edge of its range, or null when it was not: `what` names the
 * dial ("Width", "Notch depth", "Radius") and `owner` whose number it is.
 */
export function heldNote(
  what: string,
  asked: number,
  range: DialRange | null,
  units: LengthUnit,
  owner: 'tail' | 'board' = 'tail',
): string | null {
  if (range === null) return null;
  if (asked > range.max + HELD_SLACK) {
    return `${what} held at the most this ${owner} can have, ${fmtLen(range.max, units)}.`;
  }
  if (asked < range.min - HELD_SLACK) {
    return `${what} held at the least this ${owner} can have, ${fmtLen(range.min, units)}.`;
  }
  return null;
}
