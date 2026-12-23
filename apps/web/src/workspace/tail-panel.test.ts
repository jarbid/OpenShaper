// SPDX-License-Identifier: GPL-3.0-or-later
/** The Tail panel's words and numbers: the dials' positions and steps, how a length is written and typed, why a dial is off. */
import { TAIL_SHAPES } from '@openshaper/store/rails';
import { describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../format';
import {
  boardNumber,
  DIAL_STEPS,
  dialEnds,
  dialFromPosition,
  dialPosition,
  heldNote,
  lengthNumber,
  lengthStep,
  notchOffReason,
  parseLength,
  sentence,
  stopFrom,
  widthOffReason,
} from './tail-panel';

const CM = lengthUnitByKey('cm');
const MM = lengthUnitByKey('mm');
const IN = lengthUnitByKey('in');
const FT = lengthUnitByKey('ftin');

it('starts a corner’s name with a capital', () => {
  expect(sentence('tail corner, left')).toBe('Tail corner, left');
  expect(sentence('')).toBe('');
});

describe('a slider position', () => {
  const range = { min: 2, max: 12 };
  it('runs from the least a dial holds to the most, and is held to it', () => {
    expect(dialPosition(2, range)).toBe(0);
    expect(dialPosition(12, range)).toBe(DIAL_STEPS);
    expect(dialPosition(7, range)).toBe(DIAL_STEPS / 2);
    expect(dialPosition(-5, range)).toBe(0);
    expect(dialPosition(99, range)).toBe(DIAL_STEPS);
    expect(dialFromPosition(0, range)).toBe(2);
    expect(dialFromPosition(DIAL_STEPS, range)).toBe(12);
    expect(dialFromPosition(DIAL_STEPS / 2, range)).toBe(7);
    expect(dialFromPosition(-9, range)).toBe(2);
    expect(dialFromPosition(9999, range)).toBe(12);
  });

  it('is the least end for a range of no width', () => {
    expect(dialPosition(5, { min: 5, max: 5 })).toBe(0);
  });
});

describe('a dial that goes by stops', () => {
  const HALF_INCH = 1.27;
  const range = { min: 121.92, max: 426.72 };
  it('has a slider position for every stop in its range, and each is that stop', () => {
    expect(dialEnds(range, HALF_INCH)).toEqual([96, 336]);
    for (let at = 96; at <= 336; at++) {
      const cm = dialFromPosition(at, range, HALF_INCH);
      expect(cm).toBeCloseTo(at * HALF_INCH, 9);
      expect(dialPosition(cm, range, HALF_INCH)).toBe(at);
    }
  });

  it('shows a value between two stops at the nearer, and one past the ends at the end', () => {
    expect(dialPosition(145.4 * HALF_INCH, range, HALF_INCH)).toBe(145);
    expect(dialPosition(145.6 * HALF_INCH, range, HALF_INCH)).toBe(146);
    expect(dialPosition(10, range, HALF_INCH)).toBe(96);
    expect(dialPosition(999, range, HALF_INCH)).toBe(336);
  });

  it('keeps its stops inside a range whose ends are not on one', () => {
    expect(dialEnds({ min: 3.01, max: 11.99 }, 0.1)).toEqual([31, 119]);
  });

  it('goes to the next stop by an arrow key, from a stop and from between two', () => {
    for (const at of [96, 145, 149, 336]) {
      expect(stopFrom(at * HALF_INCH, 1, HALF_INCH)).toBeCloseTo((at + 1) * HALF_INCH, 9);
      expect(stopFrom(at * HALF_INCH, -1, HALF_INCH)).toBeCloseTo((at - 1) * HALF_INCH, 9);
      expect(stopFrom(at * HALF_INCH, 10, HALF_INCH)).toBeCloseTo((at + 10) * HALF_INCH, 9);
    }
    expect(stopFrom(145.3 * HALF_INCH, 1, HALF_INCH)).toBeCloseTo(146 * HALF_INCH, 9);
    expect(stopFrom(145.3 * HALF_INCH, -1, HALF_INCH)).toBeCloseTo(145 * HALF_INCH, 9);
  });
});

describe('a length as the field shows it and takes it', () => {
  it('is in feet and inches for a length of the whole board, and reads back as itself', () => {
    expect(boardNumber(187.96, FT)).toBe(`6' 2"`);
    expect(boardNumber(46.99, FT)).toBe(`18 1/2"`);
    expect(boardNumber(187.96, MM)).toBe('1879.6');
    for (const inches of [48, 71.5, 72, 74.25, 80.5, 168]) {
      expect(parseLength(boardNumber(inches * 2.54, FT), FT)).toBeCloseTo(inches * 2.54, 6);
    }
  });

  it('is written in the display unit at its decimals', () => {
    expect(lengthNumber(11.54, CM)).toBe('11.54');
    expect(lengthNumber(11.54, MM)).toBe('115.4');
    expect(lengthNumber(2.54, IN)).toBe('1.000');
  });

  it('is typed in the display unit and read back in cm, and is none when it is not a number', () => {
    expect(parseLength('12', CM)).toBeCloseTo(12, 9);
    expect(parseLength('120', MM)).toBeCloseTo(12, 9);
    expect(parseLength('5', IN)).toBeCloseTo(12.7, 9);
    expect(parseLength('wide', CM)).toBeNull();
  });

  it('steps by the unit’s fine step, ten times that with Shift', () => {
    expect(lengthStep(CM, false)).toBeCloseTo(0.1, 9);
    expect(lengthStep(CM, true)).toBeCloseTo(1, 9);
    expect(lengthStep(MM, false)).toBeCloseTo(0.05, 9);
    expect(lengthStep(IN, false)).toBeCloseTo(2.54 / 16, 9);
  });
});

describe('why a dial is off', () => {
  it('gives the width of every shape and none of a Custom tail', () => {
    for (const shape of TAIL_SHAPES) expect(widthOffReason(shape)).toBeNull();
    expect(widthOffReason('custom')).toMatch(/drawn by hand/);
  });

  it('gives the notch to a swallow and a fish alone, and says what to choose', () => {
    expect(notchOffReason('swallow')).toBeNull();
    expect(notchOffReason('fish')).toBeNull();
    expect(notchOffReason('squash')).toBe(
      'This tail has no notch. Choose Swallow or Fish to cut one.',
    );
    expect(notchOffReason('custom')).toMatch(/Choose Swallow or Fish first/);
  });
});

describe('what is said when a number is held', () => {
  const range = { min: 5, max: 20 };
  it('names the dial and the end it was held at, in the display unit', () => {
    expect(heldNote('Width', 30, range, CM)).toBe(
      'Width held at the most this tail can have, 20.00 cm.',
    );
    expect(heldNote('Width', 1, range, MM)).toBe(
      'Width held at the least this tail can have, 50.0 mm.',
    );
    expect(heldNote('Notch depth', 20.0000000001, range, CM)).toBeNull();
    expect(heldNote('Radius', 10, range, CM)).toBeNull();
    expect(heldNote('Radius', 10, null, CM)).toBeNull();
  });
});
