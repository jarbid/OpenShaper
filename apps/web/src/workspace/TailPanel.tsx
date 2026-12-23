// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The tail panel: the board's tail in a shaper's words, in the editor panel while the Tail step is open.
 *
 * - **Its face**: the usual tails as a pick list (`PresetPicker`), and what the chosen one is. A corner chosen by a tap on
 *   the board, or on the drawing, brings its radius here as a dial while Fine tune is shut; open, its row is scrolled to.
 * - **Fine tune**: the tail's width and, for a swallow or a fish, the notch's depth, then every corner's radius, from the
 *   tail, named by where it is ("tail corner, left", "notch crotch"), the chosen one marked. A dial is a number in the
 *   display unit, a slider, arrow-key steps and a handle on the drawing; one that does not apply is off, with the reason
 *   written under it. Where the two sides' tails differ, a choice of Both, Left or Right says which an edit reaches.
 *
 * Every edit is a store action (`railsStore.choosePreset`, `setTailShape`, `setCornerRadius`), so it is an undo step with a
 * label, and a slider drag or a held key is one step. The panel reads the rails board itself; the shell does not re-render
 * it.
 */
import { isNotchedShape, type TailCorner, type TailSide } from '@openshaper/store/rails';
import { memo, useEffect, useRef } from 'react';
import { FineTune } from '../components/fine-tune';
import type { LengthUnit } from '../format';
import { railsStore } from '../store';
import { LengthDial } from './LengthDial';
import { PresetPicker, usePreset } from './PresetPicker';
import { StepPanel } from './StepPanel';
import { heldNote, notchOffReason, sentence, widthOffReason } from './tail-panel';
import {
  sameCorner,
  setChosenCorner,
  setTailSide,
  setTailStatus,
  useChosenCorner,
  useTailSide,
  useTailStatus,
  type TailSideChoice,
} from './tail-choice';
import { useTail } from './tail-data';

// --- the side ----------------------------------------------------------------------------------------

const SIDES: readonly { value: TailSideChoice; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'plus', label: 'Left' },
  { value: 'minus', label: 'Right' },
];

