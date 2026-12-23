// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The dials for the board's own numbers, and the panels of the two steps that are about them. Each number is one dial
 * wherever it is met: the thickness on the Deck step and with the foil, the nose's radius on the Outline step, which is
 * where a tap on the nose leads. The rocker opens on two pick lists, low, medium or high at the nose and at the tail; its two
 * exact heights are under Fine tune. Every edit is a store action (`setBoardThickness`, `setBoardRocker`, `setNoseRadius`,
 * `choosePreset`), so a slider drag or a held key is one undo step. The dials read the rails board themselves.
 */
import {
  boardRocker,
  boardThickness,
  noseRadius,
  type BoardDial,
  type BoardEnd,
} from '@openshaper/store/rails';
import type { RailsBoard } from '@openshaper/board2';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { FineTune } from '../components/fine-tune';
import { fmtLen, type LengthUnit } from '../format';
import { railsStore } from '../store';
import { useRailsDoc } from './deck-data';
import { LengthDial } from './LengthDial';
import { PresetPicker } from './PresetPicker';
import { StepPanel } from './StepPanel';
import { heldNote } from './tail-panel';

/** One of the board's numbers as a dial: `read` gives it (null for none, which is off for the reason `off`). */
function BoardNumber({
  name,
  testId,
  units,
  read,
  set,
  off = '',
}: {
  name: string;
  testId: string;
  units: LengthUnit;
  read: (doc: RailsBoard) => BoardDial | null;
  set: (asked: number) => void;
  off?: string;
}) {
  const doc = useRailsDoc();
  const dial = useMemo(() => (doc ? read(doc) : null), [doc, read]);
  // what was held, and the board it was said of: the next edit, from anywhere, takes it away
  const [held, setHeld] = useState<{ note: string; doc: RailsBoard | null } | null>(null);
  if (!doc) return null;
  return (
    <div className="flex flex-col gap-1">
      <LengthDial
        name={name}
        testId={testId}
        units={units}
        value={dial?.value ?? null}
        range={dial}
        off={dial ? null : off}
        onSet={(asked) => {
          set(asked);
          const note = heldNote(name, asked, dial, units, 'board');
          setHeld(note === null ? null : { note, doc: railsStore.getState().doc });
        }}
      />
      {held !== null && held.doc === doc ? (
        <p role="status" className="text-xs text-muted-foreground">
          {held.note}
        </p>
      ) : null}
    </div>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-xs text-muted-foreground">{children}</p>
);

const setThickness = (cm: number) => railsStore.getState().setBoardThickness(cm);
const setNose = (cm: number) => railsStore.getState().setNoseRadius(cm);

export function ThicknessDial({ units }: { units: LengthUnit }) {
  return (
    <div className="flex flex-col gap-1">
      <BoardNumber
        name="Thickness"
        testId="thickness"
        units={units}
        read={boardThickness}
        set={setThickness}
      />
      <Note>At the middle of the board. The rest goes thicker or thinner by the same share.</Note>
    </div>
  );
}

const ROCKERS: Readonly<
  Record<BoardEnd, { read: (doc: RailsBoard) => BoardDial | null; set: (cm: number) => void }>
> = {
  nose: {
    read: (doc) => boardRocker(doc, 'nose'),
    set: (cm) => railsStore.getState().setBoardRocker('nose', cm),
  },
  tail: {
    read: (doc) => boardRocker(doc, 'tail'),
    set: (cm) => railsStore.getState().setBoardRocker('tail', cm),
  },
};

const FLAT_END = 'This end is flat, so there is no curve to lift. Raise it in the drawing first.';

/** The rocker at one end as a pick list, with the height it is now beside its name. */
function RockerPick({ end, units }: { end: BoardEnd; units: LengthUnit }) {
  const doc = useRailsDoc();
  const height = doc ? boardRocker(doc, end)?.value : undefined;
  return (
    <section
      aria-label={`${end === 'nose' ? 'Nose' : 'Tail'} rocker`}
      className="flex flex-col gap-1.5"
    >
      <h3 className="flex items-center justify-between text-sm font-medium">
        {end === 'nose' ? 'Nose rocker' : 'Tail rocker'}
        {height === undefined ? null : (
          <span className="text-xs font-normal text-muted-foreground">{fmtLen(height, units)}</span>
        )}
      </h3>
      <PresetPicker feature={end === 'nose' ? 'noseRocker' : 'tailRocker'} columns={3} />
    </section>
  );
}

function RockerDials({ units }: { units: LengthUnit }) {
  return (
    <div className="flex flex-col gap-3">
      <BoardNumber
        name="Nose rocker"
        testId="nose-rocker"
        units={units}
        {...ROCKERS.nose}
        off={FLAT_END}
      />
      <BoardNumber
        name="Tail rocker"
        testId="tail-rocker"
        units={units}
        {...ROCKERS.tail}
        off={FLAT_END}
      />
      <Note>
        How high each end is lifted. The curve keeps its character and the deck goes with it. To
        draw the curve itself, drag its points on the drawing.
      </Note>
    </div>
  );
}

interface PanelProps {
  units: LengthUnit;
  /** Fill the width it is given (the bottom sheet) instead of the sidebar's own 20 rem. */
  fluid?: boolean;
}

export const OutlinePanel = memo(function OutlinePanel({ units, fluid = false }: PanelProps) {
  if (!useRailsDoc()) return null;
  return (
    <StepPanel name="Outline" title="Nose" fluid={fluid}>
      <BoardNumber
        name="Nose radius"
        testId="nose-radius"
        units={units}
        read={noseRadius}
        set={setNose}
        off="This nose is flat across the stringer, so it has no radius. Draw it in the outline."
      />
      <Note>
        How round the tip of the nose is, seen from above. The rest of the outline is drawn: drag
        its points and handles.
      </Note>
    </StepPanel>
  );
});

export const RockerPanel = memo(function RockerPanel({ units, fluid = false }: PanelProps) {
  if (!useRailsDoc()) return null;
  return (
    <StepPanel name="Rocker and foil" title="Rocker and thickness" fluid={fluid}>
      <RockerPick end="nose" units={units} />
      <RockerPick end="tail" units={units} />
      <ThicknessDial units={units} />
      <FineTune>
        <RockerDials units={units} />
      </FineTune>
    </StepPanel>
  );
});
