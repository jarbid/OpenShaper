// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The panel of the side view: the usual rockers of the nose and the tail and the thickness first, and under Fine tune the
 * exact numbers of the ends and of the chosen point, one more point or one less, and the curvature of the curve.
 */
import {
  middleThickness,
  nearestRocker,
  placeForPoint,
  ROCKER_CHOICES,
  rockerRise,
  SAME_HEIGHT,
  usualRocker,
  type BoardEnd,
  type CurvesStore,
} from '@openshaper/store/curves';
import { Button, cn } from '@openshaper/ui';
import { useMemo } from 'react';
import { useStore } from 'zustand';
import { FineTune } from '../components/fine-tune';
import { NumField, type EditGroup } from '../components/num-field';
import { PickList } from '../components/pick-list';
import {
  cmToUnitNumber,
  fineLengthStep,
  fmtLen,
  fmtVol,
  NO_VALUE,
  parseTypedLen,
  unitDecimals,
  unitSuffix,
  type LengthUnit,
} from '../format';
import { PICTURES } from '../preset-pictures';
import { NUDGE } from '../shortcuts';
import { SpecRow } from '../view-toolkit';
import { READER } from './engine';
import { isInner, pointValue, rockerIndex, type SideCurve, type SidePoint } from './side-view';
import type { CurvesView } from './use-curves-surface';

/** One arrow key's step, cm: the display unit's fine step, or `NUDGE.shiftFactor` of them. */
export const nudgeStep = (units: LengthUnit, big: boolean): number =>
  (fineLengthStep(units) * (big ? NUDGE.shiftFactor : 1)) / cmToUnitNumber(1, units);

const THUMBNAILS = { nose: PICTURES.noseRocker, tail: PICTURES.tailRocker } as const;
const TITLES: Readonly<Record<BoardEnd, string>> = { nose: 'Nose rocker', tail: 'Tail rocker' };

function RockerList({ store, end }: { store: CurvesStore; end: BoardEnd }) {
  const board = useStore(store, (s) => s.board);
  const rise = rockerRise(board, end, READER);
  const id = nearestRocker(end, rise, board.length);
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">{TITLES[end]}</h3>
      <PickList
        label={TITLES[end]}
        testId={`curves-${end}-rocker`}
        choices={ROCKER_CHOICES[end]}
        pictures={THUMBNAILS[end]}
        columns={3}
        value={id}
        changed={Math.abs(rise - usualRocker(end, id, board.length)) > SAME_HEIGHT}
        none=""
        onChoose={(to) => store.getState().chooseRocker(end, to)}
      />
    </section>
  );
}

/** A length with its name before it, to type or to step with the arrow keys. */
function Length({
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
        parse={(t) => parseTypedLen(t, units)}
        suffix={unitSuffix(units)}
        edit={edit}
        onCommit={onSet}
        onStep={(dir, big) => onSet(value + dir * nudgeStep(units, big))}
      />
    </div>
  );
}

export function RockerPanel({
  store,
  view,
  chosen,
  comb,
  units,
  onAdd,
  onRemove,
  onComb,
}: {
  store: CurvesStore;
  view: CurvesView;
  chosen: SidePoint | null;
  comb: boolean;
  units: LengthUnit;
  onAdd: (curve: SideCurve, at: number) => void;
  onRemove: () => void;
  onComb: (on: boolean) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const editing = useStore(store, (s) => s.editing);
  const edit = useMemo<EditGroup>(
    () => ({
      begin: () => store.getState().beginEdit(),
      end: () => store.getState().editing && store.getState().endEdit(),
    }),
    [store],
  );
  const { length } = board;
  const { setRocker, setThickness, setPointRise, moveDeck, moveRocker } = store.getState();
  const point = chosen && board[chosen.curve][chosen.i];
  const inner = chosen !== null && isInner(board, chosen);
  return (
    <>
      <RockerList store={store} end="nose" />
      <RockerList store={store} end="tail" />
      <Length
        name="Thickness"
        value={middleThickness(board, READER)}
        units={units}
        edit={edit}
        onSet={setThickness}
      />
      <div className="flex flex-col gap-1 text-sm" data-testid="curves-numbers">
        <SpecRow label="Length" value={fmtLen(length, units)} />
        <SpecRow label="Width" value={view.width === null ? NO_VALUE : fmtLen(view.width, units)} />
        <div className={cn(editing && 'opacity-50')}>
          <SpecRow label="Volume" value={view.volume === null ? NO_VALUE : fmtVol(view.volume)} />
        </div>
      </div>
      <FineTune reveal={chosen && `${chosen.curve} ${chosen.i}`}>
        <div className="flex flex-col gap-2">
          {(['nose', 'tail'] as const).map((end) => (
            <Length
              key={end}
              name={end === 'nose' ? 'Nose height' : 'Tail height'}
              value={rockerRise(board, end, READER)}
              units={units}
              edit={edit}
              onSet={(rise) => setRocker(end, rise)}
            />
          ))}
          {chosen && point ? (
            <section
              aria-label="Chosen point"
              className="flex flex-col gap-2 rounded-md border border-border p-2"
            >
              <Length
                name={chosen.curve === 'rocker' ? 'Rocker here' : 'Thickness here'}
                value={pointValue(board, chosen)}
                units={units}
                edit={edit}
                onSet={(value) => {
                  if (chosen.curve === 'rocker') setPointRise(chosen.i, value);
                  else moveDeck(chosen.i, point[1] + value - pointValue(board, chosen));
                }}
              />
              {chosen.curve === 'rocker' && inner ? (
                <Length
                  name="From the tail"
                  value={point[0] * length}
                  units={units}
                  edit={edit}
                  onSet={(x) => moveRocker(chosen.i, [x / length, point[1]])}
                />
              ) : (
                <SpecRow label="From the tail" value={fmtLen(point[0] * length, units)} />
              )}
              <Button size="sm" variant="secondary" disabled={!inner} onClick={onRemove}>
                Delete this point
              </Button>
            </section>
          ) : (
            <p className="text-xs text-muted-foreground">
              Choose a point on the drawing to type its numbers, move it with the arrow keys or
              delete it.
            </p>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              onAdd(
                chosen?.curve ?? 'rocker',
                placeForPoint(board, chosen && rockerIndex(board, chosen)),
              )
            }
          >
            Add a point
          </Button>
          <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
            <input
              type="checkbox"
              checked={comb}
              onChange={(e) => onComb(e.target.checked)}
              className="accent-[var(--primary)]"
            />
            Show how the curve bends
          </label>
          {comb && (
            <p className="text-xs text-muted-foreground">
              Longer teeth, tighter bend. On a smooth curve their ends make a smooth line; a bump or
              a dip in it is a bump or a flat in the board. Choose a point on the deck to see the
              deck’s.
            </p>
          )}
        </div>
      </FineTune>
    </>
  );
}
