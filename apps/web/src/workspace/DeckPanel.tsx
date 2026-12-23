// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck panel: the board's deck in a shaper's words. It sits above the sidebar's own sections while the Deck step is
 * open.
 *
 * - **Its face**: the usual decks as a pick list (`PresetPicker`), from nose to tail, and the board's thickness
 *   (`BoardDials.tsx`).
 * - **Fine tune**: the chosen station. Its crown is one dial, from 0, a level deck, up: a number in the display unit, a
 *   slider, arrow-key steps, and a handle on the slice. The dial is off for a deck drawn by hand, which a crown would
 *   replace. Under it, how far the crown reaches (every station, or this one), and Edit curve, which shows the deck
 *   curve's own knots and handles in the cross-section editor.
 *
 * Every edit is a store action (`railsStore.choosePreset`, `setDeckShape`), so it is an undo step with a label, and a slider
 * drag or a held key is one step. The panel reads the rails board and the Deck step's choices itself; the shell does not
 * re-render it.
 */
import { bandAt, bandEdge, stationSplines } from '@openshaper/store/rails';
import { Button } from '@openshaper/ui';
import { memo } from 'react';
import { FineTune } from '../components/fine-tune';
import { fmtLen, type LengthUnit } from '../format';
import { railsStore } from '../store';
import {
  setDeckEditCurve,
  setDeckScope,
  setDeckStatus,
  useDeckEditCurve,
  useDeckScope,
  useDeckStatus,
  type DeckScopeChoice,
} from './deck-choice';
import { useDeckStation, type DeckStation } from './deck-data';
import { crownOffReason, crownRange, deckOfCrown, heldNote } from './deck-panel';
import { ThicknessDial } from './BoardDials';
import { LengthDial } from './LengthDial';
import { PresetPicker, usePreset } from './PresetPicker';
import { StepPanel } from './StepPanel';

const SCOPES: readonly { value: DeckScopeChoice; label: string }[] = [
  { value: 'all', label: 'All stations' },
  { value: 'station', label: 'This station' },
];

// --- the scope and Edit curve ----------------------------------------------------------------------

/**
 * The Edit curve button: it shows the deck curve's own knots and handles in the drawing, and shows the
 * one handle, the crown, again when it is pressed again. A Custom curve is always shown with its points, so for
 * one the button is pressed and off.
 */
export function EditCurveButton({
  custom,
  className,
}: {
  /** The deck is Custom: its points are always shown. */
  custom: boolean;
  className?: string;
}) {
  const editCurve = useDeckEditCurve();
  const on = editCurve || custom;
  return (
    <Button
      size="sm"
      variant={on ? 'default' : 'outline'}
      aria-pressed={on}
      disabled={custom}
      title={
        custom
          ? 'A drawn curve is always shown with its points. Choose a deck to replace it.'
          : on
            ? 'Go back to the one handle, the crown'
            : 'Show the deck curve’s knots and handles in the drawing'
      }
      onClick={() => setDeckEditCurve(!editCurve)}
      className={className}
    >
      Edit curve
    </Button>
  );
}

function ScopeControl({ scope }: { scope: DeckScopeChoice }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm font-medium">Apply to</legend>
      <div className="flex overflow-hidden rounded-md border border-input">
        {SCOPES.map((c) => (
          <label key={c.value} className="flex-1">
            <input
              type="radio"
              name="deck-scope"
              value={c.value}
              checked={scope === c.value}
              onChange={() => setDeckScope(c.value)}
              className="peer sr-only"
            />
            <span className="flex h-8 cursor-pointer items-center justify-center border-r border-input px-2 text-xs last:border-r-0 peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-inset hover:bg-accent peer-checked:hover:bg-primary pointer-coarse:h-11">
              {c.label}
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {scope === 'all'
          ? 'The crown set here is this station’s. Every other station falls the same share of its own thickness at the rail, as real decks do.'
          : 'Only the chosen station changes. The stations beside it keep their curves, and the deck blends between them.'}
      </p>
    </fieldset>
  );
}

// --- the panel -------------------------------------------------------------------------------------

/** The chosen station's deck: its crown, how far an edit of it reaches, and the curve itself. */
function StationDeck({ station, units }: { station: DeckStation; units: LengthUnit }) {
  const { doc, index, reading, range } = station;
  const scope = useDeckScope();
  const status = useDeckStatus();
  if (reading === null) {
    return (
      <p className="text-sm text-muted-foreground">
        This station has no width or no thickness, so there is no deck to shape here. Choose another
        station on the strip.
      </p>
    );
  }
  const { w } = stationSplines(doc, 'plus')[index]!;
  const edge = bandEdge(w, bandAt(doc, 'plus', doc.stations[index]!.x));
  const custom = reading.shape === 'custom';

  return (
    <div className="flex flex-col gap-3">
      <LengthDial
        name="Crown"
        testId="crown"
        units={units}
        value={reading.crown}
        range={crownRange(range)}
        off={crownOffReason(reading.shape, range !== null)}
        onSet={(asked) => {
          railsStore
            .getState()
            .setDeckShape(deckOfCrown(asked), { station: index, all: scope === 'all' });
          setDeckStatus(heldNote(asked, range, units) ?? '');
        }}
      />
      <p className="text-xs text-muted-foreground">
        How far the deck falls from the stringer to where the rail starts to roll over it,{' '}
        {fmtLen(edge, units)} out. 0 is level.
        {reading.sidesDiffer ? ' The two sides differ.' : ''}
      </p>
      {status ? (
        <p role="status" className="text-xs text-muted-foreground">
          {status}
        </p>
      ) : null}
      <ScopeControl scope={scope} />
      <div className="flex flex-col gap-1">
        <EditCurveButton custom={custom} className="self-start" />
        <p className="text-xs text-muted-foreground">
          Draw the curve itself: its points and handles. A deck changed this way is your own until
          you choose one above again.
        </p>
      </div>
    </div>
  );
}

export const DeckPanel = memo(function DeckPanel({
  units,
  slice,
  fluid = false,
}: {
  units: LengthUnit;
  /** The classic slice index of the chosen station. */
  slice: number;
  /** Fill the width it is given (the bottom sheet) instead of the sidebar's own 20 rem. */
  fluid?: boolean;
}) {
  const station = useDeckStation(slice);
  const preset = usePreset('deck');
  if (!preset) return null;

  return (
    <StepPanel name="Deck" what={preset.label} fluid={fluid}>
      <PresetPicker feature="deck" columns={3} />
      <ThicknessDial units={units} />
      {station ? (
        <FineTune>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium" data-testid="deck-station">
              Station {station.index + 1} of {station.doc.stations.length}
            </p>
            <StationDeck station={station} units={units} />
          </div>
        </FineTune>
      ) : null}
    </StepPanel>
  );
});
