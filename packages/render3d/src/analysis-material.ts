// SPDX-License-Identifier: GPL-3.0-or-later
import { DoubleSide, ShaderMaterial } from 'three';
import type { AnalysisField, AnalysisSettings, FieldRange } from './analysis';

/**
 * One analysis material for the life of the mesh. Every channel — curvature (mean or
 * max), slope, concave depth, zebra — is a uniform choice inside one program, so
 * switching analysis never recompiles it or touches the geometry (FR-10).
 *
 * Colours are colour-blind safe: a blue ↔ orange diverging scale (zero = near white) for
 * signed fields and a viridis-like sequential scale for magnitudes. Nothing here reads
 * screen size or zoom except the contour line width, which is meant to be constant pixels.
 */
const VERT = /* glsl */ `
  attribute float aMean;
  attribute float aMax;
  attribute float aSlope;
  attribute float aConcave;
  attribute vec2 aValid;
  uniform int uChannel;     // 0 mean, 1 max, 2 slope, 3 concave, 4 zebra
  varying float vValue;
  varying float vValid;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vViewDir = cameraPosition - wp.xyz;
    vValid = 1.0;
    vValue = 0.0;
    if (uChannel == 0) { vValue = aMean; vValid = aValid.x; }
    else if (uChannel == 1) { vValue = aMax; vValid = aValid.x; }
    else if (uChannel == 2) { vValue = aSlope; }
    else if (uChannel == 3) { vValue = aConcave; vValid = aValid.y; }
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform int uChannel;
  uniform float uExtent;    // end of the scale (1/cm, deg or cm)
  uniform int uDiverging;
  uniform float uContour;   // spacing in field units; 0 = off
  uniform float uOpacity;
  uniform int uZebraDir;    // 0 horizontal, 1 vertical, 2 diagonal
  uniform float uZebraPeriod; // radians
  uniform int uZebraFixed;
  varying float vValue;
  varying float vValid;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;

  // Blue (#3b6fb6) -> near white -> orange (#d95f02): diverging, colour-blind safe.
  vec3 diverging(float t) {
    t = clamp(t, -1.0, 1.0);
    vec3 lo = vec3(0.231, 0.435, 0.714);
    vec3 mid = vec3(0.965, 0.965, 0.965);
    vec3 hi = vec3(0.851, 0.373, 0.008);
    return t < 0.0 ? mix(mid, lo, -t) : mix(mid, hi, t);
  }
  // viridis (5-stop approximation)
  vec3 sequential(float t) {
    t = clamp(t, 0.0, 1.0);
    vec3 c0 = vec3(0.267, 0.005, 0.329);
    vec3 c1 = vec3(0.230, 0.322, 0.546);
    vec3 c2 = vec3(0.128, 0.567, 0.551);
    vec3 c3 = vec3(0.369, 0.789, 0.383);
    vec3 c4 = vec3(0.993, 0.906, 0.144);
    if (t < 0.25) return mix(c0, c1, t / 0.25);
    if (t < 0.5) return mix(c1, c2, (t - 0.25) / 0.25);
    if (t < 0.75) return mix(c2, c3, (t - 0.5) / 0.25);
    return mix(c3, c4, (t - 0.75) / 0.25);
  }

  void main() {
    vec3 col;
    if (uChannel == 4) {
      vec3 N = normalize(vWorldNormal);
      vec3 V = uZebraFixed == 1 ? vec3(0.0, -1.0, 0.0) : normalize(vViewDir);
      vec3 R = reflect(-V, N);
      float el = asin(clamp(R.z, -1.0, 1.0));
      float az = atan(R.y, R.x);
      float a = uZebraDir == 0 ? el : (uZebraDir == 1 ? az : (el + az) * 0.70710678);
      float s = smoothstep(0.4, 0.6, fract(a / uZebraPeriod));
      col = mix(vec3(0.04), vec3(0.96), s);
    } else {
      if (vValid < 0.5) {
        col = vec3(0.62); // masked: neutral
      } else {
        float t = uDiverging == 1 ? vValue / uExtent : vValue / uExtent;
        col = uDiverging == 1 ? diverging(t) : sequential(t);
        if (uContour > 0.0) {
          float f = vValue / uContour;
          float w = max(fwidth(f), 1e-6);
          float d = abs(fract(f - 0.5) - 0.5) / w;      // distance to a contour, in pixels
          col = mix(vec3(0.05), col, clamp(d - 0.5, 0.0, 1.0));
        }
      }
    }
    gl_FragColor = vec4(col, uOpacity);
  }
`;

export function createAnalysisMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uChannel: { value: 4 },
      uExtent: { value: 1 },
      uDiverging: { value: 1 },
      uContour: { value: 0 },
      uOpacity: { value: 1 },
      uZebraDir: { value: 0 },
      uZebraPeriod: { value: 0.2 },
      uZebraFixed: { value: 1 },
    },
    side: DoubleSide,
    // Sits on the lit hull when partly transparent; the lit hull is hidden at 100%.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

const CHANNEL = { mean: 0, max: 1 } as const;

/** Push settings and the resolved range into the uniforms. No shader recompilation. */
export function applyAnalysis(
  m: ShaderMaterial,
  s: AnalysisSettings,
  field: AnalysisField | null,
  range: FieldRange | null,
): void {
  const u = m.uniforms;
  if (field === null) {
    u.uChannel!.value = 4;
  } else if (field === 'curvature') {
    u.uChannel!.value = CHANNEL[s.curvatureChannel];
  } else {
    u.uChannel!.value = field === 'slope' ? 2 : 3;
  }
  u.uExtent!.value = range?.extent ?? 1;
  u.uDiverging!.value = range?.diverging ? 1 : 0;
  u.uContour!.value = field ? s.contour[field] : 0;
  const opacity = Math.min(1, Math.max(0, s.opacity / 100));
  u.uOpacity!.value = opacity;
  m.transparent = opacity < 1;
  m.depthWrite = opacity >= 1;
  u.uZebraDir!.value = { horizontal: 0, vertical: 1, diagonal: 2 }[s.zebra.direction];
  u.uZebraPeriod!.value = (s.zebra.periodDeg * Math.PI) / 180;
  u.uZebraFixed!.value = s.zebra.frame === 'board' ? 1 : 0;
}
