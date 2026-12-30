// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual decks of a board of curves (docs/design/feature-presets.md 8 and 13): how far the deck has fallen half way, three
 * quarters and nine tenths of the way out to the rail, as shares of the thickness, the same from the tail to the nose as on
 * real boards.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import { DECK_CHOICES, type DeckPresetId } from '../deck-choices';
import type { CurveReader } from './edits';
import { sectionValue } from './section-edits';

const SHARES = [0.5, 0.75, 0.9] as const;
export const DECK_FALL: Readonly<Record<DeckPresetId, readonly [number, number, number]>> = {
  flat: [0.03, 0.14, 0.28],
  medium: [0.07, 0.22, 0.4],
  domed: [0.1, 0.3, 0.47],
};

/** A fall this near a choice's is that choice's: half a hundredth of the thickness, about a third of a millimetre. */
const SAME_FALL = 0.005;

const usualLines = (id: DeckPresetId): CurvesBoard['deckLines'] =>
  SHARES.map((share, k) => ({
    share,
    points: [
      [0, DECK_FALL[id][k]!],
      [1, DECK_FALL[id][k]!],
    ],
  }));

const sameLines = (a: CurvesBoard['deckLines'], id: DeckPresetId, within: number): boolean =>
  a.length === SHARES.length &&
  a.every(
    ({ share, points }, k) =>
      share === SHARES[k] && points.every((p) => Math.abs(p[1] - DECK_FALL[id][k]!) <= within),
  );

export interface DeckRead {
  /** The choice the deck is nearest to in the middle of the board: every deck is one of them. */
  readonly id: DeckPresetId;
  /** It is that one from tail to nose. */
  readonly usual: boolean;
}

export function readDeck(board: CurvesBoard, r: CurveReader): DeckRead {
  // a line is known by its share: a board may have one that no choice has
  const falls = board.deckLines.flatMap(({ share }, line) => {
    const k = SHARES.findIndex((s) => s === share);
    return k < 0 ? [] : [{ k, fall: sectionValue(board, { part: 'deck', line }, 0.5, r) }];
  });
  const far = (id: DeckPresetId): number =>
    falls.reduce((sum, { k, fall }) => sum + Math.abs(fall - DECK_FALL[id][k]!), 0);
  const id = DECK_CHOICES.map((c) => c.id).reduce((a, b) => (far(b) < far(a) ? b : a));
  return { id, usual: sameLines(board.deckLines, id, SAME_FALL) };
}

/** The board with a usual deck. The board itself where it has just that already. */
export const setDeck = (board: CurvesBoard, id: DeckPresetId): CurvesBoard =>
  sameLines(board.deckLines, id, 0) ? board : { ...board, deckLines: usualLines(id) };
