// SPDX-License-Identifier: GPL-3.0-or-later
/** Where the board is cut, in the Fine tune of the two steps that shape a cut, and whether that place has a shape of its own. */
import { placesOf, type CurvesStore } from '@openshaper/store/curves';
import { Button } from '@openshaper/ui';
import { useStore } from 'zustand';
import type { LengthUnit } from '../lengths';
import { Length, useEditGroup } from './panel-parts';
import { holdCut, type CutPart } from './section-view';

export function CutPlace({
  store,
  units,
  part,
  at,
  onCut,
}: {
  store: CurvesStore;
  units: LengthUnit;
  part: CutPart;
  at: number;
  onCut: (at: number) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const edit = useEditGroup(store);
  const { addPlace, removePlace } = store.getState();
  const own = placesOf(board, part).includes(at);
  return (
    <>
      <Length
        name="Cut, from the tail"
        value={at * board.length}
        units={units}
        edit={edit}
        onSet={(x) => onCut(holdCut(board, x / board.length))}
      />
      <Button
        size="sm"
        variant="secondary"
        onClick={() => (own ? removePlace(part, at) : addPlace(part, at))}
      >
        {own ? 'Delete the shape of this place' : 'Give this place its own shape'}
      </Button>
      <p className="text-xs text-muted-foreground">
        {own
          ? 'What you change here fades out by the next dot on the small outline, either way.'
          : 'What you change here changes the board between the two dots beside it on the small outline.'}
      </p>
    </>
  );
}
