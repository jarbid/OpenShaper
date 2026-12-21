import type { SheetUnit } from '@openshaper/export';
import {
  convertInputStringToInternalLengthUnit,
  convertLengthToUnit,
  convertLengthToUnitNumber,
  Unit,
} from '@openshaper/units';

/**
 * A user-selectable length unit for display + input across the app. Wraps the
 * units-package `Unit` ordinal with the presentation choices the UI needs
 * (label, feet/meter promotion). Shapers work in mm, so that is the default.
 */
export interface LengthUnit {
  /** Stable id persisted to localStorage. */
  key: string;
  /** Toolbar label. */
  label: string;
  /** Underlying units-package unit. */
  unit: Unit;
  /** Promote to feet / meters for large values (legacy `useLargeUnits`). */
  large: boolean;
}

export const LENGTH_UNITS: LengthUnit[] = [
  { key: 'mm', label: 'mm', unit: Unit.MILLIMETERS, large: false },
  { key: 'cm', label: 'cm', unit: Unit.CENTIMETERS, large: false },
  { key: 'in', label: 'in', unit: Unit.INCHES, large: false },
  { key: 'ftin', label: 'ft·in', unit: Unit.INCHES, large: true },
];

/** Default length unit — mm, the unit shapers think in. */
export const DEFAULT_LENGTH_UNIT: LengthUnit = LENGTH_UNITS[0]!;

export const lengthUnitByKey = (key: string | null): LengthUnit =>
  LENGTH_UNITS.find((u) => u.key === key) ?? DEFAULT_LENGTH_UNIT;

/** Format an internal centimeter length per the chosen unit. */
export const fmtLen = (cm: number, u: LengthUnit): string =>
  convertLengthToUnit(cm, u.large, u.unit);

/** What a readout shows for a number that is not known (a board with no surface has no volume). */
export const NO_VALUE = '—';

/**
 * Volume, always in litres, to one decimal: "27.4L" — the way boards are specced.
 * Deliberately not the legacy `convertVolumeToUnit` ("27.370 liters").
 */
export const fmtVol = (cm3: number): string =>
  Number.isFinite(cm3) ? `${(cm3 / 1000).toFixed(1)}L` : NO_VALUE;

/**
 * The shaper's shorthand for a board: `length × width × thickness` in the active
 * unit (e.g. `6'2" × 19 1/4" × 2 1/2"`). Used for the copyable spec headline.
 */
export const fmtDimsHeadline = (
  lengthCm: number,
  widthCm: number,
  thicknessCm: number,
  u: LengthUnit,
): string => `${fmtLen(lengthCm, u)} × ${fmtLen(widthCm, u)} × ${fmtLen(thicknessCm, u)}`;

/** Numeric value of an internal cm length in the chosen unit (for editable fields). */
export const cmToUnitNumber = (cm: number, u: LengthUnit): number =>
  convertLengthToUnitNumber(cm, u.unit);

/** Decimals to show in an editable field for the chosen unit. */
export const unitDecimals = (u: LengthUnit): number => {
  switch (u.unit) {
    case Unit.MILLIMETERS:
      return 1;
    case Unit.INCHES:
    case Unit.INCHES_DECIMAL:
      return 3;
    default:
      return 2;
  }
};

/** A practical nudge for native steppers and explicit length-position controls. */
export const lengthEditStep = (u: LengthUnit): number =>
  u.key === 'mm' ? 10 : u.key === 'cm' ? 1 : 0.5;

/**
 * The fine step for a length field's native stepper: half a millimetre, a
 * millimetre in cm, and a sixteenth of an inch for both inch units (ft·in fields
 * edit inches too).
 */
export const fineLengthStep = (u: LengthUnit): number =>
  u.unit === Unit.MILLIMETERS ? 0.5 : u.unit === Unit.INCHES ? 0.0625 : 0.1;

/**
 * A small length (a tolerance, a gap) in the chosen unit to two significant
 * figures: "0.1 mm", "0.01 cm", "0.0039 in". `fmtLen` would round these to 0.
 */
export const fmtSmallLen = (cm: number, u: LengthUnit): string =>
  `${Number(cmToUnitNumber(cm, u).toPrecision(2))} ${unitSuffix(u)}`;

/** Short suffix shown beside editable fields. */
export const unitSuffix = (u: LengthUnit): string => {
  switch (u.unit) {
    case Unit.MILLIMETERS:
      return 'mm';
    case Unit.INCHES:
    case Unit.INCHES_DECIMAL:
      return 'in';
    default:
      return 'cm';
  }
};

/** Parse a user-typed length (in the chosen unit) back to internal centimeters. */
export const parseLen = (text: string, u: LengthUnit): number =>
  convertInputStringToInternalLengthUnit(text, u.unit);

/**
 * `parseLen` for an edit field: `null` when the text holds no number at all, so the
 * field can revert instead of committing the 0 the unit parser falls back to.
 */
export const parseTypedLen = (text: string, u: LengthUnit): number | null =>
  /\d/.test(text) ? parseLen(text, u) : null;

/**
 * Map the editor's display unit to a construction-template export unit. The
 * compound ft·in option collapses to decimal inches — a vector file has no
 * compound length unit.
 */
export const exportUnitFor = (u: LengthUnit): SheetUnit => {
  switch (u.unit) {
    case Unit.MILLIMETERS:
      return 'mm';
    case Unit.INCHES:
    case Unit.INCHES_DECIMAL:
      return 'in';
    default:
      return 'cm';
  }
};
