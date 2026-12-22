// SPDX-License-Identifier: GPL-3.0-or-later
/** The dial a length is set by: a number to type in the display unit, a slider, and arrow-key steps. */
import { fmtLen, unitSuffix, type LengthUnit } from '../format';
import { NumField } from './RailPanel';
import {
  DIAL_STEPS,
  dialFromPosition,
  dialPosition,
  lengthNumber,
  lengthStep,
  parseLength,
  type DialRange,
} from './tail-panel';
import { useCoalescedEdit } from './use-coalesced-edit';

const SLIDER_KEYS = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
];

export interface LengthDialProps {
  /** The dial's name: "Tail width", "Thickness", "Nose rocker". */
  name: string;
  testId: string;
  units: LengthUnit;
  /** The value now (cm), or null where the tail has none. */
  value: number | null;
  range: DialRange | null;
  /** Why the dial is off, or null. */
  off?: string | null;
  onSet: (asked: number) => void;
  /** A corner's row: no heading line, no ends of the range. */
  compact?: boolean;
}

/** A number, a slider and its ends: the dial every length of a panel's face is set by. */
export function LengthDial({
  name,
  testId,
  units,
  value,
  range,
  off = null,
  onSet,
  compact = false,
}: LengthDialProps) {
  const edit = useCoalescedEdit();
  const disabled = off !== null || value === null || range === null;
  const shown = value === null ? '–' : lengthNumber(value, units);
  const reading = value === null ? '' : fmtLen(value, units);
  const step = (dir: 1 | -1, big: boolean) => {
    if (value !== null) onSet(value + dir * lengthStep(units, big));
  };

  return (
    <div className="flex flex-col gap-1" data-dial={testId}>
      <div className="flex items-center justify-between gap-2">
        {compact ? null : <span className="flex-1 text-sm font-medium">{name}</span>}
        {disabled ? (
          <span className="inline-flex items-center gap-1" title={off ?? undefined}>
            <span className="flex h-8 w-20 items-center justify-end rounded-md border border-input bg-muted/40 px-2 text-xs tabular-nums text-muted-foreground">
              {shown}
            </span>
            <span className="w-6 text-xs text-muted-foreground">{unitSuffix(units)}</span>
          </span>
        ) : (
          <NumField
            label={`${name} number`}
            shown={shown}
            parse={(t) => parseLength(t, units)}
            suffix={unitSuffix(units)}
            onStep={step}
            onCommit={onSet}
          />
        )}
      </div>
      <input
        type="range"
        aria-label={name}
        aria-valuetext={reading}
        min={0}
        max={DIAL_STEPS}
        step={1}
        value={value !== null && range ? dialPosition(value, range) : 0}
        disabled={disabled}
        title={off ?? undefined}
        onPointerDown={() => edit.begin()}
        onPointerUp={() => edit.end()}
        onPointerCancel={() => edit.end()}
        onKeyDown={(e) => {
          if (SLIDER_KEYS.includes(e.key)) {
            // the slider's own keys: held, they are one step, and the editor's key handler has no claim on them
            e.stopPropagation();
            edit.begin();
          }
        }}
        onKeyUp={() => edit.end()}
        onBlur={() => edit.end()}
        onChange={(e) => range && onSet(dialFromPosition(Number(e.target.value), range))}
        className="h-5 w-full accent-[var(--primary)] pointer-coarse:h-11"
      />
      {range && !compact ? (
        <div className="flex justify-between text-[11px] text-muted-foreground" aria-hidden>
          <span>{fmtLen(range.min, units)}</span>
          <span>{fmtLen(range.max, units)}</span>
        </div>
      ) : null}
      {off !== null && !compact ? <p className="text-xs text-muted-foreground">{off}</p> : null}
    </div>
  );
}
