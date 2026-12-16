// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  PATTERN_FRAGMENT_COLOR,
  PATTERN_FRAGMENT_DECLS,
  PATTERN_FRAGMENT_ROUGHNESS,
  PATTERN_ID,
} from './surface-patterns';
import { SURFACE_PRESETS, type MaterialPreset } from './surface-presets';

const IDS = Object.keys(SURFACE_PRESETS) as MaterialPreset[];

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

  it('gloss is the high-polish hero, sanded is rougher with a thin coat, per spec', () => {
    const { gloss, matte } = SURFACE_PRESETS;
    expect(gloss).toMatchObject({
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      ior: 1.52,
    });
    expect(matte).toMatchObject({ roughness: 0.42, clearcoat: 0.15, clearcoatRoughness: 0.35 });
    expect(gloss.roughness).toBeLessThan(matte.roughness);
  });

  it('timber and carbon carry their spec clearcoats; clay is the neutral stone', () => {
    expect(SURFACE_PRESETS.timber).toMatchObject({ clearcoat: 0.75, clearcoatRoughness: 0.14 });
    expect(SURFACE_PRESETS.carbon).toMatchObject({ roughness: 0.28, clearcoat: 0.85 });
    expect(SURFACE_PRESETS.clay).toMatchObject({ roughness: 0.65, tint: '#d8d2c7' });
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
