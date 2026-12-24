// SPDX-License-Identifier: GPL-3.0-or-later
/** The side view: the rocker and the deck along the stringer, each through its points. */
import type { CurvesBoard } from '@openshaper/board2/core';
import type { CurvesStore } from '@openshaper/store/curves';
import { memo, useCallback } from 'react';
import type { LengthUnit } from '../lengths';
import type { BoardPoint } from './board-points';
import type { Underlay } from './paper';
import { CurveCanvas, type CurveCanvasProps } from './CurveCanvas';
import {
  drawSideView,
  lineAt,
  pointAt,
  sideBounds,
  type SideCurve,
  type SidePoint,
} from './side-view';

export const SideView = memo(function SideView({
  store,
  units,
  editable,
  chosen,
  comb,
  ghost,
  picture,
  onChoose,
  onAdd,
}: {
  store: CurvesStore;
  units: LengthUnit;
  editable: boolean;
  chosen: SidePoint | null;
  /** The curve whose curvature is shown, or null. */
  comb: SideCurve | null;
  ghost?: CurvesBoard | undefined;
  picture?: Underlay | undefined;
  onChoose: (point: BoardPoint | null) => void;
  /** One more point on `curve`, at a place along the board, 0 to 1. */
  onAdd: (curve: SideCurve, at: number) => void;
}) {
  const draw = useCallback<CurveCanvasProps['draw']>(
    (ctx, vp, width, height) =>
      drawSideView(ctx, {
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
      }),
    [store, chosen, units, editable, comb, ghost, picture],
  );
  return (
    <CurveCanvas
      store={store}
      label="Side view of the board: its rocker and its deck along the stringer"
      testId="side-view"
      editable={editable}
      bounds={sideBounds}
      draw={draw}
      pointAt={pointAt}
      onAdd={(...where) => {
        const on = lineAt(...where);
        if (on) onAdd(on.curve, on.at);
      }}
      onChoose={onChoose}
    />
  );
});
