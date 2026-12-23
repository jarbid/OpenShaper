// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck's pick list: how much the deck falls from the stringer to the rail, as a share of the board's thickness, the
 * same share from nose to tail as real boards have it. Measured on 26 boards (`docs/design/feature-presets.md` 8).
 */
import type { RailsBoard } from '@openshaper/board2';
import { deckShapeAt, domedSpline, flatSpline, wallFallMax, type DeckSide } from '../deck-shapes';
import { splineToCurve, stationSplines } from '../project';
import type { StationCurves } from '../types';
import { lengthOf, unlessSame, type PresetList } from './preset';

export type DeckPresetId = 'flat' | 'medium' | 'domed';

/** The deck's fall at the rail's wall, as a share of the thickness at the stringer. */
const FALL: Readonly<Record<DeckPresetId, number>> = { flat: 0.22, medium: 0.38, domed: 0.5 };

/** A deck that falls by less than the first is flat, by less than the second medium: halfway between the choices. */
const MEDIUM_FROM = 0.3;
const DOMED_FROM = 0.44;

/** The station nearest the middle of the board, by its index: where the deck is widest, and read. */
export function middleStation(doc: RailsBoard): number {
  const middle = lengthOf(doc) / 2;
  const far = (i: number) => Math.abs(doc.stations[i]!.x - middle);
  return doc.stations.reduce((best, _s, i) => (far(i) < far(best) ? i : best), 0);
}

/** Every station's curves on one side of the board, its deck fallen by `share` of its own thickness at the wall. */
function decksOf(doc: RailsBoard, side: DeckSide, share: number): readonly StationCurves[] {
  const entries = stationSplines(doc, side);
  return doc.stations.map((st, i) => {
    const curves = side === 'minus' ? (st.minus ?? st.plus) : st.plus;
    const { w, T } = entries[i]!;
    if (!(w > 0 && T > 0)) return curves;
    const wall = Math.min(share * T, wallFallMax(entries[i]!));
    const deck = wall > 0 ? domedSpline(w, T, wall) : flatSpline(w, T);
    return { ...curves, deck: splineToCurve(deck, w, T) };
  });
}

export const DECK_PRESETS: PresetList<DeckPresetId> = {
  name: 'Deck',
  choices: [
    {
      id: 'flat',
      label: 'Flat',
      note: 'Thick out to the rails: more volume and more stable. Usual on longboards and mid-lengths.',
    },
    {
      id: 'medium',
      label: 'Medium',
      note: 'Falls gently to the rails. The usual shortboard deck.',
    },
    {
      id: 'domed',
      label: 'Domed',
      note: 'High in the middle with thin rails, so the board tips onto its rail easily.',
    },
  ],
  apply: (doc, id) => {
    const plus = decksOf(doc, 'plus', FALL[id]);
    const minus = decksOf(doc, 'minus', FALL[id]);
    const stations = doc.stations.map((st, i) => ({
      ...st,
      plus: plus[i]!,
      ...(st.minus === undefined ? {} : { minus: minus[i]! }),
    }));
    return unlessSame(doc, { ...doc, stations });
  },
  /** What the deck is at the middle of the board; a station drawn by hand anywhere makes it the shaper's own. */
  read: (doc) => {
    if (doc.stations.some((_s, i) => deckShapeAt(doc, i)?.shape === 'custom')) return null;
    const station = middleStation(doc);
    const reading = deckShapeAt(doc, station);
    if (reading === null) return null;
    // a level deck has no fall
    const share = (reading.wallFall ?? 0) / stationSplines(doc, 'plus')[station]!.T;
    return share < MEDIUM_FROM ? 'flat' : share < DOMED_FROM ? 'medium' : 'domed';
  },
};
