// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The panel of the bottom: the usual bottoms first, and for each of its contours how deep it is and whether it runs off the
 * tail. Under Fine tune are the chosen contour's widths and places, one more or one less, the bottom's own shape where the
 * board is cut, and how thin the foam may get.
 */
import type { Contour } from '@openshaper/board2/core';
import {
  BOTTOM_CHOICES,
  contourDepth,
  contourName,
  contoursIn,
  readBottom,
  runsOff,
  sectionValue,
  type ContourKind,
  type ContourPlace,
  type ContourSize,
  type CurvesStore,
} from '@openshaper/store/curves';
import { Button, cn } from '@openshaper/ui';
import { useStore } from 'zustand';
import { FineTune } from '../components/fine-tune';
import type { EditGroup } from '../components/num-field';
import { PickList } from '../components/pick-list';
import { SpecRow } from '../components/spec-row';
import { fmtLen, fmtVol, NO_VALUE, type LengthUnit } from '../lengths';
import type { BoardPoint } from './board-points';
import { BOTTOM_PICTURES } from './bottom-pictures';
import { ChannelList, ChannelNumbers, CHANNELS_IN_LIST, ChannelShape } from './ChannelsPanel';
import { CutPlace } from './CutPlace';
import { READER } from './engine';
import type { FoamLimits } from './foam-limits';
import { Length, Share, useEditGroup } from './panel-parts';
import type { CurvesView } from './use-curves-surface';

/** The widths of each kind, as a shaper reads them off the board. */
const SIZES: Readonly<Record<Contour['kind'], readonly (readonly [ContourSize, string])[]>> = {
  concave: [['out', 'Width']],
  double: [
    ['from', 'Each begins, out'],
    ['to', 'Each ends, out'],
  ],
  vee: [['keel', 'Round in the middle']],
  channels: [],
};
const sizeOf = (c: Contour, size: ContourSize): number =>
  (c as unknown as Readonly<Record<ContourSize, number>>)[size];

/** What its four places are called, tail to nose. */
const PLACES: Readonly<Record<ContourPlace, string>> = {
  start: 'Begins',
  full: 'Full from',
  fade: 'Full to',
  end: 'Gone by',
};
const ADD: Readonly<Record<ContourKind, string>> = {
  concave: 'Concave',
  double: 'Double concave',
  vee: 'Vee',
};
const OUT: Readonly<Record<number, string>> = {
  0.5: 'Half way out',
  0.75: 'Three quarters out',
  0.9: 'Beside the rail',
};

