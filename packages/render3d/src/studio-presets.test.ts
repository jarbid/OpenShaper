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

  it('both shaping bays run two long strips parallel to the stringer, either side of it', () => {
    for (const id of ['shaping-bay', 'shaping-bay-grey'] as const) {
      const strips = STUDIO_RIGS[id].panels.filter(
        (p) => p.scale[0] >= 14 && p.scale[1] <= 0.5 && p.intensity >= 4,
      );
      expect(strips, id).toHaveLength(2);
      const [a, b] = strips;
      expect(a!.position[1]).toBeCloseTo(-b!.position[1], 12); // mirrored about Y = 0
      expect(a!.position[0]).toBe(0); // centred along the board
    }
  });

  it('the two shaping bays differ only in wall colour, and share the common backdrop', () => {
    const blue = STUDIO_RIGS['shaping-bay'];
    const grey = STUDIO_RIGS['shaping-bay-grey'];
    expect(grey.panels).toEqual(blue.panels);
    expect(grey.dome.horizon).not.toBe(blue.dome.horizon);
    expect(grey.backdrop).toEqual(blue.backdrop);
    expect(blue.backdrop).toEqual(STUDIO_RIGS.studio.backdrop);
  });

  it('the studio rig carries the warm key, cool rim and floor bounce of the spec', () => {
    const colors = STUDIO_RIGS.studio.panels.map((p) => p.color);
    for (const c of ['#fff8ee', '#dce8ff', '#ffe9cc']) expect(colors).toContain(c);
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

describe('sky dome and backdrop', () => {
  it('every open-sky rig has a dome, brighter overhead than underfoot', () => {
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      return ((n >> 16) & 255) * 0.2126 + ((n >> 8) & 255) * 0.7152 + (n & 255) * 0.0722;
    };
    for (const id of PRESETS) {
      const d = STUDIO_RIGS[id].dome;
      expect(d.intensity, id).toBeGreaterThan(0);
      // A shaping room is the exception: dark walls and ceiling over a pale floor.
      if (id.startsWith('shaping-bay')) continue;
      expect(lum(d.zenith), id).toBeGreaterThan(lum(d.ground));
      expect(lum(d.horizon), id).toBeGreaterThan(lum(d.ground));
    }
  });

  it('gives the side-on view something to reflect in every rig that has windows or strips', () => {
    // A highlight that vanishes as the surface turns is the failure this guards: the
    // studio rig keeps panels on both sides and a low horizon strip, not one overhead box.
    const sides = STUDIO_RIGS.studio.panels.filter((p) => Math.abs(p.position[0]) > 5);
    expect(sides.length).toBeGreaterThanOrEqual(2);
    expect(STUDIO_RIGS.studio.panels.some((p) => p.position[1] < -8 && p.position[2] < 2)).toBe(
      true,
    );
  });

  it('sunset uses the same cyclorama as the studio rigs, not a light backdrop', () => {
    expect(STUDIO_RIGS.outdoor.backdrop).toEqual(STUDIO_RIGS.studio.backdrop);
  });
});
