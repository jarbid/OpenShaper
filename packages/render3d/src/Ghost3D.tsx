// SPDX-License-Identifier: GPL-3.0-or-later
import type { BezierBoard } from '@openshaper/kernel';
import { useEffect, useState } from 'react';
import { BufferAttribute, BufferGeometry } from 'three';
import { tessellateAsync } from './geometry';
import { useBoardOffset } from './use-board-offset';

/** Comparison tint: cool, so it reads as "the other board" against the warm hull. */
export const GHOST_COLOR = '#38bdf8';

/**
 * A second board drawn translucent in the same board coordinates as the live one
 * (tail at x=0), so the two overlap exactly where they agree. Placed with the live hull's
 * own centring offset — not its own — so a longer or shorter ghost keeps its true
 * position. It never writes depth, so it cannot hide the hull or its overlays.
 */
export function Ghost3D({
  live,
  ghost,
  targetFaceSize,
  opacity = 0.35,
}: {
  live: BezierBoard;
  ghost: BezierBoard;
  targetFaceSize: number;
  opacity?: number;
}) {
  const placed = useBoardOffset(live, targetFaceSize);
  const [geometry, setGeometry] = useState<BufferGeometry | null>(null);

  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();
    tessellateAsync(ghost, targetFaceSize, abort.signal)
      .then((mesh) => {
        if (cancelled) return;
        const g = new BufferGeometry();
        // Copied: the mesh is shared with the cache and must not be mutated.
        g.setAttribute('position', new BufferAttribute(new Float32Array(mesh.positions), 3));
        g.setAttribute('normal', new BufferAttribute(new Float32Array(mesh.normals), 3));
        g.setIndex(new BufferAttribute(new Uint32Array(mesh.indices), 1));
        setGeometry((prev) => {
          prev?.dispose();
          return g;
        });
      })
      .catch(() => {
        /* keep the previous ghost on failure or supersede */
      });
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [ghost, targetFaceSize]);

  useEffect(() => () => geometry?.dispose(), [geometry]);

  if (!placed || !geometry) return null;
  return (
    <group position={placed.offset}>
      <mesh geometry={geometry} renderOrder={2}>
        <meshStandardMaterial
          color={GHOST_COLOR}
          transparent
          opacity={opacity}
          depthWrite={false}
          roughness={0.6}
          metalness={0}
        />
      </mesh>
    </group>
  );
}
