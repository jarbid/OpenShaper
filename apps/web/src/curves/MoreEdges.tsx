// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The hard lines besides the one under the tail, anywhere on the rail: one where the rail meets the deck is a stepped or
 * bevelled deck. Each has a card with how hard it is, where it comes in and goes, and the corner it makes at the cut.
 */
import type { HardEdge } from '@openshaper/board2/core';
import {
  moreEdges,
  roomForEdge,
  roundEnd,
  type CurvesStore,
  type PlaceName,
  type PlacesEnd,
} from '@openshaper/store/curves';
import { Button, Checkbox, cn } from '@openshaper/ui';
import { useStore } from 'zustand';
import type { EditGroup } from '../components/num-field';
import { NO_VALUE, type LengthUnit } from '../lengths';
import { Length, PLACE_WORDS, Slider } from './panel-parts';
import { useHalfOf } from './half';
import type { CutView } from './use-curves-surface';

const SEAMS = [
  ['deck', 'On the deck'],
  ['bottom', 'Under the rail'],
] as const;

const NAMES: Readonly<Record<HardEdge['seam'], string>> = {
  deck: 'Line on the deck',
  bottom: 'Line under the rail',
};

/** What it is called, with a number where there are several of its kind. */
export function lineName(lines: readonly HardEdge[], i: number): string {
  const { seam, side } = lines[i]!;
  const alike = lines.filter((e) => e.seam === seam);
  const number = alike.length > 1 ? ` ${alike.indexOf(lines[i]!) + 1}` : '';
  return `${NAMES[seam]}${number}${side ? `, ${side} side` : ''}`;
}

function LineCard({
  store,
  cut,
  i,
  chosen,
  units,
  edit,
  onChoose,
}: {
  store: CurvesStore;
  cut: CutView | null;
  i: number;
  chosen: boolean;
  units: LengthUnit;
  edit: EditGroup;
  onChoose: (i: number) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const lines = moreEdges(board);
  const line = lines[i]!;
  const name = `${lineName(lines, i)}${line.side ? `, ${line.side} side` : ''}`;
  const { setMoreEdgeHard, moveMoreEdge, removeMoreEdge, roundEnd: round } = store.getState();
  const [start, full, fade, end] = line.places;
  const is: Readonly<Record<PlacesEnd, boolean>> = { tail: full === 0, nose: fade === 1 };
  const places = (Object.keys(PLACE_WORDS) as PlaceName[]).filter(
    (_, k) => !is[k < 2 ? 'tail' : 'nose'],
  );
  const angle = cut && cut.at >= start && cut.at <= end ? cut.rail?.angle[line.seam] : null;
  return (
    <section
      aria-label={name}
      data-testid={`curves-line-${i}`}
      onPointerDown={() => onChoose(i)}
      onFocus={() => onChoose(i)}
      className={cn(
        'flex flex-col gap-2 rounded-md border p-2',
        chosen ? 'border-primary' : 'border-border',
      )}
    >
      <h4 className="text-sm font-medium">{name}</h4>
      <Slider
        name="Hardness"
        value={Math.round(100 * line.hard)}
        max={100}
        step={1}
        said={line.hard === 0 ? 'None' : `${Math.round(100 * line.hard)}%`}
        spoken={line.hard === 0 ? 'None' : `${Math.round(100 * line.hard)} per cent`}
        edit={edit}
        onSet={(percent) => setMoreEdgeHard(i, percent / 100)}
      />
      {places.map((place) => (
        <Length
          key={place}
          name={PLACE_WORDS[place]}
          value={line.places[Object.keys(PLACE_WORDS).indexOf(place)]! * board.length}
          units={units}
          edit={edit}
          onSet={(x) => moveMoreEdge(i, place, x)}
        />
      ))}
      {(line.seam === 'deck' ? (['tail', 'nose'] as const) : (['nose'] as const)).map((which) => (
        <label key={which} className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
          <Checkbox
            checked={is[which]}
            // a neighbouring line is in the way
            disabled={roundEnd(board, i, which, !is[which]) === board}
            onChange={(e) => round(i, which, e.target.checked)}
          />
          Round the {which}
        </label>
      ))}
      <p className="text-xs text-muted-foreground" data-testid="line-corner">
        {angle === null
          ? 'Slide the cut onto the line to see its corner.'
          : `Where the board is cut it turns ${angle === undefined ? NO_VALUE : `${Math.round(angle)}°`}: 0° is smooth.`}
      </p>
      <Button size="sm" variant="secondary" onClick={() => removeMoreEdge(i)}>
        Delete this line
      </Button>
    </section>
  );
}

export function MoreEdges({
  store,
  cut,
  line,
  units,
  edit,
  onLine,
}: {
  store: CurvesStore;
  cut: CutView | null;
  /** The chosen one, by its number among them. */
  line: number;
  units: LengthUnit;
  edit: EditGroup;
  onLine: (i: number) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const lines = moreEdges(board);
  // where there is room is asked of the side in hand
  const half = useHalfOf(store, board);
  const { addEdge } = store.getState();
  return (
    <section aria-label="More hard lines" className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">More hard lines</h3>
      <p className="text-xs text-muted-foreground">
        A hard line where the rail meets the deck is a stepped or bevelled deck: more foam in the
        middle and a thinner rail. How far in it runs is the rail’s width on the deck.
      </p>
      {lines.map((_, i) => (
        <LineCard
          key={i}
          store={store}
          cut={cut}
          i={i}
          chosen={i === line}
          units={units}
          edit={edit}
          onChoose={onLine}
        />
      ))}
      <div role="group" aria-label="Add a hard line" className="flex flex-wrap gap-1">
        {SEAMS.map(([seam, label]) => (
          <Button
            key={seam}
            size="sm"
            variant="outline"
            disabled={!roomForEdge(half, seam)}
            onClick={() => {
              addEdge(seam);
              const was = new Set(lines.map((l) => JSON.stringify(l)));
              const next = moreEdges(store.getState().board);
              onLine(
                Math.max(
                  0,
                  next.findIndex((l) => !was.has(JSON.stringify(l))),
                ),
              );
            }}
          >
            {label}
          </Button>
        ))}
      </div>
    </section>
  );
}
