// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The dials for the board's own numbers, and the panels of the two steps that are about them. Each number is one dial
 * wherever it is met: the thickness on the Deck step and with the foil; the length, the width and the nose's radius on the
 * Outline step, which is where a tap on the nose leads. The rocker opens on two pick lists, low, medium or high at the nose
 * and at the tail; its two exact heights are under Fine tune. Every edit is a store action (`setBoardLength`,
 * `setBoardThickness`, `setBoardRocker`, `setNoseRadius`, `choosePreset`), so a slider drag or a held key is one undo step.
 * The dials read the rails board themselves.
 *
 * Both steps draw a view that can hold an image to trace, so each has that view's (`StepTrace`), shut until it is wanted.
 */
import {
  boardLength,
  boardRocker,
  boardThickness,
  boardWidth,
  noseRadius,
  type BoardDial,
  type BoardEnd,
} from '@openshaper/store/rails';
import type { RailsBoard } from '@openshaper/board2';
import { Unit } from '@openshaper/units';
import { memo, useMemo, useState, type ReactNode, type Ref } from 'react';
import { SymmetryChoice } from '../BoardShapeSection';
import { FineTune } from '../components/fine-tune';
import type { LengthUnit } from '../format';
import { railsStore } from '../store';
import { useRailsDoc } from './deck-data';
import { LengthDial } from './LengthDial';
import { PanelGroup } from './PanelSection';
import { PresetPicker } from './PresetPicker';
import { StepPanel } from './StepPanel';
import { StepTrace, type StepTraceProps } from './StepTrace';
import { heldNote } from './tail-panel';

/** One of the board's numbers as a dial: `read` gives it (null for none, which is off for the reason `off`). */
function BoardNumber({
  name,
  testId,
  units,
  read,
  set,
  off = '',
  stop,
}: {
  name: string;
  testId: string;
  units: LengthUnit;
  read: (doc: RailsBoard) => BoardDial | null;
  set: (asked: number) => void;
  off?: string;
  /** For a length of the whole board: the stops its slider and arrow keys go by (`LengthDial`). */
  stop?: number;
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
        stop={stop}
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

const setLength = (cm: number) => railsStore.getState().setBoardLength(cm);
const setWidth = (cm: number) => railsStore.getState().setBoardWidth(cm);
const setThickness = (cm: number) => railsStore.getState().setBoardThickness(cm);
const setNose = (cm: number) => railsStore.getState().setNoseRadius(cm);

const INCH = 2.54;

/**
 * The stops (cm) of the dials of the board's three dimensions: the numbers boards are ordered in. Half an inch, an eighth
 * and a sixteenth, or a centimetre, half of one and a millimetre. Anything between is typed.
 */
const boardStops = (units: LengthUnit) =>
  units.unit === Unit.INCHES
    ? { length: INCH / 2, width: INCH / 8, thickness: INCH / 16 }
    : { length: 1, width: 0.5, thickness: 0.1 };

export function ThicknessDial({ units }: { units: LengthUnit }) {
  return (
    <div className="flex flex-col gap-1">
      <BoardNumber
        name="Thickness"
        testId="thickness"
        units={units}
        read={boardThickness}
        set={setThickness}
        stop={boardStops(units).thickness}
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

/** The rocker at one end as a pick list. How high it is now is in the specs. */
function RockerPick({ end }: { end: BoardEnd }) {
  const name = end === 'nose' ? 'Nose rocker' : 'Tail rocker';
  return (
    <section aria-label={name} className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">{name}</h3>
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

interface PanelProps extends Omit<StepTraceProps, 'view'> {
  /** Fill the width it is given (the bottom sheet). */
  fluid?: boolean;
}

export const OutlinePanel = memo(function OutlinePanel({
  units,
  trace,
  onLoadTrace,
  sizeRef,
  fluid = false,
}: PanelProps & {
  /** Attached to the size, so Board ▸ Resize… can scroll it in and put the cursor in the length. */
  sizeRef?: Ref<HTMLElement>;
}) {
  if (!useRailsDoc()) return null;
  const stops = boardStops(units);
  return (
    <StepPanel name="Outline" fluid={fluid}>
      <PanelGroup title="Size" section="resize" groupRef={sizeRef}>
        <BoardNumber
          name="Length"
          testId="board-length"
          units={units}
          read={boardLength}
          set={setLength}
          stop={stops.length}
        />
        <BoardNumber
          name="Width"
          testId="board-width"
          units={units}
          read={boardWidth}
          set={setWidth}
          stop={stops.width}
        />
        <Note>
          Usual choices follow the new size, the rocker and the fins with them. What you shaped by
          hand keeps its proportions.
        </Note>
      </PanelGroup>
      <SymmetryChoice
        titleClass="font-medium"
        segmentClass="min-h-8 flex-1 px-2 text-xs pointer-coarse:min-h-11"
      />
      <div className="flex flex-col gap-1">
        <BoardNumber
          name="Nose radius"
          testId="nose-radius"
          units={units}
          read={noseRadius}
          set={setNose}
          off="This nose is flat across the stringer, so it has no radius. Draw it in the outline."
        />
        <Note>How round the tip is, seen from above. Drag the drawing’s points for the rest.</Note>
      </div>
      <StepTrace view="outline" trace={trace} onLoadTrace={onLoadTrace} units={units} />
    </StepPanel>
  );
});

export const RockerPanel = memo(function RockerPanel({
  units,
  trace,
  onLoadTrace,
  fluid = false,
}: PanelProps) {
  if (!useRailsDoc()) return null;
  return (
    <StepPanel name="Rocker and foil" fluid={fluid}>
      <RockerPick end="nose" />
      <RockerPick end="tail" />
      <ThicknessDial units={units} />
      <FineTune>
        <RockerDials units={units} />
      </FineTune>
      <StepTrace view="rocker" trace={trace} onLoadTrace={onLoadTrace} units={units} />
    </StepPanel>
  );
});