function SideControl({ side }: { side: TailSideChoice }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm font-medium">Edit</legend>
      <div className="flex overflow-hidden rounded-md border border-input">
        {SIDES.map((c) => (
          <label key={c.value} className="flex-1">
            <input
              type="radio"
              name="tail-side"
              value={c.value}
              checked={side === c.value}
              onChange={() => setTailSide(c.value)}
              className="peer sr-only"
            />
            <span className="flex h-8 cursor-pointer items-center justify-center border-r border-input px-2 text-xs last:border-r-0 peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-inset hover:bg-accent peer-checked:hover:bg-primary pointer-coarse:h-11">
              {c.label}
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        The two sides of this board’s tail differ. Both gives each side the same tail; Left or Right
        changes that side alone.
      </p>
    </fieldset>
  );
}

// --- the corners ------------------------------------------------------------------------------------

/** Set a corner's radius, saying so when the number asked for was held. */
function setRadius(corner: TailCorner, asked: number, units: LengthUnit): void {
  const tail = corner.side === 'tail';
  railsStore
    .getState()
    .setCornerRadius(
      tail ? 'tail' : corner.index,
      asked,
      tail ? undefined : (corner.side as TailSide),
    );
  setTailStatus(heldNote('Radius', asked, corner.range, units) ?? '');
}

function CornerRow({
  corner,
  chosen,
  units,
}: {
  corner: TailCorner;
  chosen: boolean;
  units: LengthUnit;
}) {
  const row = useRef<HTMLLIElement>(null);
  // chosen on the board or the drawing, it is what is wanted now: it is brought into sight in a panel that scrolls
  useEffect(() => {
    if (chosen) row.current?.scrollIntoView?.({ block: 'nearest' });
  }, [chosen]);
  return (
    <li
      ref={row}
      aria-current={chosen ? 'true' : undefined}
      data-testid={`tail-corner-${corner.side}-${corner.index}`}
      className={`rounded-md border px-2 py-1.5 ${
        chosen ? 'border-primary bg-primary/10' : 'border-transparent'
      }`}
    >
      <LengthDial
        name={`Radius of the ${corner.label}`}
        testId={`radius-${corner.side}-${corner.index}`}
        units={units}
        value={corner.radius}
        range={corner.range}
        off={null}
        onSet={(asked) => setRadius(corner, asked, units)}
        heading={
          <button
            type="button"
            onClick={() => setChosenCorner({ side: corner.side, index: corner.index })}
            className="flex-1 rounded-sm text-left text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:min-h-11"
          >
            {sentence(corner.label)}
          </button>
        }
      />
    </li>
  );
}

// --- the panel --------------------------------------------------------------------------------------

export const TailPanel = memo(function TailPanel({
  units,
  fluid = false,
}: {
  units: LengthUnit;
  /** Fill the width it is given (the bottom sheet). */
  fluid?: boolean;
}) {
  const tail = useTail();
  const chosen = useChosenCorner();
  const sideChoice = useTailSide();
  const status = useTailStatus();
  const preset = usePreset('tail');
  if (!tail || !preset) return null;
  const { reading, width, notch, corners } = tail;

  const corner = corners.find((c) => sameCorner(chosen, { side: c.side, index: c.index }));

  const shape = reading.shape;
  // a side is named only where the two differ: on any other board an edit reaches both
  const side = reading.sidesDiffer && sideChoice !== 'both' ? sideChoice : undefined;

  const setWidth = (asked: number) => {
    if (shape === 'custom') return;
    railsStore.getState().setTailShape({ shape, width: asked }, side);
    setTailStatus(heldNote('Width', asked, width, units) ?? '');
  };
  const setNotch = (asked: number) => {
    if (!isNotchedShape(shape)) return;
    railsStore.getState().setTailShape({ shape, notch: asked }, side);
    setTailStatus(heldNote('Notch depth', asked, notch, units) ?? '');
  };

  return (
    <StepPanel name="Tail" what={preset.label} fluid={fluid}>
      <PresetPicker feature="tail" columns={4} />
      {status ? (
        <p role="status" className="text-xs text-muted-foreground">
          {status}
        </p>
      ) : null}
      <FineTune
        whileShut={
          corner ? (
            <LengthDial
              name={`${sentence(corner.label)} radius`}
              testId="chosen-corner"
              units={units}
              value={corner.radius}
              range={corner.range}
              onSet={(asked) => setRadius(corner, asked, units)}
            />
          ) : null
        }
      >
        <div className="flex flex-col gap-3">
          {reading.sidesDiffer ? <SideControl side={sideChoice} /> : null}
          <LengthDial
            name="Tail width"
            testId="tail-width"
            units={units}
            value={reading.width}
            range={width}
            off={widthOffReason(shape)}
            onSet={setWidth}
          />
          <LengthDial
            name="Notch depth"
            testId="tail-notch"
            units={units}
            value={reading.notch}
            range={notch}
            off={notchOffReason(shape)}
            onSet={setNotch}
          />
          <p className="text-sm font-medium">Each corner’s radius</p>
          {corners.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              This tail has no corner to round: its outline is smooth where it ends.
            </p>
          ) : (
            <ul className="flex flex-col gap-1" aria-label="Corners of the tail">
              {corners.map((c) => (
                <CornerRow
                  key={`${c.side}:${c.index}`}
                  corner={c}
                  chosen={sameCorner(chosen, { side: c.side, index: c.index })}
                  units={units}
                />
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            A board never ends in a point: the least radius of a tip is 5 mm. Drag a corner’s round
            handle on the drawing, or use its arrow keys, to change its radius.
          </p>
        </div>
      </FineTune>
    </StepPanel>
  );
});
