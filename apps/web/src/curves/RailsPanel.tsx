// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The panel of the rails: the usual rails and the hard edge under the tail first, and under Fine tune the rail's five
 * numbers where the board is cut.
 */
import {
  edgeOr,
  RAIL_CHOICES,
  RAIL_NUMBERS,
  readRails,
  sectionValue,
  type CurvesStore,
  type RailNumber,
} from '@openshaper/store/curves';
import { Button, Checkbox, cn, Select } from '@openshaper/ui';
import { useState } from 'react';
import { useStore } from 'zustand';
import { FineTune } from '../components/fine-tune';
import { NumField, type EditGroup } from '../components/num-field';
import { PickList } from '../components/pick-list';
import { SpecRow } from '../components/spec-row';
import { fmtLen, fmtVol, NO_VALUE, type LengthUnit } from '../lengths';
import type { BoardPoint } from './board-points';
import { CutPlace } from './CutPlace';
import { READER } from './engine';
import { Length, Named, Share, shareStep, useEditGroup } from './panel-parts';
import { isWidth, RAIL_WORDS } from './rail-curve-view';
import { RAIL_PICTURES } from './section-pictures';
import { apexText } from './section-view';
import type { CurvesView } from './use-curves-surface';

/** "60/40" as the share of the way up that the rail is widest at; "60" alone is the same. */
const APEX = /^\s*(\d+(?:[.,]\d+)?)\s*(?:\/\s*(\d+(?:[.,]\d+)?)\s*)?$/;
export function parseApex(text: string): number | null {
  const m = APEX.exec(text);
  if (!m) return null;
  const [over, under] = [m[1], m[2]].map((t) => Number(t?.replace(',', '.'))) as [number, number];
  const all = m[2] === undefined ? 100 : over + under;
  return all > 0 && over <= all ? (all - over) / all : null;
}

/** Where less than this share of a width fits, the panel says so. */
const FITS = 0.95;
const ROOM_OF = { band: 'rail on the deck', tuck: 'tuck' } as const;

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

/** How hard the edge is, by hand: one undo step from taking hold to letting go. */
function Hardness({
  hard,
  edit,
  onSet,
}: {
  hard: number;
  edit: EditGroup;
  onSet: (hard: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="flex justify-between">
        Hard edge
        <span className="text-muted-foreground tabular-nums">
          {hard === 0 ? 'None' : `${Math.round(100 * hard)}%`}
        </span>
      </span>
      <input
        type="range"
        aria-label="Hard edge"
        aria-valuetext={hard === 0 ? 'None' : `${Math.round(100 * hard)} per cent`}
        min={0}
        max={100}
        step={1}
        value={Math.round(100 * hard)}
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
        onChange={(e) => onSet(Number(e.target.value) / 100)}
        className="h-5 w-full accent-[var(--primary)] pointer-coarse:h-11"
      />
    </label>
  );
}

/** The box of one rail number, as that number is typed. */
function RailValue({
  name,
  label = RAIL_WORDS[name],
  value,
  units,
  edit,
  onSet,
}: {
  name: RailNumber;
  label?: string;
  value: number;
  units: LengthUnit;
  edit: EditGroup;
  onSet: (value: number) => void;
}) {
  if (isWidth(name))
    return <Length name={label} value={value} units={units} edit={edit} onSet={onSet} />;
  if (name !== 'apex') return <Share name={label} value={value} edit={edit} onSet={onSet} />;
  return (
    <Named name={label}>
      <NumField
        label={label}
        shown={apexText(value)}
        parse={parseApex}
        // under the other boxes, which have a unit after them
        className="mr-7"
        edit={edit}
        onCommit={onSet}
        onStep={(dir, big) => onSet(value + shareStep(dir, big))}
      />
    </Named>
  );
}

/** The chosen point of the number that is drawn from tail to nose: its value and place, typed. */
function ChosenPoint({
  store,
  name,
  i,
  units,
  edit,
  onRemove,
}: {
  store: CurvesStore;
  name: RailNumber;
  i: number;
  units: LengthUnit;
  edit: EditGroup;
  onRemove: () => void;
}) {
  const board = useStore(store, (s) => s.board);
  const point = board.rail[name][i];
  if (!point) return null;
  const [at, value] = point;
  const { length } = board;
  const inner = i > 0 && i < board.rail[name].length - 1;
  const { moveRailPoint } = store.getState();
  return (
    <section
      aria-label="Chosen point"
      className="flex flex-col gap-2 rounded-md border border-border p-2"
    >
      <RailValue
        name={name}
        label="Value here"
        value={value}
        units={units}
        edit={edit}
        onSet={(v) => moveRailPoint(name, i, [at, v])}
      />
      {inner ? (
        <Length
          name="From the tail"
          value={at * length}
          units={units}
          edit={edit}
          onSet={(x) => moveRailPoint(name, i, [x / length, value])}
        />
      ) : (
        <SpecRow label="From the tail" value={fmtLen(at * length, units)} />
      )}
      <Button size="sm" variant="secondary" disabled={!inner} onClick={onRemove}>
        Delete this point
      </Button>
    </section>
  );
}

/** The rail copied off one board, to give to another place of it or to another board. */
function CopyRail({ store, units, at }: { store: CurvesStore; units: LengthUnit; at: number }) {
  const copied = useStore(store, (s) => s.copied);
  const [withEdges, setWithEdges] = useState(true);
  const { copyRail, pasteRail, pasteWholeRail } = store.getState();
  return (
    <section aria-label="Copy a rail" className="flex flex-col items-start gap-1.5">
      <Button size="sm" variant="secondary" onClick={() => copyRail(at)}>
        Copy this rail
      </Button>
      {copied && (
        <>
          <p className="text-xs text-muted-foreground" data-testid="rail-copied">
            Rail of {copied.from}, {fmtLen(copied.x, units)} from the tail
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => pasteRail(at)}>
              Paste it here
            </Button>
            <Button size="sm" variant="secondary" onClick={() => pasteWholeRail(withEdges)}>
              Paste the whole rail
            </Button>
          </div>
          <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
            <Checkbox checked={withEdges} onChange={(e) => setWithEdges(e.target.checked)} />
            with its hard edges
          </label>
        </>
      )}
    </section>
  );
}

