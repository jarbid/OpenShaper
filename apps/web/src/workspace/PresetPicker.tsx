// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A feature's pick list on the rails board (`presets/` of the store): what the board is now, and a choice put on the whole
 * board as one undo step. It says so when a choice replaced something of the shaper's own, and when the board could only come
 * near it.
 */
import { choiceOf, presetsOf, type PresetFeature, type PresetIdOf } from '@openshaper/store/rails';
import type { RailsBoard } from '@openshaper/board2';
import { useMemo, useState } from 'react';
import { PickList } from '../components/pick-list';
import { PICTURES, type Picture } from '../preset-pictures';
import { railsStore } from '../store';
import { useRailsDoc } from './deck-data';
import { choiceName } from './step-choices';

/** What the board is of a feature: the choice it reads as, with its name, and whether its numbers are the usual ones. */
export interface PresetReading<F extends PresetFeature> {
  readonly value: PresetIdOf<F> | null;
  /** The choice's name, or what a heading calls a board that is none of them. */
  readonly label: string;
  readonly changed: boolean;
}

export function usePreset<F extends PresetFeature>(feature: F): PresetReading<F> | null {
  const doc = useRailsDoc();
  return useMemo(() => {
    if (!doc) return null;
    const list = presetsOf(feature);
    const value = list.read(doc);
    return {
      value,
      label: choiceName(doc, feature),
      changed: value !== null && list.apply(doc, value) !== doc,
    };
  }, [doc, feature]);
}

/** What a board that is none of the choices is, and what choosing one does to it. */
const NONE: Readonly<Record<PresetFeature, string>> = {
  tail: 'A tail of your own, or two sides that differ. Choose one to replace it; undo brings it back.',
  fins: '',
  noseRocker: 'The nose is flat, so there is no curve to lift. Raise it in the drawing first.',
  tailRocker: 'The tail is flat, so there is no curve to lift. Raise it in the drawing first.',
  deck: 'A deck of your own at one station or more. Choose one to replace it along the whole board; undo brings it back.',
  rails: 'Rails of your own. Choose a set to replace them; undo brings them back.',
  bottom: 'A mix of contours of your own. Choose one to replace them; undo brings them back.',
};

export function PresetPicker<F extends PresetFeature>({
  feature,
  columns,
}: {
  feature: F;
  columns: 2 | 3 | 4;
}) {
  const doc = useRailsDoc();
  const reading = usePreset(feature);
  // what the last choice did, and the board it was said of: the next edit, from anywhere, takes it away
  const [said, setSaid] = useState<{ text: string; doc: RailsBoard | null } | null>(null);
  if (!doc || !reading) return null;
  const list = presetsOf(feature);
  const flatEnd = reading.value === null && (feature === 'noseRocker' || feature === 'tailRocker');

  const choose = (id: PresetIdOf<F>) => {
    railsStore.getState().choosePreset(feature, id);
    const next = railsStore.getState().doc;
    const { label } = choiceOf(list, id);
    const text =
      next === doc || next === null
        ? ''
        : list.read(next) !== id
          ? `As near ${label} as the rest of this board allows.`
          : reading.value === null
            ? `Replaced your own with ${label}. Undo brings it back.`
            : '';
    setSaid({ text, doc: next });
  };

  return (
    <div className="flex flex-col gap-1">
      <PickList
        label={list.name}
        testId={`preset-${feature}`}
        choices={list.choices}
        pictures={PICTURES[feature] as Readonly<Record<PresetIdOf<F>, Picture>>}
        columns={columns}
        value={reading.value}
        changed={reading.changed}
        none={NONE[feature]}
        off={flatEnd ? NONE[feature] : null}
        onChoose={choose}
      />
      {said !== null && said.text !== '' && said.doc === doc ? (
        <p role="status" className="text-xs text-muted-foreground">
          {said.text}
        </p>
      ) : null}
    </div>
  );
}
