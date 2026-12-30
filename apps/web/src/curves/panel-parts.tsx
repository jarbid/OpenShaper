// SPDX-License-Identifier: GPL-3.0-or-later
/** What the panels of the new screen's steps have in common. */
import type { CurvesStore, PlaceName } from '@openshaper/store/curves';
import { useMemo, type ReactNode } from 'react';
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

/** A number's field with its name before it. */
export function Named({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span>{name}</span>
      {children}
    </div>
  );
}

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
    <Named name={name}>
      <NumField
        label={name}
        shown={cmToUnitNumber(value, units).toFixed(unitDecimals(units))}
        parse={(t) => parseLen(t, units)}
        suffix={unitSuffix(units)}
        edit={edit}
        onCommit={onSet}
        onStep={(dir, big) => onSet(value + dir * nudgeStep(units, big))}
      />
    </Named>
  );
}

/** One arrow key's step of a share: a hundredth, or five of them. */
export const shareStep = (dir: -1 | 1, big: boolean): number => (dir * (big ? 5 : 1)) / 100;

/** A share of something with its name before it, in hundredths. */
export function Share({
  name,
  value,
  edit,
  onSet,
}: {
  name: string;
  value: number;
  edit: EditGroup;
  onSet: (share: number) => void;
}) {
  return (
    <Named name={name}>
      <NumField
        label={name}
        shown={(100 * value).toFixed(0)}
        parse={(t) => {
          const n = Number(t.replace(',', '.').replace('%', ''));
          return t.trim() !== '' && Number.isFinite(n) ? n / 100 : null;
        }}
        suffix="%"
        edit={edit}
        onCommit={onSet}
        onStep={(dir, big) => onSet(value + shareStep(dir, big))}
      />
    </Named>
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

/** What the four places of a contour or of a hard line are called, tail to nose. */
export const PLACE_WORDS: Readonly<Record<PlaceName, string>> = {
  start: 'Begins',
  full: 'Full from',
  fade: 'Full to',
  end: 'Gone by',
};

const SLIDER_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
]);

/** A number pulled along a line: one undo step from taking hold to letting go. */
export function Slider({
  name,
  value,
  max,
  step,
  said,
  spoken = said,
  edit,
  onSet,
  disabled,
  describedBy,
}: {
  name: string;
  value: number;
  max: number;
  step: number;
  /** The number as it stands beside the name, and as it is read out. */
  said: string;
  spoken?: string;
  edit: EditGroup;
  onSet: (value: number) => void;
  disabled?: boolean;
  /** The line under it that says more, by its id. */
  describedBy?: string | undefined;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="flex justify-between">
        {name}
        <span className="text-muted-foreground tabular-nums">{said}</span>
      </span>
      <input
        type="range"
        aria-label={name}
        disabled={disabled}
        aria-describedby={describedBy}
        aria-valuetext={spoken}
        min={0}
        max={max}
        step={step}
        value={value}
        onPointerDown={edit.begin}
        onPointerUp={edit.end}
        onPointerCancel={edit.end}
        onKeyDown={(e) => {
          if (!SLIDER_KEYS.has(e.key)) return;
          // its own keys: held, they are one step, and they are not the chosen point's
          e.stopPropagation();
          edit.begin();
        }}
        onKeyUp={edit.end}
        onBlur={edit.end}
        onChange={(e) => onSet(Number(e.target.value))}
        className="h-5 w-full accent-[var(--primary)] pointer-coarse:h-11"
      />
    </label>
  );
}
