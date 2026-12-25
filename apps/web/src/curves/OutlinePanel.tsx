// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The panel of the outline: the usual widths of the nose and the tail and the usual tails, the length and the width first, and under Fine tune
 * the widths a foot from each end, the exact numbers of the chosen point, one more point or one less, and the curvature.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import type { OutlineSpot } from '@openshaper/board2/core/outline-reader';
import {
  boardWidth,
  canRemoveOutlinePoint,
  END_WIDTH,
  endWidth,
  nearestWidth,
  placeForOutlinePoint,
  readTail,
  SAME_WIDTH,
  spoiltTails,
  spoiltWidths,
  TAIL_CHOICES,
  WIDTH_CHOICES,
  type BoardEnd,
  type CurvesStore,
} from '@openshaper/store/curves';
import { Button, cn } from '@openshaper/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { FineTune } from '../components/fine-tune';
import { PickList } from '../components/pick-list';
import { SpecRow } from '../components/spec-row';
import { fmtLen, fmtVol, NO_VALUE, type LengthUnit } from '../lengths';
import type { BoardPoint } from './board-points';
import { outlineOf, READER } from './engine';
import { TAIL_PICTURES, WIDTH_PICTURES } from './outline-pictures';
import { CombSwitch, Length, useEditGroup } from './panel-parts';
import type { CurvesView } from './use-curves-surface';
import { WingList, WingNumbers } from './WingsPanel';

const TITLES: Readonly<Record<BoardEnd, string>> = { nose: 'Nose width', tail: 'Tail width' };
const ENDS = ['nose', 'tail'] as const;

/** The board when no hand is on it: trying every choice takes too long for each move of a drag, so what is offered waits. */
function useSettled(store: CurvesStore): CurvesBoard {
  const board = useStore(store, (s) => s.board);
  const editing = useStore(store, (s) => s.editing);
  const [settled, setSettled] = useState(board);
  if (!editing && settled !== board) setSettled(board);
  return settled;
}

function TailList({ store }: { store: CurvesStore }) {
  const board = useSettled(store);
  const { id, usual } = useMemo(() => readTail(board, READER), [board]);
  const spoilt = useMemo(() => spoiltTails(board, READER), [board]);
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">Tail</h3>
      <PickList
        label="Tail"
        testId="curves-tail"
        choices={TAIL_CHOICES}
        pictures={TAIL_PICTURES}
        columns={4}
        value={id}
        changed={!usual}
        none="A tail of your own."
        unfit={spoilt.filter((s) => s !== id)}
        unfitNote="A greyed tail needs a narrower tail width."
        onChoose={(to) => store.getState().chooseTail(to)}
      />
    </section>
  );
}

function WidthList({ store, end }: { store: CurvesStore; end: BoardEnd }) {
  const board = useStore(store, (s) => s.board);
  const settled = useSettled(store);
  const spoilt = useMemo(() => spoiltWidths(settled, end, READER), [settled, end]);
  const share = endWidth(board, end, READER);
  const id = nearestWidth(share);
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">{TITLES[end]}</h3>
      <PickList
        label={TITLES[end]}
        testId={`curves-${end}-width`}
        choices={WIDTH_CHOICES[end]}
        pictures={WIDTH_PICTURES[end]}
        columns={4}
        value={id}
        changed={Math.abs(share - END_WIDTH[id]) > SAME_WIDTH}
        none=""
        unfit={spoilt.filter((s) => s !== id)}
        unfitNote="A greyed width would make this outline uneven."
        onChoose={(to) => store.getState().chooseWidth(end, to)}
      />
    </section>
  );
}

/** Where the widest place is, as shapers say it. */
function widestText(from: number, units: LengthUnit): string {
  // nearer than half a centimetre is the middle to anybody with a tape
  if (Math.abs(from) < 0.5) return 'In the middle';
  return `${fmtLen(Math.abs(from), units)} ${from > 0 ? 'ahead of' : 'behind'} the middle`;
}

