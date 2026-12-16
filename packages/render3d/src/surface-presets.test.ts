// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  PATTERN_FRAGMENT_COLOR,
  PATTERN_FRAGMENT_DECLS,
  PATTERN_FRAGMENT_ROUGHNESS,
  PATTERN_ID,
} from './surface-patterns';
import { SURFACE_PRESETS, type MaterialPreset } from './surface-presets';

const IDS = Object.keys(SURFACE_PRESETS) as Exclude<MaterialPreset, 'matcap'>[];

describe('surface presets', () => {
  it('keeps the pre-existing ids, which are stored in saved view state', () => {
    for (const id of ['foam', 'gloss', 'matte'] as const) expect(SURFACE_PRESETS[id]).toBeDefined();
  });

  it('every parameter is in range for a physical material', () => {
    for (const id of IDS) {
      const s = SURFACE_PRESETS[id];
      for (const v of [s.roughness, s.metalness, s.clearcoat, s.clearcoatRoughness]) {
        expect(v, id).toBeGreaterThanOrEqual(0);
        expect(v, id).toBeLessThanOrEqual(1);
      }
      expect(s.ior, id).toBeGreaterThanOrEqual(1);
      expect(s.ior, id).toBeLessThanOrEqual(2.333);
      expect(s.tint, id).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('gloss is still the glossiest finish, but toned down from a mirror', () => {
    const { gloss, matte } = SURFACE_PRESETS;
    expect(gloss.roughness).toBeLessThan(matte.roughness);
    expect(gloss.clearcoat).toBeGreaterThan(matte.clearcoat);
    // Full-strength clearcoat and mirror roughness washed the hull out to pure white.
    expect(gloss.clearcoat).toBeLessThanOrEqual(0.7);
    expect(gloss.roughness).toBeGreaterThanOrEqual(0.12);
  });

  it('no finish mirrors the environment at full strength', () => {
    for (const id of IDS) {
      expect(SURFACE_PRESETS[id].reflectivity, id).toBeGreaterThan(0);
      expect(SURFACE_PRESETS[id].reflectivity, id).toBeLessThan(1);
    }
  });

  it('timber is the satin-varnished finish; clay is the neutral stone', () => {
    expect(SURFACE_PRESETS.timber.clearcoat).toBeGreaterThan(SURFACE_PRESETS.matte.clearcoat);
    expect(SURFACE_PRESETS.clay).toMatchObject({ tint: '#d8d2c7' });
    expect(SURFACE_PRESETS.clay.roughness).toBeGreaterThan(0.6);
  });

  it('finishes that fix their own colour ignore the board swatch', () => {
    expect(SURFACE_PRESETS.timber.usesBoardColor).toBe(false);
    expect(SURFACE_PRESETS.clay.usesBoardColor).toBe(false);
    expect(SURFACE_PRESETS.gloss.usesBoardColor).toBe(true);
  });
});

describe('surface patterns', () => {
  it('every finish has a distinct shader pattern id', () => {
    const ids = IDS.map((id) => PATTERN_ID[SURFACE_PRESETS[id].pattern]);
    expect(new Set(ids).size).toBe(IDS.length);
  });

  it('each pattern id has a branch in the shader', () => {
    for (const id of IDS) {
      const n = PATTERN_ID[SURFACE_PRESETS[id].pattern];
      expect(PATTERN_FRAGMENT_DECLS, id).toContain(`uPattern == ${n}`);
    }
  });

  it('the injected chunks keep three’s own includes, so lighting still applies', () => {
    expect(PATTERN_FRAGMENT_COLOR).toContain('#include <color_fragment>');
    expect(PATTERN_FRAGMENT_ROUGHNESS).toContain('#include <roughnessmap_fragment>');
  });
});
