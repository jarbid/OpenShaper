import {
  buildFinBladeMesh,
  resolveFins,
  type BezierBoard,
  type BoardMesh,
} from '@openshaper/kernel';
import { useEffect, useMemo } from 'react';
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  EdgesGeometry,
  MeshBasicMaterial,
} from 'three';
import { ShadowRefresh } from './ShadowTools';
import { useBoardOffset } from './use-board-offset';

/** On-brand cyan-blue resin (the OpenShaper accent) so the blades read against the hull. */
const FIN_COLOR = '#22D3EE';
/** Skeleton-view fin outline: distinct from every section / line colour. */
const FIN_OUTLINE_COLOR = '#fb923c';

/**
 * Selection outline: the fin again, back faces only, pushed outward along its normals.
 * What shows past the real fin's silhouette is a crisp cyan rim — no wireframe, no
 * second pass over the whole scene.
 */
const OUTLINE = (() => {
  const m = new MeshBasicMaterial({ color: '#22D3EE', side: BackSide, toneMapped: false });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n  transformed += normalize(normal) * 0.18;',
    );
  };
  m.customProgramCacheKey = () => 'openshaper-fin-outline';
  return m;
})();

/** Kernel mesh → BufferGeometry WITHOUT centering (fins are placed in board coords). */
const rawGeometry = (mesh: BoardMesh): BufferGeometry => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(mesh.positions), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(mesh.normals), 3));
  g.setIndex(new BufferAttribute(new Uint32Array(mesh.indices), 1));
  g.computeBoundingBox();
  return g;
};

/**
 * Foiled fin blades for the board, positioned on the bottom surface. The board mesh is
 * centered by `geometry.center()`, so the fins (built in board coords) are wrapped in a
 * group translated by the same offset (the board mesh's bbox center, reused from the
 * tessellation cache) to stay aligned with the hull.
 */
export function Fins3D({
  board,
  targetFaceSize,
  color = FIN_COLOR,
  selectedIndex = null,
  outlineOnly = false,
}: {
  board: BezierBoard;
  targetFaceSize: number;
  color?: string;
  /** Index into the board's fins of the selected fin, which gets a glowing outline. */
  selectedIndex?: number | null;
  /** Skeleton view: draw each fin as an outline only. */
  outlineOnly?: boolean;
}) {
  // Built from the board the hull was meshed from, not the live one: the hull waits
  // for the worker, and fins built synchronously used to run ahead of it mid-drag.
  const placed = useBoardOffset(board, targetFaceSize);
  const placedBoard = placed?.board ?? null;

  const geometries = useMemo(
    () =>
      placedBoard ? resolveFins(placedBoard).map((fin) => rawGeometry(buildFinBladeMesh(fin))) : [],
    [placedBoard],
  );
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);
  const outlines = useMemo(
    () => (outlineOnly ? geometries.map((g) => new EdgesGeometry(g, 30)) : []),
    [outlineOnly, geometries],
  );
  useEffect(() => () => outlines.forEach((g) => g.dispose()), [outlines]);

  if (!placed || geometries.length === 0) return null;
  const blade = (
    <meshPhysicalMaterial
      color={color}
      roughness={0.3}
      metalness={0}
      clearcoat={0.6}
      clearcoatRoughness={0.2}
      transparent
      opacity={0.88}
      side={DoubleSide}
    />
  );
  return (
    <group position={placed.offset}>
      {/* New fin meshes land a commit after the hull's: refresh the static shadow map. */}
      <ShadowRefresh on={[geometries]} />
      {geometries.map((g, i) => (
        <group key={i}>
          {outlineOnly ? (
            <lineSegments geometry={outlines[i]}>
              <lineBasicMaterial color={FIN_OUTLINE_COLOR} />
            </lineSegments>
          ) : (
            <mesh geometry={g} castShadow>
              {blade}
            </mesh>
          )}
          {i === selectedIndex && <mesh geometry={g} material={OUTLINE} renderOrder={4} />}
        </group>
      ))}
    </group>
  );
}
