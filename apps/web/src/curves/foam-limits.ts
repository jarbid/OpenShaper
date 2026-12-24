// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * How thin the foam between the deck and a hollow may get (docs/design/engine-requirements.md): under one number the screen
 * says so and where, and under the other an edit is taken back. Both are the shaper's to change, and this browser's.
 */
import type { Thinnest } from '@openshaper/board2/core';
import { readStored, writeStored } from '../persisted';

export interface FoamLimits {
  /** Thinner than this short of the rails, cm: said. A board is thin at its rails whatever its bottom is. */
  readonly warn: number;
  /** Thinner than this anywhere, cm: not made. */
  readonly stop: number;
}

export const USUAL_FOAM: FoamLimits = { warn: 1.2, stop: 0.3 };
/** Thicker than any board: then every hollow would be too deep. */
const MOST = 5;
const KEY = 'bs.curves.foam';

/** Numbers that can be, or null. */
export function foamLimits(warn: unknown, stop: unknown): FoamLimits | null {
  const fits = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= MOST;
  return fits(warn) && fits(stop) ? { warn, stop } : null;
}

export const readFoamLimits = (): FoamLimits =>
  readStored(KEY, USUAL_FOAM, (v) => {
    const { warn, stop } = v as Partial<Record<keyof FoamLimits, unknown>>;
    return foamLimits(warn, stop) ?? USUAL_FOAM;
  });
export const keepFoamLimits = (limits: FoamLimits): void => {
  writeStored(KEY, limits);
};

/** The thinnest place of a board that is worth saying, or null. */
export const thinPlace = (foam: Thinnest | null, { warn }: FoamLimits) =>
  foam?.inside && foam.inside.left < warn ? foam.inside : null;

/**
 * Why an edit is taken back that has left a board as thin as `foam` says, or null: it is under the stop, and thinner than
 * the board was before. One that was as thin already can still be shaped, and made thicker.
 */
export function tooThin(
  foam: Thinnest | null,
  before: Thinnest | null,
  { stop }: FoamLimits,
): string | null {
  if (!foam || foam.all.left >= stop || foam.all.left >= (before?.all.left ?? Infinity))
    return null;
  const { left, x } = foam.all;
  // down, so that it never reads as the limit itself
  const least = (Math.floor(100 * left) / 100).toFixed(2);
  return `Too thin: ${least} cm of foam would be left ${x.toFixed(1)} cm from the tail, and the least is ${stop} cm.`;
}
