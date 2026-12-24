// SPDX-License-Identifier: GPL-3.0-or-later
import type { Foam, Thinnest } from '@openshaper/board2/core';
import { beforeEach, expect, it } from 'vitest';
import {
  foamLimits,
  keepFoamLimits,
  readFoamLimits,
  thinPlace,
  tooThin,
  USUAL_FOAM,
} from './foam-limits';

const at = (left: number): Foam => ({ left, x: 20, y: 5 });
const foam = (all: number, inside: number | null): Thinnest => ({
  all: at(all),
  inside: inside === null ? null : at(inside),
});

beforeEach(() => localStorage.clear());

it('says the place where a hollow leaves little, and not that a rail is thin', () => {
  expect(thinPlace(foam(0.9, 1.1), USUAL_FOAM)).toEqual(at(1.1));
  expect(thinPlace(foam(0.9, 1.2), USUAL_FOAM)).toBeNull();
  expect(thinPlace(foam(0.9, null), USUAL_FOAM)).toBeNull();
  expect(thinPlace(null, USUAL_FOAM)).toBeNull();
  expect(thinPlace(foam(0.9, 1.6), { ...USUAL_FOAM, warn: 2 })).toEqual(at(1.6));
});

it('stops an edit that leaves too little, and none of a board that was as thin already', () => {
  const stopped =
    'Too thin: 0.20 cm of foam would be left 20.0 cm from the tail, and the least is 0.3 cm.';
  expect(tooThin(foam(0.2, null), null, USUAL_FOAM)).toBe(stopped);
  expect(tooThin(foam(0.2, null), foam(1.4, 2), USUAL_FOAM)).toBe(stopped);
  expect(tooThin(foam(0.299, null), null, USUAL_FOAM)).toContain('0.29 cm of foam');
  expect(tooThin(foam(0.3, null), null, USUAL_FOAM)).toBeNull();
  // made no thinner, or thicker
  expect(tooThin(foam(0.2, null), foam(0.2, null), USUAL_FOAM)).toBeNull();
  expect(tooThin(foam(0.2, null), foam(0.1, null), USUAL_FOAM)).toBeNull();
  expect(tooThin(null, foam(1, 2), USUAL_FOAM)).toBeNull();
});

it('keeps the shaper’s numbers, and none that cannot be', () => {
  expect(readFoamLimits()).toEqual(USUAL_FOAM);
  keepFoamLimits({ warn: 1.5, stop: 0.5 });
  expect(readFoamLimits()).toEqual({ warn: 1.5, stop: 0.5 });
  expect(foamLimits(-1, 0.3)).toBeNull();
  expect(foamLimits(1, 9)).toBeNull();
  for (const broken of ['{"warn":"a","stop":1}', 'null', '{']) {
    localStorage.setItem('bs.curves.foam', broken);
    expect(readFoamLimits()).toEqual(USUAL_FOAM);
  }
});
