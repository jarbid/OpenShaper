// SPDX-License-Identifier: GPL-3.0-or-later
import { tessellateBoard, type BezierBoard } from '@openshaper/kernel';
import {
  AmbientLight,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { PRESET_DIRECTION, type CameraPresetId } from './camera-presets';
import { upForViewDirection } from './view-framing';
import { FIT_MARGIN } from './navigation';
import { paintGraphicsSide } from './graphics-paint';
import {
  applyGraphicsZones,
  createGraphicsMaterial,
  setGraphicsTextures,
} from './graphics-material';
import type { GraphicsSettings } from './graphics-settings';

export type ImageView = Extract<CameraPresetId, 'top' | 'bottom' | 'side' | 'hero'>;

export interface RenderImageOptions {
  view: ImageView;
  /** Pixels on the longer side; the other follows the board's projected shape. */
  width: number;
  height: number;
  /** Transparent background (PNG alpha) instead of a flat colour. */
  transparent: boolean;
  /** Board colour. */
  color?: string;
  /** Background when not transparent. */
  background?: string;
  /** Tessellation face size, cm (default fine: 0.5). */
  faceSize?: number;
  /** The presentation layer to draw over the board (only when `enabled`). */
  graphics?: GraphicsSettings;
}

/**
 * Render the board to a PNG from a fixed view with its own throwaway renderer, completely
 * independent of the interactive viewport: no canvas on screen is touched or resized, the
 * view's quality tier does not apply, and it works with the 3D pane unmounted.
 */
export async function renderBoardImage(
  board: BezierBoard,
  opts: RenderImageOptions,
): Promise<Blob> {
  const mesh = tessellateBoard(board, { targetFaceSize: opts.faceSize ?? 0.5 });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(mesh.positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(mesh.normals), 3));
  geometry.setIndex(new BufferAttribute(new Uint32Array(mesh.indices), 1));
  geometry.computeBoundingBox();
  const box = geometry.boundingBox as Box3;
  const centre = box.getCenter(new Vector3());
  // Board-coordinate rectangle the graphics textures cover (before the hull is centred).
  const rect = { minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y };
  geometry.translate(-centre.x, -centre.y, -centre.z);
  box.setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute);

  const canvas = document.createElement('canvas');
  canvas.width = opts.width;
  canvas.height = opts.height;
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(opts.width, opts.height, false);
  if (opts.transparent) renderer.setClearColor(0x000000, 0);
  else renderer.setClearColor(new Color(opts.background ?? '#ffffff'), 1);

  const scene = new Scene();
  const material = new MeshStandardMaterial({
    color: opts.color ?? '#E8EEF5',
    roughness: 0.35,
    metalness: 0,
  });
  scene.add(new Mesh(geometry, material));
  let graphicsMaterial: ReturnType<typeof createGraphicsMaterial> | null = null;
  if (opts.graphics?.enabled) {
    graphicsMaterial = createGraphicsMaterial();
    applyGraphicsZones(graphicsMaterial, opts.graphics, rect, [centre.x, centre.y, centre.z]);
    setGraphicsTextures(
      graphicsMaterial,
      paintGraphicsSide(board, opts.graphics, 'deck', rect),
      paintGraphicsSide(board, opts.graphics, 'bottom', rect),
    );
    const overlay = new Mesh(geometry, graphicsMaterial);
    overlay.renderOrder = 1;
    scene.add(overlay);
  }
  scene.add(new AmbientLight('#ffffff', 1.1));
  const key = new DirectionalLight('#ffffff', 2.2);
  key.position.set(-120, -160, 220);
  scene.add(key);
  const fill = new DirectionalLight('#cfe0ff', 0.9);
  fill.position.set(160, 120, -60);
  scene.add(fill);

  // Frame the box from the view direction: project its corners on the camera's axes.
  const dir = new Vector3(...PRESET_DIRECTION[opts.view]).normalize();
  const up = new Vector3(...upForViewDirection(dir));
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);
  camera.up.copy(up);
  camera.position.copy(dir.clone().multiplyScalar(1000));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const upAxis = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  let minR = Infinity;
  let maxR = -Infinity;
  let minU = Infinity;
  let maxU = -Infinity;
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        const p = new Vector3(x, y, z);
        minR = Math.min(minR, p.dot(right));
        maxR = Math.max(maxR, p.dot(right));
        minU = Math.min(minU, p.dot(upAxis));
        maxU = Math.max(maxU, p.dot(upAxis));
      }
  const spanR = maxR - minR;
  const spanU = maxU - minU;
  const scale = Math.min(
    (opts.width * (1 - FIT_MARGIN)) / spanR,
    (opts.height * (1 - FIT_MARGIN)) / spanU,
  );
  const halfW = opts.width / (2 * scale);
  const halfH = opts.height / (2 * scale);
  const cR = (minR + maxR) / 2;
  const cU = (minU + maxU) / 2;
  camera.left = cR - halfW;
  camera.right = cR + halfW;
  camera.bottom = cU - halfH;
  camera.top = cU + halfH;
  camera.updateProjectionMatrix();

  renderer.render(scene, camera);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))),
      'image/png',
    ),
  );
  geometry.dispose();
  material.dispose();
  graphicsMaterial?.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return blob;
}
