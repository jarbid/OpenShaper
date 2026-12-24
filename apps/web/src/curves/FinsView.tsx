// SPDX-License-Identifier: GPL-3.0-or-later
/** The tail from above with the fins on it: a fin is picked and dragged along the board and in or out. */
import type { CurvesStore } from '@openshaper/store/curves';
import { memo, useCallback } from 'react';
import type { LengthUnit } from '../lengths';
import type { BoardPoint } from './board-points';
import { CurveCanvas, type CurveCanvasProps } from './CurveCanvas';
import { drawFinsView, finAt, finsBounds } from './fins-view';

export const FinsView = memo(function FinsView({
  store,
  units,
  editable,
  chosen,
  onChoose,
}: {
  store: CurvesStore;
  units: LengthUnit;
  editable: boolean;
  chosen: BoardPoint | null;
  onChoose: (point: BoardPoint | null) => void;
}) {
  const draw = useCallback<CurveCanvasProps['draw']>(
    (ctx, vp, width, height) =>
      drawFinsView(ctx, { board: store.getState().board, vp, width, height, chosen, units }),
    [store, chosen, units],
  );
  return (
    <CurveCanvas
      store={store}
      label="The tail of the board from above: its fins and their boxes, tail on the left"
      testId="fins-view"
      editable={editable}
      bounds={finsBounds}
      draw={draw}
      pointAt={finAt}
      onAdd={() => {}}
      onChoose={onChoose}
    />
  );
});
