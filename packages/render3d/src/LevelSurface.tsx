// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board in level lines, as on a map: a line at every step of height, every so many of them stronger. Each side is
 * measured from its own centre line, at the same place along the board: the deck from the deck's on the stringer, the
 * bottom from the bottom's. Where the surface stands steep, on the rails, there are none. The lines are a few screen
 * pixels wide at any zoom, and where they would crowd they fade out.
 */
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { BufferAttribute, DoubleSide, ShaderMaterial, type BufferGeometry } from 'three';

export interface Levels {
  /** The height from one line to the next, cm. */
  readonly step: number;
  /** Every how many lines one is stronger. */
  readonly every: number;
}

const VERT = /* glsl */ `
  attribute float aHeight;
  varying float vHeight;
  varying float vUp;
  varying vec3 vAt;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vAt = position;
    vHeight = aHeight;
    // the board's own up: positions and normals are in its coordinates
    vUp = normal.z;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * `at` counts in steps, so a line is where it passes a whole number, and `fwidth` says how many steps go to a screen
 * pixel. No line at 0: a flat bottom lies on it all over.
 */
const FRAG = /* glsl */ `
  precision highp float;
  uniform float uStep;
  uniform float uEvery;
  uniform float uDpr;
  varying float vHeight;
  varying float vUp;
  varying vec3 vAt;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  float lines(float at, float width) {
    float per = max(fwidth(at), 1e-6);
    float line = floor(at + 0.5);
    float off = abs(at - line) / per;
    float drawn = 1.0 - smoothstep(width * uDpr * 0.5 - 0.5, width * uDpr * 0.5 + 0.5, off);
    // fading out where they would crowd: gone at 3 px apart, whole at 7
    float apart = 1.0 / per;
    return abs(line) < 0.5 ? 0.0 : drawn * smoothstep(3.0 * uDpr, 7.0 * uDpr, apart);
  }

  void main() {
    float facing = abs(dot(normalize(vNormal), normalize(vViewDir)));
    vec3 color = vec3(0.86, 0.87, 0.89) * (0.6 + 0.4 * facing);
    float at = vHeight / uStep;
    // where the height hardly changes over the board a line has no place: a flat that lies on a step is left bare,
    // and not strewn with dashes. Gone under 2 mm a metre, whole over 5
    float climbs = smoothstep(0.002, 0.005, fwidth(vHeight) / max(length(fwidth(vAt)), 1e-6));
    // on the rail a height over the centre line says nothing: whole to 30 degrees from level, gone at 45
    float level = smoothstep(0.707, 0.866, abs(vUp)) * climbs;
    color = mix(color, vec3(0.16, 0.33, 0.55), 0.75 * level * lines(at, 1.0));
    color = mix(color, vec3(0.03, 0.1, 0.24), level * lines(at / uEvery, 2.0));
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function LevelSurface({
  geometry,
  heights,
  levels: { step, every },
}: {
  /** The surface's own; its vertices are the heights'. */
  geometry: BufferGeometry;
  heights: Float32Array;
  levels: Levels;
}) {
  const dpr = useThree((s) => s.viewport.dpr);
  const withHeights = useMemo(() => {
    const g = geometry.clone();
    g.setAttribute('aHeight', new BufferAttribute(heights, 1));
    return g;
  }, [geometry, heights]);
  useEffect(() => () => withHeights.dispose(), [withHeights]);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uStep: { value: step }, uEvery: { value: every }, uDpr: { value: dpr } },
        side: DoubleSide,
      }),
    [step, every, dpr],
  );
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={withHeights} material={material} />;
}
