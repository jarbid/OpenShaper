// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The offscreen "turntable" of the share video: an R3F root on a detached canvas, advanced by
 * hand (`frameloop: 'never'`), with the app's image-based-lighting rig and direct lights.
 *
 * The board stands nose-up in the frame (screen-up is board +x; the tail is at x=0)
 * and rolls about its length axis. It is lit by the `shaping-bay` rig, whatever the editor's
 * 3D view is set to: it renders the board near-white, as the launch reels do (the `studio`
 * rig averages about 25% darker on the deck). Lights stay fixed in the world, so the reflections
 * slide over the hull as it turns, exactly as they would for a board on a rack.
 */
import { createRoot, extend, unmountComponentAtNode } from '@react-three/fiber';
import type { ReactNode } from 'react';
import * as THREE from 'three';
import { ACESFilmicToneMapping, Vector3 } from 'three';
import { StudioDirectLights, StudioEnvironment, RigExposure } from './StudioLights';
import type { LightingPreset } from './studio-presets';

export interface ReelFrame {
  width: number;
  height: number;
  /** Board length as drawn, in pixels. */
  boardPx: number;
  /** Where the board's centre sits in the frame, in pixels from the top-left. */
  centre: { x: number; y: number };
}

export interface ReelStageOptions extends ReelFrame {
  /** Board length, cm. */
  length: number;
  /** The board about the origin; it calls `onReady` once all of it is in the scene. */
  board: (onReady: () => void, onError: (error: Error) => void) => ReactNode;
  lighting?: LightingPreset;
  /** Give up (rejecting) if the board is not in the scene by then. */
  timeoutMs?: number;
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

/**
 * Build a renderer for one board. Resolves once the board has said it is all in the
 * scene, so the first `renderFrame` already shows it complete.
 */
export async function createReelStage(options: ReelStageOptions): Promise<ReelRenderer> {
  const {
    width,
    height,
    boardPx,
    centre,
    length,
    board,
    lighting = 'shaping-bay',
    timeoutMs = 60_000,
  } = options;

  // R3F fills its JSX catalogue (<sphereGeometry>, <mesh>, …) inside the <Canvas> component,
  // not in createRoot. With no live 3D view mounted — the phone layout — it would be empty and
  // the scene would throw, so register it here. Idempotent.
  extend(THREE as unknown as Parameters<typeof extend>[0]);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const root = createRoot(canvas);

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
  let rejectReady!: (e: Error) => void;
  const ready = new Promise<void>((res, rej) => {
    resolveReady = res;
    rejectReady = rej;
  });

  await root.configure({
    frameloop: 'never',
    dpr: 1,
    size: { width, height, top: 0, left: 0 },
    orthographic: true,
    gl: {
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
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
    <>
      <RigExposure preset={lighting} />
      <StudioEnvironment preset={lighting} />
      <StudioDirectLights preset={lighting} span={length} />
      <group name="reel-roll">{board(resolveReady, rejectReady)}</group>
    </>,
  );
  const state = () => store.getState();
  // The scene uses the renderer until its last clean-up (drei's Environment lets go of its cube
  // target there), so R3F releases the renderer and its GL context after that, and says when: a
  // browser caps how many contexts may be live, and each preview makes one.
  let gone: Promise<void> | undefined;
  const teardown = () =>
    (gone ??= new Promise((resolve) => unmountComponentAtNode(canvas, () => resolve())));

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      ready,
      new Promise<never>((_, rej) => {
        timer = setTimeout(
          () => rej(new Error('Timed out building the board scene — this device may be too slow')),
          timeoutMs,
        );
      }),
    ]);
  } catch (e) {
    await teardown();
    throw e;
  } finally {
    clearTimeout(timer);
  }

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
    dispose: teardown,
  };
}
