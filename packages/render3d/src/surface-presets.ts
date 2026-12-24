// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Surface finishes as data. Each maps to a `MeshPhysicalMaterial` parameter set plus
 * the procedural pattern `SurfaceMaterial` injects into its fragment shader.
 *
 * The ids `foam`, `gloss` and `matte` predate this table and are stored in users'
 * saved view state, so they keep their meaning: `gloss` is glassed polyester, `matte`
 * the sanded finish. `timber` and `clay` are new.
 */

/** Surface material look. */
export type MaterialPreset = 'foam' | 'gloss' | 'matte' | 'timber' | 'clay' | 'matcap';

/** Which procedural pattern the fragment shader adds. */
export type SurfacePattern = 'foam' | 'stringer' | 'sanded' | 'timber' | 'clay';

export interface SurfaceSpec {
  pattern: SurfacePattern;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  ior: number;
  /**
   * How much of the environment the surface mirrors (`specularIntensity`; three ignores `envMapIntensity` for a scene-wide environment). Below 1 on every
   * finish: at full strength the rig's panels read as pure white and the board's own form
   * disappears at some angles.
   */
  reflectivity: number;
  /** Multiplies the user's board colour: glassed boards read warmer than raw foam. */
  tint: string;
  /**
   * False when the pattern fixes the surface colour itself (timber), so the
   * board-colour swatch would fight it. True blends the swatch in.
   */
  usesBoardColor: boolean;
}

/** Finishes that are lit physical materials; `matcap` is a separate, rig-independent look. */
export type PhysicalPreset = Exclude<MaterialPreset, 'matcap'>;

export const SURFACE_PRESETS: Record<PhysicalPreset, SurfaceSpec> = {
  gloss: {
    pattern: 'stringer',
    roughness: 0.14,
    metalness: 0,
    clearcoat: 0.68,
    clearcoatRoughness: 0.1,
    ior: 1.52,
    reflectivity: 0.78,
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
    reflectivity: 0.4,
    tint: '#ffffff',
    usesBoardColor: true,
  },
  matte: {
    // 400-grit wet-sanded polyurethane.
    pattern: 'sanded',
    roughness: 0.5,
    metalness: 0,
    clearcoat: 0.1,
    clearcoatRoughness: 0.4,
    ior: 1.5,
    reflectivity: 0.45,
    tint: '#ffffff',
    usesBoardColor: true,
  },
  timber: {
    pattern: 'timber',
    roughness: 0.42,
    metalness: 0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.18,
    ior: 1.5,
    reflectivity: 0.5,
    tint: '#ffffff',
    usesBoardColor: false,
  },
  clay: {
    pattern: 'clay',
    roughness: 0.7,
    metalness: 0,
    clearcoat: 0,
    clearcoatRoughness: 0.5,
    ior: 1.45,
    reflectivity: 0.4,
    tint: '#d8d2c7',
    usesBoardColor: false,
  },
};
