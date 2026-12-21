// SPDX-License-Identifier: GPL-3.0-or-later
import { shapingLines, type BezierBoard } from '@openshaper/kernel';
import { Line } from '@react-three/drei';
import { useMemo } from 'react';
import { SHAPING_LINE_COLORS, type ShapingLinesSettings } from './analysis-settings';
import { useBoardOffset } from './use-board-offset';

export { SHAPING_LINE_COLORS };

/**
 * The lines a shaper reads a board by — rail apex, deck edge, tuck and plan insets —
 * for either rail, drawn on (or, in skeleton view, instead of) the hull. They are the
 * kernel's own `shapingLines`, built from the same ring as the mesh, so they lie on it.
 */
export function ShapingLines3D({
  board,
  targetFaceSize,
  settings,
}: {
  board: BezierBoard;
  targetFaceSize: number;
  settings: ShapingLinesSettings;
}) {
  const placed = useBoardOffset(board, targetFaceSize);
  const placedBoard = placed?.board ?? null;
  const insetKey = settings.inset.join(',');
  const lines = useMemo(
    () => (placedBoard ? shapingLines(placedBoard, { insets: settings.inset }) : []),
    // `insetKey` stands in for the array so a new array with the same values is no change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [placedBoard, insetKey],
  );
  if (!placed) return null;
  return (
    <group position={placed.offset}>
      {lines.map((l, i) => {
        const on =
          (l.kind === 'inset' ? settings.inset.length > 0 : settings[l.kind]) &&
          (settings.rails === 'both' || settings.rails === l.side);
        if (!on) return null;
        return (
          <Line
            key={`${l.kind}:${l.side}:${l.inset ?? ''}:${i}`}
            points={l.points.map((p) => [p.x, p.y, p.z] as [number, number, number])}
            color={SHAPING_LINE_COLORS[l.kind]}
            lineWidth={2}
            polygonOffset
            polygonOffsetFactor={-4}
            polygonOffsetUnits={-4}
          />
        );
      })}
    </group>
  );
}
