// SPDX-License-Identifier: GPL-3.0-or-later
/** The outline from above, through its points: what is done to one side is done to the other. */
import type { CurvesBoard } from '@openshaper/board2/core';
import type { OutlineSpot } from '@openshaper/board2/core/outline-reader';
import type { CurvesStore } from '@openshaper/store/curves';
import { memo, useCallback } from 'react';
import type { LengthUnit } from '../lengths';
import type { VolumeLine } from '../workers/nurbs-curves';
import type { BoardPoint } from './board-points';
import type { Underlay } from './paper';
import { CurveCanvas, type CurveCanvasProps } from './CurveCanvas';
import { drawOutlineView, outlineBounds, outlinePointAt, outlineSpotAt } from './outline-view';

export const OutlineView = memo(function OutlineView({
  store,
  units,
  editable,
  chosen,
  comb,
  ghost,
  picture,
  along,
  onChoose,
  onAdd,
}: {
  store: CurvesStore;
  units: LengthUnit;
  editable: boolean;
  chosen: BoardPoint | null;
  comb: boolean;
  ghost?: CurvesBoard | undefined;
  picture?: Underlay | undefined;
  along?: VolumeLine | null | undefined;
  onChoose: (point: BoardPoint | null) => void;
  onAdd: (spot: OutlineSpot) => void;
}) {
  const draw = useCallback<CurveCanvasProps['draw']>(
    (ctx, vp, width, height) =>
      drawOutlineView(ctx, {
        board: store.getState().board,
        vp,
        width,
        height,
        chosen,
        units,
        editable,
        comb,
        ghost,
        picture,
        along,
        stale: store.getState().editing,
      }),
    [store, chosen, units, editable, comb, ghost, picture, along],
  );
  return (
    <CurveCanvas
      store={store}
      label="The board from above: its outline, tail on the left"
      testId="outline-view"
      editable={editable}
      bounds={outlineBounds}
      draw={draw}
      pointAt={outlinePointAt}
      onAdd={(...where) => {
        const spot = outlineSpotAt(...where);
        if (spot) onAdd(spot);
      }}
      onChoose={onChoose}
    />
  );
});
