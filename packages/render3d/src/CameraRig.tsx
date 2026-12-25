// SPDX-License-Identifier: GPL-3.0-or-later
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, type ComponentRef, type MutableRefObject } from 'react';
import { Quaternion, Vector3 } from 'three';
import { FLIGHT_SECONDS, cameraGoal, easeInOutCubic, type CameraPresetId } from './camera-presets';

/** A request to fly to a preset. `id` increases per request so a repeat click re-runs. */
export interface CameraCommand {
  id: number;
  preset: CameraPresetId;
  /** Board-cm station for the `station` preset. */
  stationX?: number | null;
}

/** Fly the camera along `direction` (target → camera) with the given up vector. */
export type FlyTo = (direction: [number, number, number], up: [number, number, number]) => void;

interface Flight {
  elapsed: number;
  fromDir: Vector3;
  toDir: Vector3;
  fromUp: Vector3;
  toUp: Vector3;
  fromTarget: Vector3;
  toTarget: Vector3;
  radius: number;
}

/**
 * Eased camera flights for the preset buttons and the view cube.
 *
 * The only per-frame work in the viewport, and only while a flight is running: each
 * `useFrame` while `flight` is set moves the camera and asks for the next frame; the
 * frame after the last one asks for nothing, so an idle viewport stays at 0% GPU
 * (`frameloop="demand"`).
 *
 * `flyRef` is how the view cube reaches the same animation. `centerX` is the hull's
 * bounding-box centre on X, to map a board-cm station to the centred hull's frame.
 */
export function CameraRig({
  command,
  centerX,
  flyRef,
}: {
  command?: CameraCommand | null;
  centerX: number;
  flyRef: MutableRefObject<FlyTo | null>;
}) {
  const { camera, controls, invalidate } = useThree();
  const flight = useRef<Flight | null>(null);
  const lastCommand = useRef<number | null>(command?.id ?? null);

  const start = (
    direction: [number, number, number],
    up: [number, number, number],
    target: [number, number, number] | null,
  ) => {
    const orbit = controls as ComponentRef<typeof OrbitControls> | null;
    const fromTarget = (orbit?.target ?? new Vector3()).clone();
    const toTarget = target ? new Vector3(...target) : fromTarget.clone();
    const eye = camera.position.clone().sub(fromTarget);
    const radius = eye.length();
    if (radius <= 0) return;
    flight.current = {
      elapsed: 0,
      fromDir: eye.normalize(),
      toDir: new Vector3(...direction).normalize(),
      fromUp: camera.up.clone(),
      toUp: new Vector3(...up),
      fromTarget,
      toTarget,
      radius,
    };
    invalidate();
  };

  // The view cube snaps keep the current target, as before — only the path is eased.
  useEffect(() => {
    flyRef.current = (direction, up) => start(direction, up, null);
    return () => {
      flyRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, controls, flyRef]);

  useEffect(() => {
    if (!command || command.id === lastCommand.current) return;
    lastCommand.current = command.id;
    const goal = cameraGoal(command.preset, { stationX: command.stationX, centerX });
    start(goal.direction, goal.up, goal.target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command, centerX]);

  const q = useRef(new Quaternion());
  useFrame((_, delta) => {
    const f = flight.current;
    if (!f) return;
    f.elapsed += Math.min(delta, 0.05);
    const raw = f.elapsed / FLIGHT_SECONDS;
    const t = easeInOutCubic(raw);
    const orbit = controls as ComponentRef<typeof OrbitControls> | null;

    // Spherical interpolation of the viewing direction; setFromUnitVectors picks a
    // stable axis for the 180° nose↔tail case.
    q.current.setFromUnitVectors(f.fromDir, f.toDir);
    const step = new Quaternion().slerp(q.current, t);
    const dir = f.fromDir.clone().applyQuaternion(step);
    const target = f.fromTarget.clone().lerp(f.toTarget, t);

    camera.position.copy(target).addScaledVector(dir, f.radius);
    // Up eases too, but never lies along the view direction (lookAt would degenerate).
    const up = f.fromUp.clone().lerp(f.toUp, t).normalize();
    camera.up.copy(Math.abs(up.dot(dir)) > 0.999 ? f.toUp : up);
    camera.lookAt(target);
    if (orbit) {
      orbit.target.copy(target);
      orbit.update();
    }
    if (raw >= 1) {
      camera.up.copy(f.toUp);
      camera.lookAt(target);
      flight.current = null;
    }
    invalidate();
  });

  return null;
}
