// SPDX-License-Identifier: GPL-3.0-or-later
/** What the panels of the new screen's steps have in common. */
import type { CurvesStore } from '@openshaper/store/curves';
import { useMemo } from 'react';
import { NumField, type EditGroup } from '../components/num-field';
import {
  cmToUnitNumber,
  fineLengthStep,
  parseLen,
  unitDecimals,
  unitSuffix,
  type LengthUnit,
} from '../lengths';
import { NUDGE } from '../shortcut-keys';

/** One arrow key's step, cm: the display unit's fine step, or `NUDGE.shiftFactor` of them. */
export const nudgeStep = (units: LengthUnit, big: boolean): number =>
  (fineLengthStep(units) * (big ? NUDGE.shiftFactor : 1)) / cmToUnitNumber(1, units);

/** Makes a held arrow key in a field one undo step of `store`. */
export const useEditGroup = (store: CurvesStore): EditGroup =>
  useMemo(
    () => ({
      begin: () => store.getState().beginEdit(),
      end: () => store.getState().editing && store.getState().endEdit(),
    }),
    [store],
  );

/** A length with its name before it, to type or to step with the arrow keys. */
export function Length({
  name,
  value,
  units,
  edit,
  onSet,
}: {
  name: string;
  value: number;
  units: LengthUnit;
  edit: EditGroup;
  onSet: (cm: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span>{name}</span>
      <NumField
        label={name}
        shown={cmToUnitNumber(value, units).toFixed(unitDecimals(units))}
        parse={(t) => parseLen(t, units)}
        suffix={unitSuffix(units)}
        edit={edit}
        onCommit={onSet}
        onStep={(dir, big) => onSet(value + dir * nudgeStep(units, big))}
      />
    </div>
  );
}

/** Whether a drawing shows the curvature of its curve, and how to read that. */
export function CombSwitch({
  on,
  more,
  onChange,
}: {
  on: boolean;
  more?: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <>
      <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => onChange(e.target.checked)}
          className="accent-[var(--primary)]"
        />
        Show how the curve bends
      </label>
      {on && (
        <p className="text-xs text-muted-foreground">
          Longer teeth, tighter bend. On a smooth curve their ends make a smooth line; a bump or a
          dip in it is a bump or a flat in the board. {more}
        </p>
      )}
    </>
  );
}
