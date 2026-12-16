// SPDX-License-Identifier: GPL-3.0-or-later
import type { BezierBoard } from '@openshaper/kernel';
import { Html, Line } from '@react-three/drei';
import { useMemo } from 'react';
import { DoubleSide } from 'three';
import { useBoardOffset } from './use-board-offset';
import { activeGuideKey, guideLines, stationExtent } from './guide-lines';

/** Amber centreline, red stations, brand cyan for the station being edited. */
const STRINGER_COLOR = '#F59E0B';
const SECTION_COLOR = '#EF4444';
const ACTIVE_COLOR = '#22D3EE';

/**
 * A depth bias, not a geometric one: the guides sit exactly on the surface, and
 * this pushes them toward the camera in the depth buffer only, so they win the
 * z-fight without being displaced off the hull.
 */
const OFFSET = {
  polygonOffset: true,
  polygonOffsetFactor: -4,
  polygonOffsetUnits: -4,
} as const;

/**
 * Reference lines drawn on the hull: the stringer plane's silhouette, and a ring
 * at every real cross-section with the active one highlighted.
 *
 * `meshToGeometry` centres the board mesh by its bounding box, so — exactly like
 * `Fins3D` — these are built in board coordinates and wrapped in a group carrying
 * the same offset.
 */
export function Guides3D({
  board,
  targetFaceSize,
  showStringer,
  showSections,
  activeSectionX,
  formatLength,
}: {
  board: BezierBoard;
  targetFaceSize: number;
  showStringer: boolean;
  showSections: boolean;
  activeSectionX: number | null;
  /**
   * Formats a length in cm for the station badges, in the editor's display unit. The
   * badges are drawn only when this is given: this package must not pick a unit.
   */
  formatLength?: (cm: number) => string;
}) {
  // Lines come from the board the hull on screen was meshed from, so they move with
  // it rather than ahead of it (and are not re-lofted on every drag move).
  const placed = useBoardOffset(board, targetFaceSize);
  const placedBoard = placed?.board ?? null;

  // The kernel swaps `board` on every edit, so adding or deleting a
  // cross-section invalidates this automatically. The active station only picks
  // which ring is highlighted, so it is not a dependency of the lines themselves.
  const lines = useMemo(
    () => (placedBoard ? guideLines(placedBoard, targetFaceSize, null) : null),
    [placedBoard, targetFaceSize],
  );
  const activeKey = useMemo(
    () => (lines ? activeGuideKey(lines.sections, activeSectionX) : null),
    [lines, activeSectionX],
  );

  const activeSection = useMemo(
    () => (lines && activeKey ? (lines.sections.find((s) => s.key === activeKey) ?? null) : null),
    [lines, activeKey],
  );
  const extent = useMemo(
    () => (activeSection ? stationExtent(activeSection) : null),
    [activeSection],
  );

  if (!placed || !lines || (!showStringer && !showSections)) return null;

  return (
    <group position={placed.offset}>
      {showStringer &&
        lines.stringer?.paths.map((points, i) => (
          <Line key={i} points={points} color={STRINGER_COLOR} lineWidth={2} {...OFFSET} />
        ))}
      {showSections &&
        lines.sections.map((s) => {
          const active = s.key === activeKey;
          return s.paths.map((points, i) => (
            <Line
              key={`${s.key}:${i}`}
              points={points}
              color={active ? ACTIVE_COLOR : SECTION_COLOR}
              lineWidth={active ? 2.5 : 1.5}
              {...OFFSET}
            />
          ));
        })}
      {showSections && activeSection && extent && (
        <>
          {/* A dim ghost of the active ring shows through the hull: where the cut is
              even when the near side of the board hides it. */}
          {activeSection.paths.map((points, i) => (
            <Line
              key={`ghost:${i}`}
              points={points}
              color={ACTIVE_COLOR}
              lineWidth={1.5}
              transparent
              opacity={0.3}
              depthTest={false}
              renderOrder={5}
            />
          ))}
          {/* Frosted cutting plane through the station, a little larger than the ring. */}
          <mesh position={[extent.x, extent.yMid, extent.zMid]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[extent.depth * 1.35, extent.width * 1.2]} />
            <meshBasicMaterial
              color={ACTIVE_COLOR}
              transparent
              opacity={0.08}
              depthWrite={false}
              side={DoubleSide}
            />
          </mesh>
          <Line
            points={planeFrame(extent)}
            color={ACTIVE_COLOR}
            lineWidth={1}
            transparent
            opacity={0.45}
          />
          {formatLength && (
            <>
              <StationBadge
                position={[extent.x, extent.yMid, extent.zMax + extent.depth * 0.25]}
                text={`W ${formatLength(extent.width)}`}
              />
              <StationBadge
                position={[extent.x, extent.yMax + extent.width * 0.2, extent.zMid]}
                text={`T ${formatLength(extent.depth)}`}
              />
            </>
          )}
        </>
      )}
    </group>
  );
}

type Extent = NonNullable<ReturnType<typeof stationExtent>>;

/** The outline of the cutting plane, closed. */
const planeFrame = (e: Extent): [number, number, number][] => {
  const hy = (e.width * 1.2) / 2;
  const hz = (e.depth * 1.35) / 2;
  return [
    [e.x, e.yMid - hy, e.zMid - hz],
    [e.x, e.yMid + hy, e.zMid - hz],
    [e.x, e.yMid + hy, e.zMid + hz],
    [e.x, e.yMid - hy, e.zMid + hz],
    [e.x, e.yMid - hy, e.zMid - hz],
  ];
};

/** A small floating dimension label, styled by the app's `.station-badge` rule. */
function StationBadge({ position, text }: { position: [number, number, number]; text: string }) {
  return (
    <Html position={position} center style={{ pointerEvents: 'none' }}>
      <span
        style={{
          font: '600 11px/1 system-ui, sans-serif',
          color: '#06202a',
          background: 'rgba(34,211,238,0.92)',
          padding: '3px 6px',
          borderRadius: 4,
          whiteSpace: 'nowrap',
        }}
      >
        {text}
      </span>
    </Html>
  );
}
