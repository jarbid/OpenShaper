// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The four places of what comes in and goes along the board, from tail to nose: where it begins, where it is fully there,
 * where it starts to go and is gone. A contour of the bottom and a hard line of the rail have them.
 */
import type { Places } from '@openshaper/board2/core';
import { hold } from './edits';

export type PlaceName = 'start' | 'full' | 'fade' | 'end';
export const PLACE_NAMES: readonly PlaceName[] = ['start', 'full', 'fade', 'end'];

/** What a hand may do with them. Lengths are cm. */
export interface PlaceRules {
  /** The board's length. */
  readonly length: number;
  /** The shortest it can be made to come in or fade. */
  readonly least: number;
  /** The shares of the length it must stay between. */
  readonly room: readonly [number, number];
}

const moved = (was: Places, places: Places): Places =>
  places.every((p, k) => p === was[k]) ? was : places;

/** The places with one of them `x` cm from the tail, or as near as the others let it. The same where it has no such place. */
export function movePlace(
  places: Places,
  which: PlaceName,
  x: number,
  { length, least, room: [low, high] }: PlaceRules,
): Places {
  const [start, full, fade, end] = places;
  if (which === 'start' || which === 'full' ? full === 0 : fade === 1) return places;
  // one that is shorter already may stay so
  const shortest = (had: number): number => Math.min(had, least / length);
  const [come, go] = [shortest(full - start), shortest(end - fade)];
  const range = {
    start: { min: 0, max: full - come },
    full: { min: start + come, max: fade },
    fade: { min: full, max: end - go },
    end: { min: fade + go, max: 1 },
  }[which];
  const to = hold(x / length, {
    min: Math.max(range.min, low),
    max: Math.min(range.max, high),
  });
  return moved(
    places,
    PLACE_NAMES.map((p, k) => (p === which ? to : places[k]!)) as unknown as Places,
  );
}

/** The end nearer the tail, or the nose. */
export type PlacesEnd = 'tail' | 'nose';

export interface EndRules extends PlaceRules {
  /** How long it comes in or fades that did not before, as a share of the length. */
  readonly usual: number;
  /** How near the tail and the nose an end is pulled to run off the board, cm. 0: never. */
  readonly off: Readonly<Record<PlacesEnd, number>>;
}

/**
 * The places with an end pulled to `x` cm from the tail. It comes in or fades over as long as it did, or over less where the
 * other end leaves no room. Pulled to an end of the board it may run off it, and pulled in again it fades out.
 */
export function pullEnd(
  places: Places,
  which: PlacesEnd,
  x: number,
  { length, least, usual, off, room: [low, high] }: EndRules,
): Places {
  const [start, full, fade, end] = places;
  const short = least / length;
  if (which === 'nose') {
    if (off.nose > 0 && high >= 1 && x > length - off.nose)
      return moved(places, [start, full, 1, 1]);
    const to = hold(x / length, { min: Math.min(end, full + short), max: Math.min(1, high) });
    return moved(places, [start, full, Math.max(full, to - (end - fade || usual)), to]);
  }
  if (low <= 0 && x < off.tail) return moved(places, [0, 0, fade, end]);
  if (full === 0 && fade < short) return places;
  const to = Math.max(low, Math.min(x / length, Math.max(start, fade - short)));
  return moved(places, [to, Math.min(fade, to + (full - start || usual)), fade, end]);
}
