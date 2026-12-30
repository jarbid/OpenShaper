// SPDX-License-Identifier: GPL-3.0-or-later
/** The wings in the panel of the outline: the usual choices, and under Fine tune the numbers of each pair. */
import type { CurvesBoard } from '@openshaper/board2/core';
import {
  addWing,
  readWingChoice,
  readWings,
  setWings,
  usualWings,
  WING_CHOICES,
  type CurvesStore,
} from '@openshaper/store/curves';
import { Button } from '@openshaper/ui';
import { useMemo } from 'react';
import { useStore } from 'zustand';
import { PickList } from '../components/pick-list';
import type { LengthUnit } from '../lengths';
import { READER } from './engine';
import { WING_PICTURES } from './outline-pictures';
import { Length, useEditGroup } from './panel-parts';
import { useHalf } from './half';

export function WingList({ store, board }: { store: CurvesStore; board: CurvesBoard }) {
  const { id, usual } = useMemo(() => readWingChoice(board, READER), [board]);
  const unfit = useMemo(
    () =>
      WING_CHOICES.map((c) => c.id).filter(
        (to) => to !== id && !setWings(board, usualWings(board, to, READER), READER),
      ),
    [board, id],
  );
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">Wings</h3>
      <PickList
        label="Wings"
        testId="curves-wings"
        choices={WING_CHOICES}
        pictures={WING_PICTURES}
        columns={3}
        value={id}
        changed={!usual}
        none="Wings of your own."
        unfit={unfit}
        unfitNote="A greyed choice has no room on this tail."
        onChoose={(to) => store.getState().chooseWings(to)}
      />
    </section>
  );
}

/** What each pair is called, the one nearest the tail first. */
const NAMES: readonly (readonly string[])[] = [
  [],
  ['Wing'],
  ['Rear wing', 'Front wing'],
  ['Rear wing', 'Middle wing', 'Front wing'],
];

export function WingNumbers({ store, units }: { store: CurvesStore; units: LengthUnit }) {
  const board = useHalf(store);
  const oneSide = useStore(store, (s) => s.side !== 'both');
  const edit = useEditGroup(store);
  const { setWing } = store.getState();
  const wings = readWings(board);
  const full = useMemo(() => addWing(board, READER) === board, [board]);
  const numbers = wings.map((w, i) => {
    const name = NAMES[wings.length]?.[i] ?? `Wing ${i + 1}`;
    return (
      <section key={i} aria-label={name} className="flex flex-col gap-2">
        <Length
          name={`${name} from the tail`}
          value={w.at}
          units={units}
          edit={edit}
          onSet={(at) => setWing(i, { at })}
        />
        <Length
          name={`${name} depth`}
          value={w.depth}
          units={units}
          edit={edit}
          onSet={(depth) => setWing(i, { depth })}
        />
        <Length
          name={`${name} corner radius`}
          value={w.radius}
          units={units}
          edit={edit}
          onSet={(radius) => setWing(i, { radius })}
        />
      </section>
    );
  });
  return (
    <>
      {numbers}
      {wings.length > 0 && (
        <Button
          size="sm"
          variant="secondary"
          disabled={full}
          onClick={() => store.getState().addWing()}
        >
          {oneSide ? 'Add a wing on this side' : 'Add a pair of wings'}
        </Button>
      )}
      {wings.length > 1 && (
        <Button size="sm" variant="secondary" onClick={() => store.getState().removeWing()}>
          {oneSide ? 'Take the front wing off' : 'Take the front pair off'}
        </Button>
      )}
    </>
  );
}
