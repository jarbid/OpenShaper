// SPDX-License-Identifier: GPL-3.0-or-later
/** Every pick list of a rails board, by the feature it is for. */
import type { RailsBoard } from '@openshaper/board2';
import { BOTTOM_PRESETS } from './bottoms';
import { DECK_PRESETS } from './decks';
import { FIN_CHOICES } from './fins';
import type { PresetList } from './preset';
import { RAIL_PRESETS } from './rails';
import { NOSE_ROCKER_PRESETS, TAIL_ROCKER_PRESETS } from './rockers';
import { TAIL_PRESETS } from './tails';

/** The lists, in the order they are put on a new board: the hard edge of the rails ends at the front fins. */
export const PRESETS = {
  tail: TAIL_PRESETS,
  fins: FIN_CHOICES,
  noseRocker: NOSE_ROCKER_PRESETS,
  tailRocker: TAIL_ROCKER_PRESETS,
  deck: DECK_PRESETS,
  rails: RAIL_PRESETS,
  bottom: BOTTOM_PRESETS,
};

export type PresetFeature = keyof typeof PRESETS;

/** The ids of a feature's choices. */
export type PresetIdOf<F extends PresetFeature> =
  (typeof PRESETS)[F] extends PresetList<infer Id> ? Id : never;

/** The list of one feature, typed by its own ids. */
export const presetsOf = <F extends PresetFeature>(feature: F): PresetList<PresetIdOf<F>> =>
  PRESETS[feature] as unknown as PresetList<PresetIdOf<F>>;

/** One choice of every list: what a kind of board has when it is new. */
export type PresetChoices = { readonly [F in PresetFeature]: PresetIdOf<F> };

/** `doc` with a choice of every list on it, put on in the lists' order. */
export const withPresets = (doc: RailsBoard, choices: PresetChoices): RailsBoard => {
  const put = <F extends PresetFeature>(board: RailsBoard, feature: F): RailsBoard =>
    presetsOf(feature).apply(board, choices[feature]);
  return (Object.keys(PRESETS) as PresetFeature[]).reduce(put, doc);
};

/**
 * `next`, an edit of `was`, with the usual choices kept: a feature of `was` that is exactly one of its choices, every number of
 * it, is put at that choice again on `next`. A feature changed by hand is left as the edit made it.
 */
export const keepingPresets = (was: RailsBoard, next: RailsBoard): RailsBoard => {
  const keep = <F extends PresetFeature>(board: RailsBoard, feature: F): RailsBoard => {
    const list = presetsOf(feature);
    const id = list.read(was);
    return id !== null && list.apply(was, id) === was ? list.apply(board, id) : board;
  };
  return (Object.keys(PRESETS) as PresetFeature[]).reduce(keep, next);
};

export { choiceOf, type Preset, type PresetList } from './preset';
export type { BottomPresetId } from './bottoms';
export type { DeckPresetId } from './decks';
export type { RailPresetId } from './rails';
export type { RockerPresetId } from './rockers';
export type { TailPresetId } from './tails';
