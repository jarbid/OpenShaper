// SPDX-License-Identifier: GPL-3.0-or-later
/** The board cut across, beside the small outline that says where: what is done to one side is done to the other. */
import { worldToScreen, type ScreenPoint, type Viewport } from '@openshaper/render2d/viewport';
import type { CurvesBoard } from '@openshaper/board2/core';
import type { CurvesStore } from '@openshaper/store/curves';
import { memo, useCallback, useMemo, useRef } from 'react';
import { useStore } from 'zustand';
import { halfOf } from './half';
import { fmtLen, type LengthUnit } from '../lengths';
import { useElementSize } from '../use-element-size';
import { samePoint, type BoardPoint, type CutPoint } from './board-points';
import { CurveCanvas, type CurveCanvasProps } from './CurveCanvas';
import { CutPlan } from './CutPlan';
import {
  cutBounds,
  cutFrame,
  cutPointAt,
  cutPoints,
  drawCut,
  halfWidthAt,
  type CutPart,
} from './section-view';
import { thicknessAt } from './side-view';
import type { CutView } from './use-curves-surface';

const LABELS: Readonly<Record<CutPart, string>> = {
  deck: 'The board cut across, seen from the tail',
  rail: 'The left rail where the board is cut across, seen from the tail',
  bottom: 'The board cut across, seen from the tail',
};
const NO_POINTS: readonly CutPoint[] = [];
/** The small outline is at most this share of the pane's width. */
const PLAN = 0.35;
const NOTHING = (): void => undefined;

/** A place on the screen mirrored about the stringer: the right rail is pulled where the left one's numbers are. */
const mirroredAt = (vp: Viewport, at: ScreenPoint): ScreenPoint => ({
  x: 2 * worldToScreen(vp, { x: 0, y: 0 }).x - at.x,
  y: at.y,
});

/** What the drawing is of, in a line under it. */
function sizeOf(cut: CutView | null, units: LengthUnit): string {
  if (!cut) return 'Cutting the board…';
  if (cut.line.length === 0 && !cut.across?.line.length)
    return 'The tail is in several pieces here. Slide the cut a little.';
  const [from, wide, thick] = [
    cut.at * cut.board.length,
    halfWidthAt(cut) + halfWidthAt(cut.across ?? cut),
    thicknessAt(cut.board, cut.at),
  ].map((cm) => fmtLen(cm, units));
  return `${from} from the tail: ${wide} wide, ${thick} thick`;
}

export const SectionView = memo(function SectionView({
  store,
  units,
  editable,
  part,
  held = true,
  contour,
  line,
  cut,
  at,
  chosen,
  ghost,
  onCut,
  onChoose,
}: {
  store: CurvesStore;
  units: LengthUnit;
  editable: boolean;
  part: CutPart;
  /** The part's points are there to take hold of. */
  held?: boolean;
  /** The chosen contour of the bottom, by its number in the board's list. */
  contour?: number;
  /** The chosen one of the more hard lines, by its number among them. */
  line?: number;
  /** The last cut the engine made, or null before the first. */
  cut: CutView | null;
  /** Where the board is to be cut, 0 to 1. */
  at: number;
  chosen: BoardPoint | null;
  ghost?: CutView | null | undefined;
  onCut: (at: number) => void;
  onChoose: (point: BoardPoint | null) => void;
}) {
  const points = useMemo(() => (cut && held ? cutPoints(cut, part) : NO_POINTS), [cut, held, part]);
  // its points are those of the side in hand
  const side = useStore(store, (s) => s.side);
  const inHand = useCallback((board: CurvesBoard) => halfOf(board, side), [side]);
  const draw = useCallback<CurveCanvasProps['draw']>(
    (ctx, vp, width, height) => {
      if (cut)
        drawCut(ctx, {
          ...{ cut, part, points, vp, width, height },
          ...{ chosen, units, editable, ghost, contour },
        });
    },
    [cut, part, points, chosen, units, editable, ghost, contour],
  );
  const pane = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(pane, { width: 600, height: 200 });
  return (
    <div ref={pane} className="flex h-full min-h-0">
      <CutPlan
        store={store}
        units={units}
        editable={editable}
        part={part}
        {...(contour !== undefined && { contour })}
        {...(line !== undefined && { line })}
        at={at}
        height={height}
        most={PLAN * width}
        onCut={onCut}
      />
      <div className="relative min-w-0 flex-1">
        {cut && (
          <CurveCanvas
            // each part has a drawing of its own size
            key={part}
            store={store}
            held={inHand}
            label={LABELS[part]}
            testId="section-view"
            editable={editable}
            bounds={() => cutBounds(cut, part)}
            frame={cutFrame(cut, part)}
            draw={draw}
            {...(cut.mirrored && { flip: 'x' as const })}
            pointAt={(board, vp, at, reach) =>
              cutPointAt(points, board, vp, cut.mirrored ? mirroredAt(vp, at) : at, reach)
            }
            pointNow={(held) => points.find((p) => samePoint(p, held)) ?? held}
            onAdd={NOTHING}
            onChoose={onChoose}
          />
        )}
        <p
          data-testid="cut-size"
          className="pointer-events-none absolute bottom-2 left-3 text-xs text-muted-foreground"
        >
          {sizeOf(cut, units)}
        </p>
      </div>
    </div>
  );
});
