// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the board is now of what each step chooses, in a word or two: "Squash", "60/40, hard tail", "Thruster". The design
 * list says it under each step's name, so the list is the board at a glance and a panel's heading need not repeat it.
 *
 * Choices only, never numbers: those are in the specs, which are always on screen.
 */
import type { RailsBoard } from '@openshaper/board2';
import { choiceOf, presetsOf, type PresetFeature } from '@openshaper/store/rails';
import { useMemo, useRef, useSyncExternalStore } from 'react';
import { railsStore } from '../store';
import type { StepId } from './steps';

/** What a board that is none of a list's choices is called. */
export const OWN = 'Your own';

/** The name of the choice `doc` is of a feature, or `none` for a board that is none of them. */
export function choiceName(doc: RailsBoard, feature: PresetFeature, none = OWN): string {
  const list = presetsOf(feature);
  const id = list.read(doc);
  return id === null ? none : choiceOf(list, id).label;
}

/** The rocker in one phrase: "Medium", or "High nose, low tail" where the ends differ. An end with no curve is flat. */
function rockerName(doc: RailsBoard): string {
  const [nose, tail] = [
    choiceName(doc, 'noseRocker', 'Flat'),
    choiceName(doc, 'tailRocker', 'Flat'),
  ];
  return nose === tail ? nose : `${nose} nose, ${tail.toLowerCase()} tail`;
}

export const stepChoices = (doc: RailsBoard): Readonly<Record<StepId, string>> => ({
  outline: doc.symmetry === 'asymmetric' ? 'Asymmetric' : 'Mirrored',
  tail: choiceName(doc, 'tail'),
  rocker: rockerName(doc),
  deck: choiceName(doc, 'deck'),
  bottom: choiceName(doc, 'bottom'),
  rails: choiceName(doc, 'rails'),
  fins: choiceName(doc, 'fins'),
});

/**
 * The choices of the board that is open, or null with none. Read from the board as it was when the last edit ended: a drag
 * makes a new board many times a second, and the list has no need to follow it.
 */
export function useStepChoices(): Readonly<Record<StepId, string>> | null {
  const settled = useRef<RailsBoard | null>(null);
  const doc = useSyncExternalStore(railsStore.subscribe, () => {
    const s = railsStore.getState();
    if (!s.editing || settled.current === null) settled.current = s.doc;
    return settled.current;
  });
  return useMemo(() => (doc ? stepChoices(doc) : null), [doc]);
}