/** One contour: its name, how deep it is, and what it does at the tail. */
function ContourCard({
  store,
  i,
  chosen,
  units,
  edit,
  onChoose,
}: {
  store: CurvesStore;
  i: number;
  chosen: boolean;
  units: LengthUnit;
  edit: EditGroup;
  onChoose: (i: number) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const c = contoursIn(board)[i]!;
  const { setContourDepth, setRunsOff } = store.getState();
  const name = contourName(c);
  const off = runsOff(c);
  return (
    <section
      aria-label={name}
      data-testid={`curves-contour-${i}`}
      onPointerDown={() => onChoose(i)}
      onFocus={() => onChoose(i)}
      className={cn(
        'flex flex-col gap-2 rounded-md border p-2',
        chosen ? 'border-primary' : 'border-border',
      )}
    >
      <h3 className="text-sm font-medium">{name}</h3>
      {c.kind === 'channels' ? (
        <ChannelNumbers store={store} i={i} units={units} edit={edit} />
      ) : (
        <Length
          name="Depth"
          value={contourDepth(c, board.length, READER)}
          units={units}
          edit={edit}
          onSet={(depth) => setContourDepth(i, depth)}
        />
      )}
      {/* one under the nose is nowhere near the tail */}
      {c.places[0] < 0.5 && (
        <div role="group" aria-label={`${name}, at the tail`} className="grid grid-cols-2 gap-1">
          {[true, false].map((to) => (
            <Button
              key={String(to)}
              size="sm"
              variant={off === to ? 'default' : 'outline'}
              aria-pressed={off === to}
              onClick={() => setRunsOff(i, to)}
            >
              {to ? 'Runs off the tail' : 'Fades out'}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}

export function BottomPanel({
  store,
  view,
  contour,
  chosen,
  units,
  at,
  limits,
  onContour,
  onCut,
  onFine,
  onLimits,
}: {
  store: CurvesStore;
  view: CurvesView;
  /** The chosen contour, by its number in the board's list. */
  contour: number;
  chosen: BoardPoint | null;
  units: LengthUnit;
  /** Where the board is cut, 0 to 1. */
  at: number;
  limits: FoamLimits;
  onContour: (i: number) => void;
  onCut: (at: number) => void;
  /** Fine tune is open or shut: the bottom's own shape is taken hold of while it is open. */
  onFine: (open: boolean) => void;
  onLimits: (limits: FoamLimits) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const editing = useStore(store, (s) => s.editing);
  const edit = useEditGroup(store);
  const { chooseBottom, setSection, moveContour, setContourSize, addContour, removeContour } =
    store.getState();
  const { id, usual } = readBottom(board, READER);
  const { length } = board;
  const contours = contoursIn(board);
  const c = contours[contour];
  const of = chosen?.curve === 'cut' && chosen.of.part === 'bottom' ? chosen.of.line : null;
  const places = (Object.keys(PLACES) as ContourPlace[]).filter(
    // of channels, the two places toward the nose are in the card
    (_, k) => c && (k < 2 ? !runsOff(c) : c.kind !== 'channels' && c.places[2] < 1),
  );
  return (
    <>
      <PickList
        label="Bottom"
        testId="curves-bottom"
        choices={BOTTOM_CHOICES}
        pictures={BOTTOM_PICTURES}
        columns={3}
        value={id}
        changed={!usual}
        none="A bottom of your own."
        onChoose={(to) => {
          chooseBottom(to);
          onContour(0);
        }}
      />
      {CHANNELS_IN_LIST && <ChannelList store={store} onContour={onContour} />}
      {contours.map((_, i) => (
        <ContourCard
          key={i}
          store={store}
          i={i}
          chosen={i === contour}
          units={units}
          edit={edit}
          onChoose={onContour}
        />
      ))}
      <div
        className={cn('flex flex-col gap-1 text-sm', editing && 'opacity-50')}
        data-testid="curves-numbers"
      >
        <SpecRow label="Volume" value={view.volume === null ? NO_VALUE : fmtVol(view.volume)} />
        {view.foam?.inside && (
          <SpecRow label="Thinnest foam" value={fmtLen(view.foam.inside.left, units)} />
        )}
      </div>
      <FineTune reveal={of === null ? null : `bottom ${of}`} onOpen={onFine}>
        <div className="flex flex-col gap-3">
          {c && (
            <section aria-label={`${contourName(c)}, its places`} className="flex flex-col gap-2">
              <h4 className="text-sm font-medium">{contourName(c)}</h4>
              {places.map((place) => (
                <Length
                  key={place}
                  name={PLACES[place]}
                  value={c.places[Object.keys(PLACES).indexOf(place)]! * length}
                  units={units}
                  edit={edit}
                  onSet={(x) => moveContour(contour, place, x)}
                />
              ))}
              {SIZES[c.kind].map(([size, name]) => (
                <Share
                  key={size}
                  name={name}
                  value={sizeOf(c, size)}
                  edit={edit}
                  onSet={(share) => setContourSize(contour, size, share)}
                />
              ))}
              {c.kind === 'channels' && (
                <ChannelShape store={store} i={contour} units={units} edit={edit} />
              )}
              {c.kind !== 'channels' && (
                <p className="text-xs text-muted-foreground">
                  Places are from the tail. Widths are shares of the way from the middle of the
                  board to its rails.
                </p>
              )}
              <Button size="sm" variant="secondary" onClick={() => removeContour(contour)}>
                {c.kind === 'channels' ? 'Delete the' : 'Delete this'}{' '}
                {contourName(c).toLowerCase()}
              </Button>
            </section>
          )}
          <section aria-label="Add" className="flex flex-col gap-2">
            <h4 className="text-sm font-medium">Add</h4>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(ADD) as ContourKind[]).map((kind) => (
                <Button
                  key={kind}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    addContour(kind);
                    onContour(contours.length);
                  }}
                >
                  {ADD[kind]}
                </Button>
              ))}
            </div>
          </section>
          <section aria-label="Its own shape" className="flex flex-col gap-2">
            <h4 className="text-sm font-medium">The bottom’s own shape</h4>
            <CutPlace store={store} units={units} part="bottom" at={at} onCut={onCut} />
            <p className="text-xs text-muted-foreground">
              How much higher than the middle it is there. Higher towards the rails is a rolled
              bottom, a belly; lower is a hollow from rail to rail.
            </p>
            {board.bottomLines.map(({ share }, line) => (
              <Length
                key={share}
                name={OUT[share] ?? `${Math.round(100 * share)}% out`}
                value={sectionValue(board, { part: 'bottom', line }, at, READER)}
                units={units}
                edit={edit}
                onSet={(rise) => setSection({ part: 'bottom', line }, at, rise)}
              />
            ))}
          </section>
          <section aria-label="Thin foam" className="flex flex-col gap-2">
            <h4 className="text-sm font-medium">Thin foam</h4>
            <p className="text-xs text-muted-foreground">
              What is left between the deck and a concave or vee. The warning leaves out the rails,
              where every board is thin.
            </p>
            <Length
              name="Warn under"
              value={limits.warn}
              units={units}
              edit={edit}
              onSet={(warn) => onLimits({ ...limits, warn })}
            />
            <Length
              name="Stop at"
              value={limits.stop}
              units={units}
              edit={edit}
              onSet={(stop) => onLimits({ ...limits, stop })}
            />
          </section>
        </div>
      </FineTune>
    </>
  );
}
