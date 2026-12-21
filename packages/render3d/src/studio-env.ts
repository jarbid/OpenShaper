// SPDX-License-Identifier: GPL-3.0-or-later
import {
  BackSide,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import type { StudioRig } from './studio-presets';

// Shared by the live viewport (react-three-fiber, StudioLights.tsx) and the offscreen
// image renderer below, so both light the board from the same rig.

/** Core panel (nearest the board), then two softer, larger rings behind it. */
export const HALOS = [
  { size: 1, gain: 1 },
  { size: 1.35, gain: 0.35 },
  { size: 1.8, gain: 0.12 },
];

export const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// Elevation z (the world's up) picks ground → horizon → zenith; no texture, no fetch.
export const DOME_FRAG = /* glsl */ `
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

/**
 * The rig as a plain three scene (gradient sky dome plus the haloed panels), for
 * `PMREMGenerator.fromScene` in the offscreen renderer. Mirrors `StudioEnvironment`.
 * Returns the scene and a disposer for the geometry and materials it made.
 */
export function buildStudioEnvScene(rig: StudioRig): { scene: Scene; dispose: () => void } {
  const scene = new Scene();
  const disposables: { dispose: () => void }[] = [];
  const domeMat = new ShaderMaterial({
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    uniforms: {
      uZenith: { value: new Color(rig.dome.zenith) },
      uHorizon: { value: new Color(rig.dome.horizon) },
      uGround: { value: new Color(rig.dome.ground) },
      uIntensity: { value: rig.dome.intensity },
    },
    side: BackSide,
    depthWrite: false,
    toneMapped: false,
  });
  const domeGeo = new SphereGeometry(1, 32, 16);
  const dome = new Mesh(domeGeo, domeMat);
  dome.scale.setScalar(100);
  scene.add(dome);
  disposables.push(domeMat, domeGeo);
  for (const p of rig.panels) {
    HALOS.forEach((h, n) => {
      const geo = new PlaneGeometry(1, 1);
      const mat = new MeshBasicMaterial({
        color: new Color(p.color).multiplyScalar(p.intensity * rig.panelGain * h.gain),
        side: DoubleSide,
        toneMapped: false,
      });
      const m = new Mesh(geo, mat);
      m.position.set(...(p.position.map((v) => v * (1 + n * 0.015)) as [number, number, number]));
      m.scale.set(p.scale[0] * h.size, p.scale[1] * h.size, 1);
      m.lookAt(0, 0, 0);
      scene.add(m);
      disposables.push(geo, mat);
    });
  }
  return { scene, dispose: () => disposables.forEach((d) => d.dispose()) };
}
