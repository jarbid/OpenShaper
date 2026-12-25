// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The share video's board for a surface that comes with its own mesh, on the turntable of `reel-stage.tsx`: the hull in
 * the gloss finish of the live view, its stringer pattern with it, and its fins.
 */
import { useEffect, useMemo } from 'react';
import { Box3, BufferAttribute, Vector3 } from 'three';
import { FinBodies, type FinShape } from './FinBodies';
import { createReelStage, type ReelFrame, type ReelRenderer } from './reel-stage';
import type { BoardSurface } from './surface';
import { surfaceGeometry } from './surface-geometry';
import { SurfaceMaterial } from './SurfaceMaterial';

export type { FinShape, ReelRenderer };

/** The colour the fins have unless another is chosen: that of the live view. */
export const REEL_FIN_COLOR = '#94a3b8';

function SurfaceBoard({
  mesh,
  centre,
  fins,
  color,
  finColor,
  onReady,
}: {
  mesh: BoardSurface['mesh'];
  centre: Vector3;
  fins: readonly FinShape[];
  color: string;
  finColor: string | undefined;
  onReady: () => void;
}) {
  const geometry = useMemo(() => surfaceGeometry(mesh), [mesh]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(onReady, [onReady]);
  return (
    <group position={[-centre.x, -centre.y, -centre.z]}>
      <mesh geometry={geometry}>
        <SurfaceMaterial preset="gloss" color={color} wireframe={false} />
      </mesh>
      <FinBodies fins={fins} ignoreCorner={0} color={finColor} />
    </group>
  );
}

export function createSurfaceReel({
  surface,
  fins,
  color = '#F4F7FA',
  finColor,
  ...stage
}: ReelFrame & {
  surface: BoardSurface;
  fins: readonly FinShape[];
  color?: string;
  finColor?: string;
}): Promise<ReelRenderer> {
  // the roll is about the middle of the hull's box, as for the kernel's board
  const box = new Box3().setFromBufferAttribute(new BufferAttribute(surface.mesh.positions, 3));
  const centre = box.getCenter(new Vector3());
  return createReelStage({
    ...stage,
    length: box.max.x - box.min.x,
    board: (onReady) => (
      <SurfaceBoard
        mesh={surface.mesh}
        centre={centre}
        fins={fins}
        color={color}
        finColor={finColor}
        onReady={onReady}
      />
    ),
  });
}
