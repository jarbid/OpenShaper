// SPDX-License-Identifier: GPL-3.0-or-later
/** The board cut across, beside the small outline that says where: what is done to one side is done to the other. */
import type { CurvesStore } from '@openshaper/store/curves';
import { memo, useCallback, useMemo, useRef } from 'react';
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
  TALL,
  type CutPart,
} from './section-view';
import { thicknessAt } from './side-view';
import type { CutView } from './use-curves-surface';

const LABELS: Readonly<Record<CutPart, string>> = {
  deck: 'The board cut across, seen from the tail',
  rail: 'The right rail where the board is cut across, seen from the tail',
  bottom:
    'The underside where the board is cut across, seen from the tail, its heights drawn larger',
};
const NO_POINTS: readonly CutPoint[] = [];
/** The small outline is at most this share of the pane's width. */
const PLAN = 0.35;
const NOTHING = (): void => undefined;

/** What the drawing is of, in a line under it. */
function sizeOf(cut: CutView | null, part: CutPart, units: LengthUnit): string {
  if (!cut) return 'Cutting the board…';
  if (cut.line.length === 0) return 'The tail is in several pieces here. Slide the cut a little.';
  const [from, wide, thick] = [
    cut.at * cut.board.length,
    2 * halfWidthAt(cut),
    thicknessAt(cut.board, cut.at),
  ].map((cm) => fmtLen(cm, units));
  const size = `${from} from the tail: ${wide} wide, ${thick} thick`;
  return part === 'bottom' ? `${size}. Heights are drawn ${TALL} times too big.` : size;
}

export const SectionView = memo(function SectionView({
  store,
  units,
  editable,
  part,
  held = true,
  contour,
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
  const draw = useCallback<CurveCanvasProps['draw']>(
    (ctx, vp, width, height) => {
      if (cut)
        drawCut(ctx, { cut, part, points, vp, width, height, chosen, units, editable, ghost });
    },
    [cut, part, points, chosen, units, editable, ghost],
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
            label={LABELS[part]}
            testId="section-view"
            editable={editable}
            bounds={() => cutBounds(cut, part)}
            frame={cutFrame(cut, part)}
            draw={draw}
            pointAt={(...where) => cutPointAt(points, ...where)}
            pointNow={(held) => points.find((p) => samePoint(p, held)) ?? held}
            onAdd={NOTHING}
            onChoose={onChoose}
          />
        )}
        <p
          data-testid="cut-size"
          className="pointer-events-none absolute bottom-2 left-3 text-xs text-muted-foreground"
        >
          {sizeOf(cut, part, units)}
        </p>
      </div>
    </div>
  );
});
