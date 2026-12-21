// SPDX-License-Identifier: GPL-3.0-or-later
import {
  CanvasTexture,
  Color,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { Rect } from './graphics-geometry';
import type { GraphicsSettings } from '@openshaper/kernel';

const VERT = /* glsl */ `
  uniform vec3 uCentre;
  varying vec3 vBoard;
  varying vec3 vObjNormal;
  varying vec3 vViewNormal;
  void main() {
    vBoard = position + uCentre;          // board cm (geometry is centred on the hull)
    vObjNormal = normal;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uDeckTex;
  uniform sampler2D uBottomTex;
  uniform vec2 uMin;
  uniform vec2 uSize;
  uniform vec4 uDeck;      // rgb + enabled
  uniform vec4 uBottom;
  uniform vec4 uRails;
  uniform float uOpacity;
  uniform float uRailWidth;
  varying vec3 vBoard;
  varying vec3 vObjNormal;
  varying vec3 vViewNormal;
  void main() {
    vec2 uv = (vBoard.xy - uMin) / uSize;
    vec2 uvDeck = vec2(uv.x, 1.0 - uv.y);   // +y is up when looking down at the deck
    float nz = normalize(vObjNormal).z;
    // Rails are where the surface turns edge-on to the plan; deck/bottom either side.
    float rail = 1.0 - smoothstep(uRailWidth, uRailWidth + 0.25, abs(nz));
    bool deckSide = nz >= 0.0;
    vec4 tex = deckSide ? texture2D(uDeckTex, uvDeck) : texture2D(uBottomTex, uv);
    vec4 zone = deckSide ? uDeck : uBottom;
    // Zone colour first (alpha = enabled), the painted stripes and decals over it.
    vec4 base = vec4(zone.rgb, zone.a);
    vec4 railBase = vec4(uRails.rgb, uRails.a);
    base = mix(base, railBase, rail);
    tex.a *= (1.0 - rail);                 // stripes and decals do not smear around the rail
    vec3 col = mix(base.rgb, tex.rgb, tex.a);
    float a = max(base.a, tex.a);
    // A little light so the design reads as lying on a curved board.
    vec3 N = normalize(vViewNormal);
    vec3 L = normalize(vec3(-0.3, 0.5, 0.8));
    float diff = 0.5 + 0.5 * max(dot(N, L), 0.0);
    float spec = 0.18 * pow(max(dot(reflect(-L, N), vec3(0.0, 0.0, 1.0)), 0.0), 40.0);
    gl_FragColor = vec4(col * diff + spec, a * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const blank = (): CanvasTexture => {
  const t = new CanvasTexture(
    typeof document !== 'undefined' ? document.createElement('canvas') : (undefined as never),
  );
  t.flipY = false;
  t.colorSpace = SRGBColorSpace;
  return t;
};

/** One material for the life of the hull: edits change uniforms and textures, never the mesh. */
export function createGraphicsMaterial(): ShaderMaterial {
  const m = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uDeckTex: { value: blank() },
      uBottomTex: { value: blank() },
      uCentre: { value: new Vector3() },
      uMin: { value: new Vector2() },
      uSize: { value: new Vector2(1, 1) },
      uDeck: { value: new Vector4() },
      uBottom: { value: new Vector4() },
      uRails: { value: new Vector4() },
      uOpacity: { value: 1 },
      uRailWidth: { value: 0.35 },
    },
  });
  return m;
}

const zoneUniform = (target: Vector4, z: { enabled: boolean; color: string }) => {
  const c = new Color(z.color);
  target.set(c.r, c.g, c.b, z.enabled ? 1 : 0);
};

/** Zones, opacity and placement (cheap; no repaint). */
export function applyGraphicsZones(
  m: ShaderMaterial,
  s: GraphicsSettings,
  rect: Rect,
  centre: readonly [number, number, number],
): void {
  const u = m.uniforms;
  zoneUniform(u.uDeck!.value as Vector4, s.deck);
  zoneUniform(u.uBottom!.value as Vector4, s.bottom);
  zoneUniform(u.uRails!.value as Vector4, s.rails);
  u.uOpacity!.value = s.opacity / 100;
  u.uRailWidth!.value = s.railWidth;
  (u.uCentre!.value as Vector3).set(centre[0], centre[1], centre[2]);
  (u.uMin!.value as Vector2).set(rect.minX, rect.minY);
  (u.uSize!.value as Vector2).set(rect.maxX - rect.minX, rect.maxY - rect.minY);
}

/** Replace the painted textures (the repaint after a stripe/decal/board edit). */
export function setGraphicsTextures(
  m: ShaderMaterial,
  deck: HTMLCanvasElement,
  bottom: HTMLCanvasElement,
): void {
  for (const [key, canvas] of [
    ['uDeckTex', deck],
    ['uBottomTex', bottom],
  ] as const) {
    const old = m.uniforms[key]!.value as CanvasTexture;
    old.dispose();
    const t = new CanvasTexture(canvas);
    t.flipY = false;
    t.colorSpace = SRGBColorSpace;
    t.needsUpdate = true;
    m.uniforms[key]!.value = t;
  }
  m.uniformsNeedUpdate = true;
}
