// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Deck panel's words and numbers, with no React: what a crown on the dial makes of the deck, and the plain reasons the
 * dial is off.
 */
import {
  CROWN_MIN,
  type DeckCrownRange,
  type DeckShapeName,
  type DeckShapeRequest,
} from '@openshaper/store/rails';
import { fmtLen, type LengthUnit } from '../format';

/** The dial's own range, from a level deck to the most crown the station holds. */
export const crownRange = (range: DeckCrownRange | null): DeckCrownRange | null =>
  range && { min: 0, max: range.max };

/** The deck a crown (cm) on the dial asks for: a dome, and level below the least crown a dome has. */
export const deckOfCrown = (crown: number): DeckShapeRequest =>
  crown < CROWN_MIN ? { shape: 'flat' } : { shape: 'domed', crown };

/** Why the crown dial is off, in a sentence, or null when it is on. */
export function crownOffReason(shape: DeckShapeName, canHold: boolean): string | null {
  if (shape === 'custom') {
    return 'This curve is drawn by hand, and a crown would replace it. Choose a deck above first.';
  }
  return canHold ? null : 'This station is too thin for a crown of its own.';
}

/** How far (cm) a crown may be past the most a station holds before it counts as held: the rounding of that most. */
const HELD_SLACK = 1e-9;

/** What to say when a crown asked for was held at the most the station can hold, or null when it was not. */
export function heldNote(
  asked: number,
  range: DeckCrownRange | null,
  units: LengthUnit,
): string | null {
  if (range === null || !(asked > range.max + HELD_SLACK)) return null;
  return `Held at the most this station can hold, ${fmtLen(range.max, units)}.`;
}
