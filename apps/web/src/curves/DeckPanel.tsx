// SPDX-License-Identifier: GPL-3.0-or-later
/** The panel of the deck: the usual decks first, and under Fine tune how far it falls on its way out, where the board is cut. */
import { DECK_CHOICES, readDeck, sectionValue, type CurvesStore } from '@openshaper/store/curves';
import { cn } from '@openshaper/ui';
import { useStore } from 'zustand';
import { FineTune } from '../components/fine-tune';
import { PickList } from '../components/pick-list';
import { SpecRow } from '../components/spec-row';
import { fmtLen, fmtVol, NO_VALUE, type LengthUnit } from '../lengths';
import type { BoardPoint } from './board-points';
import { CutPlace } from './CutPlace';
import { READER } from './engine';
import { Length, useEditGroup } from './panel-parts';
import { DECK_PICTURES } from './section-pictures';
import { deckOverRocker, thicknessAt } from './side-view';
import type { CurvesView } from './use-curves-surface';

/** The share of the way out to the rail as it is said. */
const AWAY: Readonly<Record<number, string>> = {
  0.25: 'Near the middle',
  0.5: 'Half way out',
  0.75: 'Three quarters out',
  0.9: 'Beside the rail',
};

export function DeckPanel({
  store,
  view,
  chosen,
  units,
  at,
  onCut,
}: {
  store: CurvesStore;
  view: CurvesView;
  chosen: BoardPoint | null;
  units: LengthUnit;
  /** Where the board is cut, 0 to 1. */
  at: number;
  onCut: (at: number) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const editing = useStore(store, (s) => s.editing);
  const edit = useEditGroup(store);
  const { chooseDeck, setSection } = store.getState();
  const { id, usual } = readDeck(board, READER);
  const thick = deckOverRocker(board, at);
  const of = chosen?.curve === 'cut' && chosen.of.part === 'deck' ? chosen.of.line : null;
  return (
    <>
      <PickList
        label="Deck"
        testId="curves-deck"
        choices={DECK_CHOICES}
        pictures={DECK_PICTURES}
        columns={3}
        value={id}
        changed={!usual}
        none=""
        onChoose={chooseDeck}
      />
      <div
        className={cn('flex flex-col gap-1 text-sm', editing && 'opacity-50')}
        data-testid="curves-numbers"
      >
        <SpecRow label="Volume" value={view.volume === null ? NO_VALUE : fmtVol(view.volume)} />
      </div>
      <FineTune reveal={of === null ? null : `deck ${of}`}>
        <div className="flex flex-col gap-2">
          <CutPlace store={store} units={units} part="deck" at={at} onCut={onCut} />
          <h4 className="text-xs text-muted-foreground">
            How far the deck has fallen there, from {fmtLen(thicknessAt(board, at), units)} thick in
            the middle:
          </h4>
          {board.deckLines.map(({ share }, line) => (
            <Length
              key={share}
              name={AWAY[share] ?? `${Math.round(100 * share)}% out`}
              value={sectionValue(board, { part: 'deck', line }, at, READER) * thick}
              units={units}
              edit={edit}
              onSet={(drop) => setSection({ part: 'deck', line }, at, drop / thick)}
            />
          ))}
        </div>
      </FineTune>
    </>
  );
}