export function RailsPanel({
  store,
  view,
  chosen,
  units,
  at,
  onCut,
  drawn,
  onDraw,
  onFine,
  onRemove,
}: {
  store: CurvesStore;
  view: CurvesView;
  chosen: BoardPoint | null;
  units: LengthUnit;
  /** Where the board is cut, 0 to 1. */
  at: number;
  onCut: (at: number) => void;
  /** The number that is drawn from tail to nose, or null. */
  drawn: RailNumber | null;
  onDraw: (name: RailNumber | null) => void;
  /** Told whether Fine tune is open: the drawing of a number goes with it. */
  onFine: (open: boolean) => void;
  onRemove: () => void;
}) {
  const board = useStore(store, (s) => s.board);
  const editing = useStore(store, (s) => s.editing);
  const edit = useEditGroup(store);
  const { chooseRails, setSection, setEdgeHard, moveEdge } = store.getState();
  const { length } = board;
  const { id, usual } = readRails(board, READER);
  const { hard, places } = edgeOr(board);
  const [, , fade, end] = places;
  const corner = view.cut?.rail?.angle.bottom ?? null;
  const value = (name: RailNumber): number =>
    sectionValue(board, { part: 'rail', name }, at, READER);
  const set = (name: RailNumber) => (to: number) => setSection({ part: 'rail', name }, at, to);
  const of = chosen?.curve === 'cut' && chosen.of.part === 'rail' ? chosen.of.name : null;
  // near its ends the board is too narrow for all of a rail
  const less = (['band', 'tuck'] as const).filter(
    (name) => view.cut?.rail && view.cut.rail[name] < FITS * value(name),
  );
  return (
    <>
      <PickList
        label="Rails"
        testId="curves-rails"
        choices={RAIL_CHOICES}
        pictures={RAIL_PICTURES}
        columns={2}
        value={id}
        changed={!usual}
        none="Rails of your own."
        onChoose={chooseRails}
      />
      <CopyRail store={store} units={units} at={at} />
      <Hardness hard={hard} edit={edit} onSet={setEdgeHard} />
      {hard > 0 && (
        <>
          <Length
            name="Fully hard to"
            value={fade * length}
            units={units}
            edit={edit}
            onSet={(x) => moveEdge('fade', x)}
          />
          <Length
            name="Gone by"
            value={end * length}
            units={units}
            edit={edit}
            onSet={(x) => moveEdge('end', x)}
          />
          <p className="text-xs text-muted-foreground" data-testid="edge-corner">
            {at >= end
              ? 'From the tail. Slide the cut nearer the tail to see the edge’s corner.'
              : `From the tail. Where the board is cut the edge turns ${corner === null ? NO_VALUE : `${Math.round(corner)}°`}: 0° is smooth, 90° a square corner.`}
          </p>
        </>
      )}
      <div
        className={cn('flex flex-col gap-1 text-sm', editing && 'opacity-50')}
        data-testid="curves-numbers"
      >
        <SpecRow label="Volume" value={view.volume === null ? NO_VALUE : fmtVol(view.volume)} />
      </div>
      <FineTune reveal={of && `rail ${of}`} onOpen={onFine}>
        <div className="flex flex-col gap-2">
          <label className="flex items-center justify-between gap-2 text-sm">
            Tail to nose
            <Select
              value={drawn ?? ''}
              onChange={(e) => onDraw(RAIL_NUMBERS.find((n) => n === e.target.value) ?? null)}
            >
              <option value="">Not drawn</option>
              {RAIL_NUMBERS.map((name) => (
                <option key={name} value={name}>
                  {RAIL_WORDS[name]}
                </option>
              ))}
            </Select>
          </label>
          {drawn &&
            (chosen?.curve === 'railNumber' && chosen.name === drawn ? (
              <ChosenPoint
                store={store}
                name={drawn}
                i={chosen.i}
                units={units}
                edit={edit}
                onRemove={onRemove}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                The drawing beside the rail shows it all along the board. Pull a point, double-click
                the line to add one, or choose one to type its numbers. The rail shown is the one
                there.
              </p>
            ))}
          <CutPlace store={store} units={units} part="rail" at={at} onCut={onCut} />
          {(['apex', 'band', 'hardness', 'tuck', 'tuckShape'] as const).map((name) => (
            <RailValue
              key={name}
              name={name}
              value={value(name)}
              units={units}
              edit={edit}
              onSet={set(name)}
            />
          ))}
          {less.length > 0 && (
            <p className="text-xs text-muted-foreground" data-testid="rail-room">
              The board is narrow here. It has room for{' '}
              {less
                .map((name) => `${fmtLen(view.cut!.rail![name], units)} of the ${ROOM_OF[name]}`)
                .join(' and ')}
              .
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            60/40 has 60% of the rail over its widest point and 40% under it. The rail begins on the
            deck, and the tuck under the board, this far in from the edge.
          </p>
        </div>
      </FineTune>
    </>
  );
}