export function OutlinePanel({
  store,
  view,
  chosen,
  comb,
  units,
  onAdd,
  onRemove,
  onComb,
  along,
  onAlong,
  picture,
  pictureFine,
}: {
  store: CurvesStore;
  view: CurvesView;
  chosen: BoardPoint | null;
  comb: boolean;
  units: LengthUnit;
  onAdd: (spot: OutlineSpot) => void;
  onRemove: () => void;
  onComb: (on: boolean) => void;
  /** The volume along the board is shown over the outline. */
  along: boolean;
  onAlong: (on: boolean) => void;
  /** The picture to trace over, and its part of Fine tune. */
  picture?: ReactNode;
  pictureFine?: ReactNode;
}) {
  const board = useStore(store, (s) => s.board);
  const settled = useSettled(store);
  const editing = useStore(store, (s) => s.editing);
  const edit = useEditGroup(store);
  const { length, outline } = board;
  const { setLength, setWidth, setEndWidth, moveOutline, setCorner } = store.getState();
  const width = boardWidth(board, READER);
  const i = chosen?.curve === 'outline' ? chosen.i : null;
  const point = i === null ? null : outline.points[i]!;
  return (
    <>
      {ENDS.map((end) => (
        <WidthList key={end} store={store} end={end} />
      ))}
      <TailList store={store} />
      <WingList store={store} board={settled} />
      <Length name="Length" value={length} units={units} edit={edit} onSet={setLength} />
      <Length name="Width" value={width} units={units} edit={edit} onSet={setWidth} />
      <div
        className={cn('flex flex-col gap-1 text-sm', editing && 'opacity-50')}
        data-testid="curves-numbers"
      >
        <SpecRow label="Volume" value={view.volume === null ? NO_VALUE : fmtVol(view.volume)} />
      </div>
      <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
        <input
          type="checkbox"
          checked={along}
          onChange={(e) => onAlong(e.target.checked)}
          className="accent-[var(--primary)]"
        />
        Show where the volume is
      </label>
      {along && (
        <p className="text-xs text-muted-foreground">
          The green line stands as high as the board has foam there. The mark on it is the middle of
          the volume.
        </p>
      )}
      {picture}
      <FineTune reveal={i === null ? null : `outline ${i}`}>
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            A foot from each end, as shapers measure it (the dashed lines):
          </p>
          {ENDS.map((end) => (
            <Length
              key={end}
              name={`Width at the ${end}`}
              value={endWidth(board, end, READER) * width}
              units={units}
              edit={edit}
              onSet={(w) => setEndWidth(end, w / width)}
            />
          ))}
          <WingNumbers store={store} units={units} />
          <SpecRow
            label="Widest"
            value={widestText((outlineOf(board).widest[0] - 0.5) * length, units)}
          />
          {point && i !== null ? (
            <section
              aria-label="Chosen point"
              className="flex flex-col gap-2 rounded-md border border-border p-2"
            >
              {point.out > 0 && (
                <Length
                  name="Width here"
                  value={2 * point.out}
                  units={units}
                  edit={edit}
                  onSet={(w) => moveOutline(i, [point.at, w / 2])}
                />
              )}
              <Length
                name="From the tail"
                value={point.at * length}
                units={units}
                edit={edit}
                onSet={(x) => moveOutline(i, [x / length, point.out])}
              />
              {point.corner !== undefined && (
                <Length
                  name="Corner radius"
                  value={point.corner}
                  units={units}
                  edit={edit}
                  onSet={(r) => setCorner(i, r)}
                />
              )}
              <Button
                size="sm"
                variant="secondary"
                disabled={!canRemoveOutlinePoint(board, i)}
                onClick={onRemove}
              >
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
            onClick={() => onAdd(placeForOutlinePoint(board, i, READER))}
          >
            Add a point
          </Button>
          <CombSwitch on={comb} onChange={onComb} />
          {pictureFine}
        </div>
      </FineTune>
    </>
  );
}
