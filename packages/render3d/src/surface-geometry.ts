// SPDX-License-Identifier: GPL-3.0-or-later
/** The geometries of a surface that comes with its own normals: painted by its look, or by its curvature. */
import { BufferAttribute, BufferGeometry } from 'three';
import type { CurvatureMesh } from './curvature-scale';

/**
 * The curvature analysis as a BufferGeometry, in board coordinates (not centred:
 * the caller places it with the hull's offset, as for fins and guides).
 *
 * Group 0 is the hull, carrying `aMean`, `aGauss` and `aRadius` for the analysis
 * shader; group 1 is the two end caps, which have no curvature and take a plain
 * material. The arrays are the cached result's own — read, never written.
 */
export function curvatureGeometry(mesh: CurvatureMesh): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  g.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  g.setAttribute('aMean', new BufferAttribute(mesh.mean, 1));
  g.setAttribute('aGauss', new BufferAttribute(mesh.gaussian, 1));
  g.setAttribute('aRadius', new BufferAttribute(mesh.minRadius, 1));
  g.setIndex(new BufferAttribute(mesh.indices, 1));
  g.addGroup(0, mesh.hullIndexCount, 0);
  g.addGroup(mesh.hullIndexCount, mesh.indices.length - mesh.hullIndexCount, 1);
  g.computeBoundingSphere();
  return g;
}

/**
 * A plain shaded BufferGeometry of an external surface (`ExternalSurface.curvature`),
 * in board coordinates and NOT centred: the caller places it with the hull's offset,
 * as for the curvature and deviation surfaces. The arrays are the result's own, read
 * and never written. Normals are the exact ones the surface came with. `patch`, when the
 * surface has it, is carried as the `aPatch` vertex attribute.
 */
export function surfaceGeometry(
  mesh: Pick<CurvatureMesh, 'positions' | 'normals' | 'indices'>,
  patch?: Uint8Array | null,
): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  g.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  // Which part of the board each vertex is (the Patches look reads it as a float).
  if (patch) g.setAttribute('aPatch', new BufferAttribute(patch, 1));
  g.setIndex(new BufferAttribute(mesh.indices, 1));
  g.computeBoundingSphere();
  return g;
}
