// SPDX-License-Identifier: GPL-3.0-or-later
import { Environment, Lightformer } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { memo, useLayoutEffect, useMemo } from 'react';
import { BackSide, Color, ShaderMaterial, Vector3 } from 'three';
import { STUDIO_RIGS, type LightingPreset, type SkyDome } from './studio-presets';

/**
 * The procedural image-based-lighting rig: light-former panels rendered once into a
 * cubemap. No HDR is fetched, so it works offline and costs nothing per frame —
 * `frames={1}` bakes the cube when the panels change and never again.
 *
 * Memoised on `preset`: drei re-bakes the cube whenever its children change, and the
 * panels are rebuilt only when the preset is.
 */
/** Core panel (nearest the board), then two softer, larger rings behind it. */
const HALOS = [
  { size: 1, gain: 1 },
  { size: 1.35, gain: 0.35 },
  { size: 1.8, gain: 0.12 },
];

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// Elevation z (the world's up) picks ground → horizon → zenith; no texture, no fetch.
const DOME_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform float uIntensity;
  void main() {
    float z = normalize(vDir).z;
    vec3 c = mix(uGround, uHorizon, smoothstep(-0.45, 0.02, z));
    c = mix(c, uZenith, smoothstep(0.0, 0.85, z));
    gl_FragColor = vec4(c * uIntensity, 1.0);
  }
`;

const SkyDomeMesh = memo(function SkyDomeMesh({ dome }: { dome: SkyDome }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: DOME_VERT,
        fragmentShader: DOME_FRAG,
        uniforms: {
          uZenith: { value: new Color(dome.zenith) },
          uHorizon: { value: new Color(dome.horizon) },
          uGround: { value: new Color(dome.ground) },
          uIntensity: { value: dome.intensity },
        },
        side: BackSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [dome],
  );
  useLayoutEffect(() => () => material.dispose(), [material]);
  return (
    <mesh scale={100} material={material}>
      <sphereGeometry args={[1, 32, 16]} />
    </mesh>
  );
});

export const StudioEnvironment = memo(function StudioEnvironment({
  preset,
}: {
  preset: LightingPreset;
}) {
  const rig = STUDIO_RIGS[preset];
  const panels = useMemo(
    () =>
      rig.panels.flatMap((p, i) =>
        // A hard-edged panel reflects as a hard white shape. Each is wrapped in two
        // larger, dimmer, slightly more distant copies, so its edge falls off in steps
        // (the cube's own blur smooths the steps) instead of cutting off.
        HALOS.map((h, n) => (
          <Lightformer
            key={`${i}:${n}`}
            form={p.form}
            color={p.color}
            intensity={p.intensity * rig.panelGain * h.gain}
            position={p.position.map((v) => v * (1 + n * 0.015)) as [number, number, number]}
            scale={[p.scale[0] * h.size, p.scale[1] * h.size]}
          />
        )),
      ),
    [rig],
  );
  return (
    <Environment key={preset} resolution={256} frames={1} environmentIntensity={rig.envIntensity}>
      <SkyDomeMesh dome={rig.dome} />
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
    return () => {
      gl.toneMappingExposure = 1;
    };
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
          shadow-normalBias={0.12}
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
