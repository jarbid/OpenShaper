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

export const PATTERN_VERTEX_DECLS = /* glsl */ `varying vec3 vObj;
varying vec3 vObjN;`;
export const PATTERN_VERTEX_SET = /* glsl */ `vObj = position;
vObjN = normal;`;

const NOISE = /* glsl */ `
  varying vec3 vObj;
  varying vec3 vObjN;
  uniform int uPattern; // 0 foam, 1 stringer, 2 sanded, 3 timber, 5 clay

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
      // Hollow wooden surfboard (HWS), paulownia. The deck and bottom skins are projected
      // from above and below (X-Y) and read as 150 mm planks running the board's
      // length; the rails are projected from the side (X-Z) and read as one plank.
      vec3 n = normalize(vObjN);
      float skin = smoothstep(0.45, 0.75, abs(n.z)); // 1 = deck or bottom, 0 = rail
      vec3 paulownia = vec3(0.86, 0.72, 0.50);

      // Skins: planks centred on the stringer line, each a little different in tone,
      // with end joints every ~1.2 m at a per-plank offset.
      float plankW = 15.0;
      float u = (p.y + plankW * 0.5) / plankW;
      float plank = floor(u);
      float edge = min(fract(u), 1.0 - fract(u));
      float jointAt = hash21(vec2(plank, 7.0)) * 120.0;
      float jointU = (p.x + jointAt) / 120.0;
      float seg = floor(jointU);
      float tone = hash21(vec2(plank, seg));
      float streak = fbm(vec2(p.x * 0.12 + plank * 5.3, p.y * 5.0));
      float fine = vnoise(vec2(p.x * 0.5, p.y * 38.0));
      vec3 skinCol = paulownia * (0.90 + 0.18 * tone) * (0.88 + 0.24 * streak) * (0.95 + 0.10 * fine);
      float plankSeam = 1.0 - smoothstep(0.0, 0.012, edge);
      float jointSeam = 1.0 - smoothstep(0.0, 0.004, min(fract(jointU), 1.0 - fract(jointU)));
      skinCol *= 1.0 - 0.32 * plankSeam - 0.18 * jointSeam;

      // Rails: one plank, grain along X, no seams.
      float streakR = fbm(vec2(p.x * 0.12 + 41.0, p.z * 5.0));
      float fineR = vnoise(vec2(p.x * 0.5, p.z * 38.0));
      vec3 railCol = paulownia * (0.94 + 0.08 * hash21(vec2(99.0, 1.0))) * (0.88 + 0.24 * streakR) * (0.95 + 0.10 * fineR);

      // A faint line where the 6 mm skin meets the rail strip.
      float skinEdge = 1.0 - smoothstep(0.0, 0.06, abs(abs(n.z) - 0.6));
      vec3 wood = mix(railCol, skinCol, skin) * (1.0 - 0.14 * skinEdge);
      gPatternRough = (mix(streakR, streak, skin) - 0.5) * 0.05;
      return wood;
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
  clay: 5,
};
