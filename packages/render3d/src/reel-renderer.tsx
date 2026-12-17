// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Offscreen "turntable" renderer for the share video.
 *
 * It draws the board with the SAME pieces the live 3D view uses — `SurfaceMaterial`
 * (the gloss finish and its stringer pattern), the studio image-based-lighting rig and
 * direct lights, and `Fins3D` — through an R3F root on a detached canvas, advanced by
 * hand (`frameloop: 'never'`). No second material or second surface exists: the hull
 * comes from `tessellateAsync` like everywhere else.
 *
 * The board stands nose-up in the frame (screen-up is board +x; the tail is at x=0)
 * and rolls about its length axis. Lights stay fixed in the world, so the reflections
 * slide over the hull as it turns, exactly as they would for a board on a rack.
 */
import { createRoot } from '@react-three/fiber';
import { getLength, type BezierBoard } from '@openshaper/kernel';
import { useEffect, useRef, useState } from 'react';
import { ACESFilmicToneMapping, Vector3, type BufferGeometry, type Group } from 'three';
import { Fins3D } from './Fins3D';
import { meshToGeometry, tessellateAsync } from './geometry';
import { StudioDirectLights, StudioEnvironment, RigExposure } from './StudioLights';
import { SurfaceMaterial } from './SurfaceMaterial';
import type { LightingPreset } from './studio-presets';

export interface ReelRendererOptions {
  board: BezierBoard;
  width: number;
  height: number;
  /** Board length as drawn, in pixels. */
  boardPx: number;
  /** Where the board's centre sits in the frame, in pixels from the top-left. */
  centre: { x: number; y: number };
  /** Hull colour (the same swatch the live view takes). */
  color?: string;
  finColor?: string;
  lighting?: LightingPreset;
  /** Cm per mesh face; finer than the live view because a frame is a still. */
  targetFaceSize?: number;
}

export interface ReelRenderer {
  /** The canvas every frame is drawn into (transparent where there is no board). */
  readonly canvas: HTMLCanvasElement;
  /** Draw the board rolled by `angle` radians about its length axis. */
  renderFrame(angle: number): void;
  /** Resolves once the scene is torn down and the GL context released. */
  dispose(): Promise<void>;
}

/** Elevation of the camera above the board's side, as a fraction of its distance. */
const CAMERA_RISE = 0.35;

interface SceneProps {
  board: BezierBoard;
  color: string;
  finColor: string | undefined;
  lighting: LightingPreset;
  targetFaceSize: number;
  onReady: () => void;
}

function ReelScene({ board, color, finColor, lighting, targetFaceSize, onReady }: SceneProps) {
  const span = getLength(board);
  const [geometry, setGeometry] = useState<BufferGeometry | null>(null);
  const finsGroup = useRef<Group>(null);

  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();
    void tessellateAsync(board, targetFaceSize, abort.signal).then((mesh) => {
      if (!cancelled) setGeometry(meshToGeometry(mesh));
    });
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [board, targetFaceSize]);
  useEffect(() => () => geometry?.dispose(), [geometry]);

  // Tell the caller when the hull and every fin are in the scene.
  const expectedFins = board.fins.fins.length;
  const readyFired = useRef(false);
  useEffect(() => {
    if (!geometry || readyFired.current) return;
    let frame = 0;
    const poll = () => {
      const placed = finsGroup.current?.children[0]?.children.length ?? 0;
      if (placed >= expectedFins) {
        readyFired.current = true;
        onReady();
      } else if (frame++ < 600) {
        setTimeout(poll, 10);
      } else {
        readyFired.current = true;
        onReady(); // draw without fins rather than hang
      }
    };
    poll();
  }, [geometry, expectedFins, onReady]);

  return (
    <>
      <RigExposure preset={lighting} />
      <StudioEnvironment preset={lighting} />
      <StudioDirectLights preset={lighting} span={span} />
      <group name="reel-roll">
        {geometry && (
          <mesh geometry={geometry}>
            <SurfaceMaterial preset="gloss" color={color} wireframe={false} />
          </mesh>
        )}
        <group ref={finsGroup}>
          {board.fins.setup !== 'none' && (
            <Fins3D board={board} targetFaceSize={targetFaceSize} color={finColor} />
          )}
        </group>
      </group>
    </>
  );
}

/**
 * Build a renderer for one board. Resolves once the hull and fins are meshed and in the
 * scene, so the first `renderFrame` already shows a complete board.
 */
export async function createReelRenderer(options: ReelRendererOptions): Promise<ReelRenderer> {
  const {
    board,
    width,
    height,
    boardPx,
    centre,
    color = '#F4F7FA',
    finColor,
    lighting = 'studio',
    targetFaceSize = 0.5,
  } = options;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const root = createRoot(canvas);

  const length = getLength(board);
  // Pixels per cm for an orthographic camera: R3F sizes the frustum as size / zoom.
  const zoom = boardPx / length;
  // Distance is arbitrary for ortho; it only has to clear the board.
  const dist = length * 1.5;
  const dir = new Vector3(0, -1, CAMERA_RISE).normalize();
  const up = new Vector3(1, 0, 0);
  const right = new Vector3().crossVectors(dir.clone().negate(), up).normalize();
  // The board's bounding-box centre is the origin of the centred hull; screen-up is x,
  // so a pixel offset (dx, dy) from the frame centre moves the look-at point by
  // -dx along `right` and +dy along `up` (image y grows downward).
  const dx = centre.x - width / 2;
  const dy = centre.y - height / 2;
  const target = right
    .clone()
    .multiplyScalar(-dx / zoom)
    .add(up.clone().multiplyScalar(dy / zoom));
  const position = target.clone().addScaledVector(dir.clone().negate(), -dist);

  let resolveReady!: () => void;
  const ready = new Promise<void>((r) => (resolveReady = r));

  await root.configure({
    frameloop: 'never',
    dpr: 1,
    size: { width, height, top: 0, left: 0 },
    orthographic: true,
    gl: {
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      toneMapping: ACESFilmicToneMapping,
    },
    camera: { position: position.toArray(), up: [1, 0, 0], zoom, near: 1, far: length * 50 },
    onCreated: (state) => {
      state.camera.lookAt(target);
      state.camera.updateProjectionMatrix();
      state.gl.setClearColor(0x000000, 0);
    },
  });
  const store = root.render(
    <ReelScene
      board={board}
      color={color}
      finColor={finColor}
      lighting={lighting}
      targetFaceSize={targetFaceSize}
      onReady={resolveReady}
    />,
  );
  await ready;

  const state = () => store.getState();
  // The hull is centred by `meshToGeometry`; fins are built in board coordinates and
  // offset to match (see Fins3D), so rolling the one group rolls both.
  let time = 0;
  return {
    canvas,
    renderFrame(angle: number) {
      const group = state().scene.getObjectByName('reel-roll');
      if (group) group.rotation.x = angle;
      time += 1 / 30;
      state().advance(time * 1000);
    },
    async dispose() {
      // React tears the scene down on a later task (drei's Environment disposes its cube
      // target there), so the GL context must outlive that: dispose it only afterwards.
      root.unmount();
      const { gl } = state();
      await new Promise<void>((r) => setTimeout(r, 50));
      gl.dispose();
      // Previews make a context each time; browsers cap how many may be live.
      gl.forceContextLoss();
    },
  };
}
