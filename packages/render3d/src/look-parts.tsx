// SPDX-License-Identifier: GPL-3.0-or-later
/** What a look is made of: the room and its lights, the board's finish, and the looks painted straight from its normals. */
import { useEffect, useMemo } from 'react';
import { DoubleSide, ShaderMaterial } from 'three';

/** Lighting rig. `shaping-bay` mimics a shaper's side-lit room (raking rail shadows). */
export type LightingPreset = 'studio' | 'shaping-bay' | 'neutral';
/** Surface material look. */
export type MaterialPreset = 'foam' | 'gloss' | 'matte';

/** Background color per lighting preset (dark room makes side-lit rails pop). */
export const BACKGROUND: Record<LightingPreset, string> = {
  studio: '#0A1424',
  'shaping-bay': '#06101A',
  neutral: '#14233A',
};

// --- screen-space analysis shader (zebra / normal change / slope) ---------
// The exact modes (mean / Gaussian curvature, rail radius) are CurvatureSurface.

const ANALYSIS_VERT = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ANALYSIS_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  uniform int uMode;   // 1 = zebra, 2 = curvature, 3 = slope
  uniform float uFreq;

  // blue -> cyan -> green -> yellow -> red
  vec3 ramp(float t) {
    t = clamp(t, 0.0, 1.0);
    vec3 c1 = vec3(0.05, 0.15, 0.65);
    vec3 c2 = vec3(0.0, 0.75, 0.85);
    vec3 c3 = vec3(0.15, 0.8, 0.2);
    vec3 c4 = vec3(0.95, 0.9, 0.1);
    vec3 c5 = vec3(0.9, 0.12, 0.1);
    if (t < 0.25) return mix(c1, c2, t / 0.25);
    if (t < 0.5)  return mix(c2, c3, (t - 0.25) / 0.25);
    if (t < 0.75) return mix(c3, c4, (t - 0.5) / 0.25);
    return mix(c4, c5, (t - 0.75) / 0.25);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    if (uMode == 1) {
      // Zebra: reflect the view direction and band by the reflection's elevation,
      // simulating a striped reflection room — aligned stripes = smooth (G1/G2).
      vec3 V = normalize(vViewDir);
      vec3 R = reflect(-V, N);
      float a = asin(clamp(R.z, -1.0, 1.0));
      float s = smoothstep(0.4, 0.6, fract(a * uFreq));
      gl_FragColor = vec4(mix(vec3(0.04), vec3(0.96), s), 1.0);
    } else if (uMode == 2) {
      // Normal change (approx.): screen-space change of the normal per pixel, so
      // it varies with zoom and triangle size. Rails / nose light up.
      float curv = length(fwidth(N)) * uFreq;
      gl_FragColor = vec4(ramp(curv), 1.0);
    } else {
      // Slope: angle of the surface normal away from vertical (z up).
      float slope = acos(clamp(abs(N.z), 0.0, 1.0)) / 1.5707963;
      gl_FragColor = vec4(ramp(slope), 1.0);
    }
  }
`;

export type ScreenSpaceMode = 'zebra' | 'curvature' | 'slope';

const ANALYSIS_FREQ: Record<ScreenSpaceMode, number> = {
  zebra: 9.0,
  curvature: 60.0,
  slope: 1.0,
};

/** Light rig for the given preset, scaled to the board span. */
export function Lights({ preset, span }: { preset: LightingPreset; span: number }) {
  if (preset === 'shaping-bay') {
    // Side lighting: grazing light from both rails in a dark room, plus a faint
    // fill, so subtle high/low spots cast shadows along the rail — the way a
    // shaper reads contours in a side-lit bay.
    return (
      <>
        <ambientLight intensity={0.06} />
        <directionalLight position={[0, span, span * 0.16]} intensity={1.5} />
        <directionalLight position={[0, -span, span * 0.16]} intensity={1.5} />
        <directionalLight position={[span * 0.5, 0, span * 0.08]} intensity={0.2} />
      </>
    );
  }
  if (preset === 'neutral') {
    return (
      <>
        <hemisphereLight args={['#ffffff', '#9a9a9a', 0.9]} />
        <ambientLight intensity={0.5} />
        <directionalLight position={[span, span, span]} intensity={0.5} />
      </>
    );
  }
  // studio (default)
  return (
    <>
      <hemisphereLight args={['#cfd6e4', '#0F1C30', 0.55]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[span, -span, span * 1.5]} intensity={1.1} />
      <directionalLight position={[-span, span, span]} intensity={0.4} />
    </>
  );
}

/** Standard material for a surface preset. */
export function SurfaceMaterial({
  preset,
  color,
  wireframe,
}: {
  preset: MaterialPreset;
  color: string;
  wireframe: boolean;
}) {
  if (preset === 'gloss') {
    return (
      <meshPhysicalMaterial
        color={color}
        roughness={0.15}
        metalness={0.0}
        clearcoat={1.0}
        clearcoatRoughness={0.12}
        side={DoubleSide}
        wireframe={wireframe}
      />
    );
  }
  // foam = matte off-white-ish high roughness; matte = mid roughness.
  return (
    <meshStandardMaterial
      color={color}
      roughness={preset === 'foam' ? 0.95 : 0.7}
      metalness={0.0}
      side={DoubleSide}
      wireframe={wireframe}
    />
  );
}

/** The material that paints a surface by `mode`, or null for none. */
export function useScreenSpaceMaterial(mode: ScreenSpaceMode | null): ShaderMaterial | null {
  const material = useMemo(() => {
    if (!mode) return null;
    const uMode = mode === 'zebra' ? 1 : mode === 'curvature' ? 2 : 3;
    // fwidth() in the normal-change path is core in WebGL2 (the renderer used here).
    return new ShaderMaterial({
      vertexShader: ANALYSIS_VERT,
      fragmentShader: ANALYSIS_FRAG,
      uniforms: {
        uMode: { value: uMode },
        uFreq: { value: ANALYSIS_FREQ[mode] },
      },
      side: DoubleSide,
    });
  }, [mode]);
  useEffect(() => () => material?.dispose(), [material]);
  return material;
}
