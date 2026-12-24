// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The panel of the fins: the usual setups and what holds them, what to say of a fin that does not fit, and under Fine tune
 * the numbers of the chosen fin.
 */
import type { Fin } from '@openshaper/board2/core';
import {
  FIN_CHOICES,
  finsOf,
  FIRST_SYSTEM,
  readFins,
  type CurvesStore,
  type FinNumber,
  type FinSystem,
} from '@openshaper/store/curves';
import { Select } from '@openshaper/ui';
import { useStore } from 'zustand';
import { FineTune } from '../components/fine-tune';
import { NumField, type EditGroup } from '../components/num-field';
import { PickList } from '../components/pick-list';
import { localizeLengths, type LengthUnit } from '../lengths';
import type { BoardPoint } from './board-points';
import { FIN_PICTURES } from './fin-pictures';
import { Length, Named, useEditGroup } from './panel-parts';
import type { CurvesView } from './use-curves-surface';

const SYSTEMS: readonly [FinSystem, string][] = [
  ['fcs-ii', 'FCS II'],
  ['futures', 'Futures'],
  ['fcs-x2', 'FCS (x2 plugs)'],
  ['glass-on', 'Glassed on'],
];
const BLADES: readonly [Fin['blade'], string][] = [
  ['side', 'Side fin'],
  ['single', 'Single'],
  ['noserider', 'Noserider'],
  ['keel', 'Keel'],
];
const FOILS: readonly [Fin['foil'], string][] = [
  ['flat', 'Flat inside'],
  ['80/20', '80/20'],
  ['50/50', 'Both sides (50/50)'],
];

/** An angle with its name before it, in degrees; an arrow key is half a degree, or five of them. */
function Angle({
  name,
  value,
  edit,
  onSet,
}: {
  name: string;
  value: number;
  edit: EditGroup;
  onSet: (degrees: number) => void;
}) {
  return (
    <Named name={name}>
      <NumField
        label={name}
        shown={value.toFixed(1)}
        parse={(t) => {
          const n = Number(t.replace(',', '.').replace('°', ''));
          return t.trim() !== '' && Number.isFinite(n) ? n : null;
        }}
        suffix="°"
        edit={edit}
        onCommit={onSet}
        onStep={(dir, big) => onSet(value + dir * (big ? 2.5 : 0.5))}
      />
    </Named>
  );
}

function Choice<T extends string>({
  name,
  value,
  choices,
  onSet,
}: {
  name: string;
  value: T;
  choices: readonly (readonly [T, string])[];
  onSet: (value: T) => void;
}) {
  return (
    <Named name={name}>
      <Select aria-label={name} value={value} onChange={(e) => onSet(e.target.value as T)}>
        {choices.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </Select>
    </Named>
  );
}

export function FinsPanel({
  store,
  view,
  chosen,
  units,
  onChoose,
}: {
  store: CurvesStore;
  view: CurvesView;
  chosen: BoardPoint | null;
  units: LengthUnit;
  onChoose: (point: BoardPoint | null) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const edit = useEditGroup(store);
  const { chooseFins, chooseFinSystem, setFin, setFinBlade } = store.getState();
  const { id, usual } = readFins(board);
  const fins = finsOf(board);
  const i = chosen?.curve === 'fin' ? chosen.i : null;
  const f = i === null ? undefined : fins[i];
  const length = (name: string, value: number, number: FinNumber) => (
    <Length
      name={name}
      value={value}
      units={units}
      edit={edit}
      onSet={(v) => setFin(i!, number, v)}
    />
  );
  const angle = (name: string, value: number, number: FinNumber) => (
    <Angle name={name} value={value} edit={edit} onSet={(v) => setFin(i!, number, v)} />
  );
  return (
    <>
      <PickList
        label="Fins"
        testId="curves-fins"
        choices={FIN_CHOICES}
        pictures={FIN_PICTURES}
        columns={4}
        value={id}
        changed={!usual}
        none="Fins of your own."
        onChoose={(to) => {
          // another setup's fins are not the one that was chosen
          onChoose(null);
          chooseFins(to);
        }}
      />
      {fins.length > 0 && (
        <Choice
          name="Fin system"
          value={board.fins?.system ?? FIRST_SYSTEM}
          choices={SYSTEMS}
          onSet={chooseFinSystem}
        />
      )}
      {view.fins && view.fins.warnings.length > 0 && (
        <ul
          aria-label="Fins that do not fit"
          className="flex flex-col gap-1 rounded-md border border-destructive p-2 text-xs"
        >
          {view.fins.warnings.map(({ text }) => (
            <li key={text}>{localizeLengths(text, units)}</li>
          ))}
        </ul>
      )}
      <FineTune reveal={i === null ? null : `fin ${i}`}>
        {f && i !== null ? (
          <section aria-label="Chosen fin" className="flex flex-col gap-2">
            {f.where === 'pair' && (
              <p className="text-xs text-muted-foreground">
                The fin on the other side does the same.
              </p>
            )}
            {length('From the tail', f.at * board.length, 'fromTail')}
            {f.where === 'pair' && length('From the rail', f.inset, 'inset')}
            {f.where === 'pair' && angle('Toe', f.toe, 'toe')}
            {f.where === 'pair' && angle('Cant', f.cant, 'cant')}
            {length('Depth', f.depth, 'depth')}
            {length('Base', f.base, 'base')}
            {angle('Lean back', f.sweep, 'sweep')}
            <Choice
              name="Blade"
              value={f.blade}
              choices={BLADES}
              onSet={(blade) => setFinBlade(i, { blade })}
            />
            <Choice
              name="Foil"
              value={f.foil}
              choices={FOILS}
              onSet={(foil) => setFinBlade(i, { foil })}
            />
          </section>
        ) : (
          <p className="text-xs text-muted-foreground">
            Choose a fin on the drawing or on the board to type its numbers, or move it with the
            arrow keys.
          </p>
        )}
      </FineTune>
    </>
  );
}
