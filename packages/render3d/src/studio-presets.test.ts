// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { STUDIO_RIGS, backdropCss, type LightingPreset } from './studio-presets';

const PRESETS = Object.keys(STUDIO_RIGS) as LightingPreset[];

describe('studio rigs', () => {
  it('keeps the three pre-existing preset ids, which are stored in saved view state', () => {
    for (const id of ['studio', 'shaping-bay', 'neutral'] as const) {
      expect(STUDIO_RIGS[id]).toBeDefined();
    }
  });

  it('every rig has sane exposure and at least one key light and one panel', () => {
    for (const id of PRESETS) {
      const rig = STUDIO_RIGS[id];
      expect(rig.exposure, id).toBeGreaterThan(0.5);
      expect(rig.exposure, id).toBeLessThan(2);
      expect(rig.panels.length, id).toBeGreaterThan(0);
      expect(rig.direct.length, id).toBeGreaterThan(0);
      expect(rig.contactOpacity, id).toBeGreaterThan(0);
      expect(rig.contactOpacity, id).toBeLessThanOrEqual(1);
    }
  });

  it('light directions are non-zero (a zero vector normalises to NaN)', () => {
    for (const id of PRESETS) {
      for (const l of STUDIO_RIGS[id].direct) {
        expect(Math.hypot(...l.direction), id).toBeGreaterThan(0);
      }
    }
  });

  it('the shaping bay runs two long tubes parallel to the stringer, either side of it', () => {
    const tubes = STUDIO_RIGS['shaping-bay'].panels.filter(
      (p) => p.scale[0] >= 14 && p.scale[1] <= 0.5,
    );
    expect(tubes).toHaveLength(2);
    const [a, b] = tubes;
    expect(a!.position[1]).toBeCloseTo(-b!.position[1], 12); // mirrored about Y = 0
    expect(a!.position[2]).toBeGreaterThan(0); // overhead
    expect(a!.position[0]).toBe(0); // centred along the board
  });

  it('only the studio rig carries the warm key, cool rim and floor bounce of the spec', () => {
    const colors = STUDIO_RIGS.studio.panels.map((p) => p.color);
    expect(colors).toEqual(['#fff8ee', '#dce8ff', '#ffe9cc']);
    const bounce = STUDIO_RIGS.studio.panels.find((p) => p.position[2] < 0)!;
    expect(bounce.intensity).toBeCloseTo(0.35, 12);
  });

  it('the backdrop is a radial CSS gradient from each rig’s colours', () => {
    for (const id of PRESETS) {
      const css = backdropCss(id);
      expect(css).toContain('radial-gradient');
      expect(css).toContain(STUDIO_RIGS[id].backdrop.inner);
      expect(css).toContain(STUDIO_RIGS[id].backdrop.outer);
    }
  });
});
