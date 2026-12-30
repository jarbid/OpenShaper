// SPDX-License-Identifier: GPL-3.0-or-later
/** The outline from above, through its points: what is done to one side is done to the other. */
import type { CurvesBoard, NotchSlope } from '@openshaper/board2/core';
import type { OutlineSpot } from '@openshaper/board2/core/outline-reader';
import { worldToScreen, type ScreenPoint, type Viewport } from '@openshaper/render2d/viewport';
import type { CurvesStore } from '@openshaper/store/curves';
import { memo, useCallback } from 'react';
import { useStore } from 'zustand';
import type { LengthUnit } from '../lengths';
import type { VolumeLine } from '../workers/nurbs-curves';
import type { BoardPoint } from './board-points';
import type { Underlay } from './paper';
import { halfOf } from './half';
import { CurveCanvas, type CurveCanvasProps } from './CurveCanvas';
import {
  drawOutlineView,
  notchPoints,
  outlineBounds,
  outlinePointAt,
  outlineSpotAt,
} from './outline-view';

export const OutlineView = memo(function OutlineView({
  store,
  units,
  editable,
  chosen,
  comb,
  ghost,
  picture,
  along,
  slope,
  slopeAcross,
  sloped,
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
  /** The slope into the notch of the board that was drawn last, and whether it is taken hold of here. */
  slope: NotchSlope | null;
  /** The other side's, where the two are shaped by themselves. */
  slopeAcross?: NotchSlope | null | undefined;
  sloped: boolean;
  onChoose: (point: BoardPoint | null) => void;
  onAdd: (spot: OutlineSpot) => void;
}) {
  const side = useStore(store, (s) => s.side);
  const flip = side === 'right';
  const held = useCallback((board: CurvesBoard) => halfOf(board, side), [side]);
  /** A place on the screen as the side in hand has it: the right one is drawn under the stringer. */
  const onSide = (vp: Viewport, at: ScreenPoint): ScreenPoint =>
    flip ? { x: at.x, y: 2 * worldToScreen(vp, { x: 0, y: 0 }).y - at.y } : at;
  const draw = useCallback<CurveCanvasProps['draw']>(
    (ctx, vp, width, height) =>
      drawOutlineView(ctx, {
        board: held(store.getState().board),
        side,
        other: halfOf(store.getState().board, flip ? 'left' : 'right'),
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
        slope,
        slopeAcross,
        sloped,
        stale: store.getState().editing,
      }),
    [
      store,
      held,
      side,
      flip,
      chosen,
      units,
      editable,
      comb,
      ghost,
      picture,
      along,
      slope,
      slopeAcross,
      sloped,
    ],
  );
  return (
    <CurveCanvas
      store={store}
      label="The board from above: its outline, tail on the left"
      testId="outline-view"
      editable={editable}
      bounds={outlineBounds}
      draw={draw}
      held={held}
      {...(flip && { flip: 'y' as const })}
      pointAt={(board, vp, at, reach) =>
        outlinePointAt(
          board,
          vp,
          onSide(vp, at),
          reach,
          slope && sloped && board.notch ? notchPoints(slope) : [],
        )
      }
      onAdd={(board, vp, at, reach) => {
        const spot = outlineSpotAt(board, vp, onSide(vp, at), reach);
        if (spot) onAdd(spot);
      }}
      // the other half, touched, is the one in hand
      onEmptyTap={({ y }) => {
        if (side !== 'both' && y > 0 === flip) store.getState().setSide(flip ? 'left' : 'right');
      }}
      onChoose={onChoose}
    />
  );
});
