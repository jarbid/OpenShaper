// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Surface finishes as data. Each maps to a `MeshPhysicalMaterial` parameter set plus
 * the procedural pattern `SurfaceMaterial` injects into its fragment shader.
 *
 * The ids `foam`, `gloss` and `matte` predate this table and are stored in users'
 * saved view state, so they keep their meaning: `gloss` is glassed polyester, `matte`
 * the sanded finish. `timber`, `carbon` and `clay` are new.
 */

/** Surface material look. */
export type MaterialPreset = 'foam' | 'gloss' | 'matte' | 'timber' | 'carbon' | 'clay';

/** Which procedural pattern the fragment shader adds. */
export type SurfacePattern = 'foam' | 'stringer' | 'sanded' | 'timber' | 'carbon' | 'clay';

export interface SurfaceSpec {
  pattern: SurfacePattern;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  ior: number;
  /** Multiplies the user's board colour: glassed boards read warmer than raw foam. */
  tint: string;
  /**
   * False when the pattern fixes the surface colour itself (timber, carbon), so the
   * board-colour swatch would fight it. True blends the swatch in.
   */
  usesBoardColor: boolean;
}

export const SURFACE_PRESETS: Record<MaterialPreset, SurfaceSpec> = {
  gloss: {
    pattern: 'stringer',
    roughness: 0.08,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    ior: 1.52,
    tint: '#faf9f5',
    usesBoardColor: true,
  },
  foam: {
    pattern: 'foam',
    roughness: 0.95,
    metalness: 0,
    clearcoat: 0,
    clearcoatRoughness: 0.5,
    ior: 1.4,
    tint: '#ffffff',
    usesBoardColor: true,
  },
  matte: {
    // 400-grit wet-sanded polyurethane.
    pattern: 'sanded',
    roughness: 0.42,
    metalness: 0,
    clearcoat: 0.15,
    clearcoatRoughness: 0.35,
    ior: 1.5,
    tint: '#ffffff',
    usesBoardColor: true,
  },
  timber: {
    pattern: 'timber',
    roughness: 0.38,
    metalness: 0,
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
    ior: 1.5,
    tint: '#ffffff',
    usesBoardColor: false,
  },
  carbon: {
    pattern: 'carbon',
    roughness: 0.28,
    metalness: 0,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    ior: 1.5,
    tint: '#ffffff',
    usesBoardColor: true,
  },
  clay: {
    pattern: 'clay',
    roughness: 0.65,
    metalness: 0,
    clearcoat: 0,
    clearcoatRoughness: 0.5,
    ior: 1.45,
    tint: '#d8d2c7',
    usesBoardColor: false,
  },
};
