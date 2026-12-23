import { describe, expect, it } from 'vitest';
import {
  cmToUnitNumber,
  fineLengthStep,
  fmtLen,
  fmtSmallLen,
  LENGTH_UNITS,
  lengthUnitByKey,
  localizeLengths,
  parseLen,
  unitDecimals,
} from './lengths';

const [mm, cm, inch, ftin] = LENGTH_UNITS as [
  (typeof LENGTH_UNITS)[number],
  (typeof LENGTH_UNITS)[number],
  (typeof LENGTH_UNITS)[number],
  (typeof LENGTH_UNITS)[number],
];

describe('a length on screen', () => {
  it('is said in the unit chosen', () => {
    expect([mm, cm, inch, ftin].map((u) => fmtLen(187.96, u))).toEqual([
      '1879.6 mm',
      '187.96 cm',
      '74"',
      '6\' 2"',
    ]);
    expect(lengthUnitByKey('furlong')).toBe(mm);
  });

  it('is in sixteenths of an inch, in their lowest terms, and carries into the next inch and foot', () => {
    const at = (inches: number) => [fmtLen(inches * 2.54, inch), fmtLen(inches * 2.54, ftin)];
    expect(at(19.25)).toEqual(['19 1/4"', '19 1/4"']);
    expect(at(0.1875)).toEqual(['3/16"', '3/16"']);
    expect(at(2.99)).toEqual(['3"', '3"']);
    expect(at(71.99)).toEqual(['72"', "6'"]);
    expect(at(74.5)).toEqual(['74 1/2"', '6\' 2 1/2"']);
    expect(at(0.01)).toEqual(['0"', '0"']);
    expect(at(-1.25)).toEqual(['-1 1/4"', '-1 1/4"']);
  });

  it('keeps two figures of a small one, and puts the engine’s own messages in the unit', () => {
    expect([mm, cm, inch].map((u) => fmtSmallLen(0.01, u))).toEqual([
      '0.1 mm',
      '0.01 cm',
      '0.0039 in',
    ]);
    expect(localizeLengths('Thin by 0.25 cm over 3 cm², at 12 cm.', mm)).toBe(
      'Thin by 2.5 mm over 3 cm², at 120 mm.',
    );
  });
});

describe('a length that is typed', () => {
  it('is in the field’s unit when it is a bare number', () => {
    expect([mm, cm, inch, ftin].map((u) => parseLen('12', u))).toEqual([
      expect.closeTo(1.2, 12),
      12,
      expect.closeTo(30.48, 12),
      expect.closeTo(30.48, 12),
    ]);
    expect(parseLen(' 1,5 ', cm)).toBe(1.5);
    expect(parseLen('-.5', cm)).toBe(-0.5);
  });

  it('is in the unit that is typed with it, whatever the field’s', () => {
    for (const u of LENGTH_UNITS) {
      for (const [text, inches] of [
        ['19 1/4"', 19.25],
        ['19¼ in', 19.25],
        ['3/4 inch', 0.75],
        ["6'2", 74],
        ['6’ 2 1/2”', 74.5],
        ['6 ft', 72],
        ['5ft 6in', 66],
        ["5'", 60],
      ] as const)
        expect(parseLen(text, u), text).toBeCloseTo(inches * 2.54, 9);
      expect(parseLen('40mm', u)).toBeCloseTo(4, 12);
      expect(parseLen('4 cm', u)).toBe(4);
      expect(parseLen('1.5 m', u)).toBe(150);
    }
  });

  it('is none when it is not a length', () => {
    for (const text of ['', ' ', '-', 'abc', '12 stone', '1/0', '1 2', '1e3', "6' 2 cm", '1.2.3'])
      expect(parseLen(text, mm), text).toBeNull();
  });

  it('comes back as it was shown', () => {
    for (const u of LENGTH_UNITS)
      for (const x of [0.3, 5.97, 48.9, 187.96]) {
        expect(parseLen(cmToUnitNumber(x, u).toFixed(unitDecimals(u)), u)).toBeCloseTo(x, 2);
        const shown = fmtLen(x, u);
        expect(fmtLen(parseLen(shown, u)!, u)).toBe(shown);
      }
    expect(fineLengthStep(ftin)).toBe(1 / 16);
  });
});
