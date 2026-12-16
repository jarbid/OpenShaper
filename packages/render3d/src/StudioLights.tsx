// SPDX-License-Identifier: GPL-3.0-or-later
import { Environment, Lightformer } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { memo, useLayoutEffect, useMemo } from 'react';
import { Vector3 } from 'three';
import { STUDIO_RIGS, type LightingPreset } from './studio-presets';

/**
 * The procedural image-based-lighting rig: light-former panels rendered once into a
 * cubemap. No HDR is fetched, so it works offline and costs nothing per frame —
 * `frames={1}` bakes the cube when the panels change and never again.
 *
 * Memoised on `preset`: drei re-bakes the cube whenever its children change, and the
 * panels are rebuilt only when the preset is.
 */
export const StudioEnvironment = memo(function StudioEnvironment({
  preset,
}: {
  preset: LightingPreset;
}) {
  const rig = STUDIO_RIGS[preset];
  const panels = useMemo(
    () =>
      rig.panels.map((p, i) => (
        <Lightformer
          key={i}
          form={p.form}
          color={p.color}
          intensity={p.intensity}
          position={p.position}
          scale={p.scale}
        />
      )),
    [rig],
  );
  return (
    <Environment key={preset} resolution={256} frames={1} environmentIntensity={rig.envIntensity}>
      {panels}
    </Environment>
  );
});

/**
 * Tone mapping exposure and the radial backdrop's repaint, per preset. Exposure is a
 * renderer property, not a prop, so it is set imperatively and the frame requested.
 */
export function RigExposure({ preset }: { preset: LightingPreset }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    gl.toneMappingExposure = STUDIO_RIGS[preset].exposure;
    invalidate();
  }, [gl, invalidate, preset]);
  return null;
}

/** Direct lights for the preset: a low ambient fill plus the (shadow-casting) key. */
export function StudioDirectLights({ preset, span }: { preset: LightingPreset; span: number }) {
  const rig = STUDIO_RIGS[preset];
  const lights = useMemo(
    () =>
      rig.direct.map((l) => ({
        ...l,
        position: new Vector3(...l.direction)
          .normalize()
          .multiplyScalar(span * 1.5)
          .toArray(),
      })),
    [rig, span],
  );
  const half = span * 0.7;
  return (
    <>
      <ambientLight intensity={rig.ambient} />
      {lights.map((l, i) => (
        <directionalLight
          key={i}
          position={l.position as [number, number, number]}
          intensity={l.intensity}
          color={l.color}
          castShadow={l.castShadow}
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0002}
          shadow-normalBias={0.02}
          shadow-camera-left={-half}
          shadow-camera-right={half}
          shadow-camera-top={half}
          shadow-camera-bottom={-half}
          shadow-camera-near={span * 0.2}
          shadow-camera-far={span * 4}
        />
      ))}
    </>
  );
}
