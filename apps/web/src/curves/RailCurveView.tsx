// SPDX-License-Identifier: GPL-3.0-or-later
/** One of the rail's numbers from tail to nose, through its points, beside the cut that shows the rail there. */
import type { CurvesBoard } from '@openshaper/board2/core';
import type { CurvesStore, RailNumber } from '@openshaper/store/curves';
import { memo, useCallback, useEffect } from 'react';
import { useStore } from 'zustand';
import type { LengthUnit } from '../lengths';
import type { BoardPoint } from './board-points';
import { CurveCanvas, type CurveCanvasProps } from './CurveCanvas';
import { drawRailCurve, railBounds, railLineAt, railPointAt } from './rail-curve-view';
import { halfOf } from './half';
import { holdCut, RAIL_WORDS } from './section-view';

export const RailCurveView = memo(function RailCurveView({
  store,
  name,
  units,
  editable,
  chosen,
  at,
  ghost,
  onChoose,
  onCut,
}: {
  store: CurvesStore;
  name: RailNumber;
  units: LengthUnit;
  editable: boolean;
  chosen: BoardPoint | null;
  /** Where the board is cut, 0 to 1. */
  at: number;
  ghost?: CurvesBoard | undefined;
  onChoose: (point: BoardPoint | null) => void;
  onCut: (at: number) => void;
}) {
  const side = useStore(store, (s) => s.side);
  const held = useCallback((board: CurvesBoard) => halfOf(board, side), [side]);
  const bounds = useCallback((board: CurvesBoard) => railBounds(held(board)), [held]);
  const own = chosen?.curve === 'railNumber' && chosen.name === name ? chosen.i : null;
  // the cut goes where the chosen point is, when it is chosen and when it moves; a hand may slide it away after
  const place = useStore(store, (s) =>
    own === null ? null : (halfOf(s.board, s.side).rail[name][own]?.[0] ?? null),
  );
  useEffect(() => {
    if (place !== null) onCut(holdCut(store.getState().board, place));
  }, [store, chosen, place, onCut]);
  const draw = useCallback<CurveCanvasProps['draw']>(
    (ctx, vp, width, height) =>
      drawRailCurve(ctx, {
        board: held(store.getState().board),
        name,
        vp,
        width,
        height,
        units,
        editable,
        chosen: own,
        at,
        ghost: ghost && held(ghost),
      }),
    [store, held, name, units, editable, own, at, ghost],
  );
  return (
    <CurveCanvas
      store={store}
      label={`${RAIL_WORDS[name]} from tail to nose`}
      testId="rail-curve"
      editable={editable}
      held={held}
      bounds={bounds}
      draw={draw}
      pointAt={(board, vp, where, reach) => {
        const i = railPointAt(board, name, vp, where, reach);
        return i === null ? null : { curve: 'railNumber', name, i };
      }}
      onAdd={(board, vp, where, reach) => {
        const share = railLineAt(board, name, vp, where, reach);
        if (share === null) return;
        store.getState().addRailPoint(name, share);
        const i = held(store.getState().board).rail[name].findIndex((p) => p[0] === share);
        if (i >= 0) onChoose({ curve: 'railNumber', name, i });
      }}
      onChoose={onChoose}
    />
  );
});
