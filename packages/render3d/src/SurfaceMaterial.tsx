// SPDX-License-Identifier: GPL-3.0-or-later
import { useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo } from 'react';
import { Color, DoubleSide, MeshPhysicalMaterial } from 'three';
import {
  PATTERN_FRAGMENT_COLOR,
  PATTERN_FRAGMENT_DECLS,
  PATTERN_FRAGMENT_ROUGHNESS,
  PATTERN_ID,
  PATTERN_VERTEX_DECLS,
  PATTERN_VERTEX_SET,
} from './surface-patterns';
import { SURFACE_PRESETS, type PhysicalPreset } from './surface-presets';

/** The material colour for a finish: the board swatch × tint, or the finish's own colour. */
export const surfaceColor = (preset: PhysicalPreset, boardColor: string): Color => {
  const spec = SURFACE_PRESETS[preset];
  const c = new Color(spec.tint);
  return spec.usesBoardColor ? c.multiply(new Color(boardColor)) : c;
};

/**
 * The board's finish: a `MeshPhysicalMaterial` with a procedural pattern (stringer,
 * foam grain, sanding, timber, carbon weave) injected into its shader. One program
 * serves every finish — the pattern is a uniform — so switching finishes never
 * recompiles.

 */
export function SurfaceMaterial({
  preset,
  color,
  wireframe,
}: {
  preset: PhysicalPreset;
  color: string;
  wireframe: boolean;
}) {
  const invalidate = useThree((s) => s.invalidate);

  const uniforms = useMemo(
    () => ({
      uPattern: { value: 0 },
    }),
    [],
  );

  const material = useMemo(() => {
    const m = new MeshPhysicalMaterial({ side: DoubleSide });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${PATTERN_VERTEX_DECLS}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PATTERN_VERTEX_SET}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${PATTERN_FRAGMENT_DECLS}`)
        .replace('#include <color_fragment>', PATTERN_FRAGMENT_COLOR)
        .replace('#include <roughnessmap_fragment>', PATTERN_FRAGMENT_ROUGHNESS);
    };
    m.customProgramCacheKey = () => 'openshaper-surface';
    return m;
  }, [uniforms]);
  useLayoutEffect(() => () => material.dispose(), [material]);

  useLayoutEffect(() => {
    const spec = SURFACE_PRESETS[preset];
    material.color.copy(surfaceColor(preset, color));
    material.roughness = spec.roughness;
    material.metalness = spec.metalness;
    material.clearcoat = spec.clearcoat;
    material.clearcoatRoughness = spec.clearcoatRoughness;
    material.ior = spec.ior;
    material.specularIntensity = spec.reflectivity;
    material.wireframe = wireframe;
    uniforms.uPattern.value = PATTERN_ID[spec.pattern];
    material.needsUpdate = false;
    invalidate();
  }, [material, uniforms, preset, color, wireframe, invalidate]);

  return <primitive object={material} attach="material" />;
}
