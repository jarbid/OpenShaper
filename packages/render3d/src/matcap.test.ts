// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { matcapShade } from './matcap';

describe('matcapShade', () => {
  it('stays in [0, 1] everywhere on the image, including outside the sphere', () => {
    for (let j = 0; j <= 20; j++) {
      for (let i = 0; i <= 20; i++) {
        const g = matcapShade(i / 20, j / 20);
        expect(g).toBeGreaterThanOrEqual(0);
        expect(g).toBeLessThanOrEqual(1);
      }
    }
  });

  it('is lit from the upper left: that side is brighter than the lower right', () => {
    expect(matcapShade(0.35, 0.35)).toBeGreaterThan(matcapShade(0.7, 0.7));
  });

  it('never goes black, and never clips to white, so form always reads', () => {
    let min = 1;
    let max = 0;
    for (let j = 0; j < 64; j++) {
      for (let i = 0; i < 64; i++) {
        const g = matcapShade(i / 63, j / 63);
        min = Math.min(min, g);
        max = Math.max(max, g);
      }
    }
    expect(min).toBeGreaterThan(0.15);
    expect(max).toBeLessThan(0.99);
  });
});
