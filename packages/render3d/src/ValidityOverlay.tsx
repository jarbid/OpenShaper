// SPDX-License-Identifier: GPL-3.0-or-later
import type { MeshValidity } from '@openshaper/kernel';
import { useEffect, useMemo } from 'react';
import { BufferAttribute, BufferGeometry } from 'three';

/** Defect colours: distinct in hue and in luminance, so they survive colour-blindness. */
export const VALIDITY_COLORS = {
  boundary: '#ff3b30', // open edge
  nonManifold: '#ffd60a', // more than two faces
  inconsistent: '#bf5af2', // neighbours wound against each other
  zeroArea: '#ffffff', // degenerate triangle
} as const;

function Segments({ data, color }: { data: Float32Array; color: string }) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(data, 3));
    return g;
  }, [data]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (data.length === 0) return null;
  return (
    <lineSegments geometry={geometry} renderOrder={10}>
      {/* Drawn over the hull, constant pixel width, ignoring depth so a defect is never hidden. */}
      <lineBasicMaterial color={color} depthTest={false} transparent />
    </lineSegments>
  );
}

/** Open, non-manifold, mis-wound and zero-area defects, drawn on top of the hull. */
export function ValidityOverlay({ validity }: { validity: MeshValidity }) {
  return (
    <>
      <Segments data={validity.boundarySegments} color={VALIDITY_COLORS.boundary} />
      <Segments data={validity.nonManifoldSegments} color={VALIDITY_COLORS.nonManifold} />
      <Segments data={validity.inconsistentSegments} color={VALIDITY_COLORS.inconsistent} />
      <Segments data={validity.zeroAreaSegments} color={VALIDITY_COLORS.zeroArea} />
    </>
  );
}
