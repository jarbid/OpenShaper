// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * GLSL injected into three's physical material via `onBeforeCompile`.
 *
 * Patterns are functions of the hull's object-space position (cm, board centred at the
 * origin: X tail→nose, Y rail→rail with the stringer at Y=0, Z up), not of UVs. The
 * kernel mesh has no UV set, and a position-driven pattern cannot stretch or seam where
 * the hull curves. Everything is computed per fragment, so there is nothing to upload
 * or cache and the 0%-idle `frameloop="demand"` budget is untouched.
 */
import type { SurfacePattern } from './surface-presets';

export const PATTERN_VERTEX_DECLS = /* glsl */ `varying vec3 vObj;`;
export const PATTERN_VERTEX_SET = /* glsl */ `vObj = position;`;

const NOISE = /* glsl */ `
  varying vec3 vObj;
  uniform float uHalfLength;
  uniform float uHalfWidth;
  uniform int uPattern; // 0 foam, 1 stringer, 2 sanded, 3 timber, 4 carbon, 5 clay

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // Fractal noise, 3 octaves: enough for grain without a texture fetch.
  float fbm(vec2 p) {
    return 0.5 * vnoise(p) + 0.25 * vnoise(p * 2.03) + 0.125 * vnoise(p * 4.1);
  }

  float gPatternRough = 0.0;   // added to roughness
  vec3 patternColor(vec3 base) {
    gPatternRough = 0.0;
    vec3 p = vObj;
    // Micro-cellular foam: fine isotropic speckle, a few percent of brightness.
    float cell = vnoise(p.xy * 9.0 + p.z * 7.0) * 0.6 + vnoise(p.xy * 23.0 + p.z * 19.0) * 0.4;
    if (uPattern == 0) {
      gPatternRough = (cell - 0.5) * 0.06;
      return base * (0.96 + 0.08 * cell);
    }
    if (uPattern == 1) {
      // Glassed foam: faint foam grain, and the wooden stringer showing through the
      // resin as a soft band along Y = 0.
      float band = 1.0 - smoothstep(0.28, 0.5, abs(p.y));
      float ring = fbm(vec2(p.x * 0.35, p.y * 22.0 + p.z * 3.0));
      vec3 wood = mix(vec3(0.62, 0.43, 0.24), vec3(0.45, 0.29, 0.15), ring);
      vec3 foam = base * (0.97 + 0.06 * cell);
      gPatternRough = (cell - 0.5) * 0.015;
      return mix(foam, wood, band * 0.7);
    }
    if (uPattern == 2) {
      // Wet-sanded: scratches run along the board's length, so stretch noise along X.
      float scratch = vnoise(vec2(p.x * 0.6, (p.y + p.z) * 55.0));
      float fine = vnoise(vec2(p.x * 1.9, (p.y - p.z) * 120.0));
      gPatternRough = (scratch * 0.6 + fine * 0.4 - 0.5) * 0.14;
      return base * (0.97 + 0.05 * scratch);
    }
    if (uPattern == 3) {
      // Cedar / paulownia planks, book-matched about the stringer (use |y|).
      float w = abs(p.y);
      float plank = floor(w / 2.4);
      float tone = hash21(vec2(plank, 3.1));
      vec3 light = vec3(0.86, 0.66, 0.42);   // paulownia
      vec3 red = vec3(0.62, 0.30, 0.16);     // western red cedar
      vec3 wood = mix(light, red, step(0.5, tone) * (0.55 + 0.45 * tone));
      float grain = fbm(vec2(p.x * 0.22 + plank * 7.7, w * 14.0 + p.z * 2.0));
      wood *= 0.82 + 0.34 * grain;
      // Dark glue line between planks, and a darker stringer strip down the middle.
      float seam = smoothstep(0.0, 0.07, abs(fract(w / 2.4) - 0.5) - 0.44) ;
      wood *= 1.0 - 0.25 * (1.0 - seam) * step(0.1, w);
      float stringer = 1.0 - smoothstep(0.5, 0.75, w);
      wood = mix(wood, vec3(0.30, 0.17, 0.09) * (0.85 + 0.3 * grain), stringer);
      gPatternRough = (grain - 0.5) * 0.05;
      return wood;
    }
    if (uPattern == 4) {
      // White EPS with woven carbon on the rail bands and a tail patch.
      float edge = abs(p.y) / max(uHalfWidth, 1.0);
      float railBand = smoothstep(0.80, 0.86, edge);
      float tail = 1.0 - smoothstep(0.0, 1.0, (p.x + uHalfLength) / 28.0);
      float carbon = max(railBand, tail * step(edge, 0.97));
      // 2x2 twill: diagonal bands of alternating tow direction, ~3 mm tows.
      vec2 q = vec2(p.x, p.y * 1.0 + p.z) * 3.2;
      float tw = fract((floor(q.x) + floor(q.y)) * 0.5);
      float weave = mix(0.55, 1.0, step(0.25, tw)) * (0.85 + 0.15 * vnoise(q * 3.0));
      vec3 carbonCol = vec3(0.045) * (0.6 + 0.9 * weave);
      vec3 eps = base * (0.97 + 0.06 * cell);
      gPatternRough = carbon * (weave - 0.7) * 0.15;
      return mix(eps, carbonCol, carbon);
    }
    if (uPattern == 5) {
      // Clay: uniform sculptor's clay, a whisper of tooth.
      gPatternRough = (cell - 0.5) * 0.04;
      return base * (0.98 + 0.04 * cell);
    }
    return base;
  }
`;

export const PATTERN_FRAGMENT_DECLS = NOISE;

/** Colours the diffuse from the pattern, starting from the material colour. */
export const PATTERN_FRAGMENT_COLOR = /* glsl */ `
  #include <color_fragment>
  diffuseColor.rgb = patternColor(diffuseColor.rgb);
`;

export const PATTERN_FRAGMENT_ROUGHNESS = /* glsl */ `
  #include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + gPatternRough, 0.02, 1.0);
`;

/** Integer id the shader switches on. */
export const PATTERN_ID: Record<SurfacePattern, number> = {
  foam: 0,
  stringer: 1,
  sanded: 2,
  timber: 3,
  carbon: 4,
  clay: 5,
};
