// SPDX-License-Identifier: GPL-3.0-or-later
/** The Deck panel's words and numbers: what a crown on the dial makes of the deck, and the reasons the dial is off. */
import { describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../format';
import { crownOffReason, crownRange, deckOfCrown, heldNote } from './deck-panel';

const CM = lengthUnitByKey('cm');
const RANGE = { min: 0.05, max: 4.05 };

describe('the crown dial', () => {
  it('runs from a level deck to the most the station holds', () => {
    expect(crownRange(RANGE)).toEqual({ min: 0, max: 4.05 });
    expect(crownRange(null)).toBeNull();
  });

  it('asks for a dome, and for a level deck below the least crown a dome has', () => {
    expect(deckOfCrown(2.4)).toEqual({ shape: 'domed', crown: 2.4 });
    expect(deckOfCrown(0.05)).toEqual({ shape: 'domed', crown: 0.05 });
    expect(deckOfCrown(0.04)).toEqual({ shape: 'flat' });
    expect(deckOfCrown(0)).toEqual({ shape: 'flat' });
  });

  it('is off for a drawn curve, which it would replace, and for a station too thin; not for a level deck', () => {
    expect(crownOffReason('custom', true)).toMatch(/drawn by hand/);
    expect(crownOffReason('domed', false)).toMatch(/too thin/);
    expect(crownOffReason('domed', true)).toBeNull();
    expect(crownOffReason('flat', true)).toBeNull();
  });

  it('says when a crown was held at the most the station can hold', () => {
    expect(heldNote(9, RANGE, CM)).toBe('Held at the most this station can hold, 4.05 cm.');
    expect(heldNote(4.05, RANGE, CM)).toBeNull();
    expect(heldNote(1, RANGE, CM)).toBeNull();
    expect(heldNote(9, null, CM)).toBeNull();
  });
});
