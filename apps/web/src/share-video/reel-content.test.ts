// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fmtLen, lengthUnitByKey } from '../format';
import { REEL, REEL_FRAMES, reelAngle, reelFileName, reelSpecRows } from './reel-content';

// 6'2" × 18 1/2" × 2 5/16" in cm, volume 27.4 L in cm³.
const SPECS = { length: 187.96, maxWidth: 46.99, thickness: 5.87, volume: 27_400 };

describe('reelSpecRows', () => {
  it('lists length, width, thickness, volume and fins in that order', () => {
    const rows = reelSpecRows(SPECS, lengthUnitByKey('mm'), 'thruster');
    expect(rows.map((r) => r.label)).toEqual(['LENGTH', 'WIDTH', 'THICKNESS', 'VOLUME', 'FINS']);
  });

  it('formats lengths in the editor unit, never a fixed one', () => {
    const mm = reelSpecRows(SPECS, lengthUnitByKey('mm'), 'twin');
    expect(mm[0]!.value).toBe('1879.6 mm');
    expect(mm[1]!.value).toBe('469.9 mm');
    const ftin = reelSpecRows(SPECS, lengthUnitByKey('ftin'), 'twin');
    expect(ftin[0]!.value).toBe('6\' 2"');
    expect(ftin[1]!.value).toBe(fmtLen(SPECS.maxWidth, lengthUnitByKey('ftin')));
    expect(ftin[1]!.value).toContain('1/2"');
    expect(ftin[0]!.value).not.toContain('mm');
  });

  it('always shows volume in litres', () => {
    for (const key of ['mm', 'cm', 'in', 'ftin']) {
      expect(reelSpecRows(SPECS, lengthUnitByKey(key), 'twin')[3]!.value).toBe('27.4L');
    }
  });

  it('names the fin setup the way the editor does', () => {
    expect(reelSpecRows(SPECS, lengthUnitByKey('mm'), '2+1')[4]!.value).toBe('2 + 1');
    expect(reelSpecRows(SPECS, lengthUnitByKey('mm'), 'none')[4]!.value).toBe('No fins');
  });
});

describe('reelFileName', () => {
  it('is <name>-openshaper.mp4 with the app-wide slug', () => {
    expect(reelFileName('My Twin')).toBe('my-twin-openshaper.mp4');
    expect(reelFileName('Spike Twin / 5\'10"')).toBe('spike-twin-5-10-openshaper.mp4');
  });

  it('cannot carry path separators, reserved characters or control characters', () => {
    const out = reelFileName('..\\..\\etc/pass:wd*?"<>|\u0000\n');
    expect(out).toMatch(/^[a-z0-9-]+-openshaper\.mp4$/);
  });

  it('falls back to "board" for a blank or unusable name', () => {
    expect(reelFileName('')).toBe('board-openshaper.mp4');
    expect(reelFileName('   ///***')).toBe('board-openshaper.mp4');
  });
});

describe('reelAngle', () => {
  it('rolls exactly one full turn over the clip and loops seamlessly', () => {
    expect(reelAngle(0)).toBe(0);
    expect(reelAngle(REEL_FRAMES / 2)).toBeCloseTo(Math.PI, 12);
    // The frame after the last one is the first again.
    expect(reelAngle(REEL_FRAMES)).toBeCloseTo(2 * Math.PI, 12);
    expect(reelAngle(REEL_FRAMES - 1)).toBeLessThan(2 * Math.PI);
  });

  it('spreads a custom frame count over the same single turn', () => {
    expect(reelAngle(15, 30)).toBeCloseTo(Math.PI, 12);
  });
});

describe('template geometry', () => {
  it('is 1080×1920 at 30 fps for 12 s = 360 frames', () => {
    expect([REEL.width, REEL.height, REEL.fps, REEL_FRAMES]).toEqual([1080, 1920, 30, 360]);
  });

  it('keeps the spec column and the headline inside the safe zones', () => {
    expect(REEL.specs.x + REEL.specs.width).toBeLessThanOrEqual(REEL.safe.right);
    expect(REEL.head.x + REEL.head.maxWidth).toBeLessThanOrEqual(REEL.safe.right);
    expect(REEL.head.y).toBeGreaterThanOrEqual(REEL.safe.top);
  });

  it('keeps the board column clear of the spec column', () => {
    const boardHalfWidth = 150; // a wide board rolled flat, in px
    expect(REEL.board.centreX + boardHalfWidth).toBeLessThan(REEL.specs.x);
  });

  it('fits the board between the headline and the bottom safe zone', () => {
    const top = REEL.board.centreY - REEL.board.boardPx / 2;
    const bottom = REEL.board.centreY + REEL.board.boardPx / 2;
    const headlineBottom = REEL.head.y + 2 * 100 * 1.04; // two lines at the largest size
    expect(top).toBeGreaterThanOrEqual(headlineBottom);
    expect(bottom).toBeLessThanOrEqual(REEL.safe.bottom);
  });

  it('keeps the lockup above the bottom safe zone', () => {
    expect(REEL.lockup.top + 190).toBeLessThanOrEqual(REEL.safe.bottom);
  });
});
