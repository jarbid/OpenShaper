// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  REEL,
  REEL_END_HOLD_FRAMES,
  REEL_FRAMES,
  REEL_SETTLED_AT,
  REVEAL,
  easeOut,
  reelAngle,
  reelFileName,
  reelSpecRows,
  reveal,
  rowReveal,
  typographicFtIn,
} from './reel-content';

// 7'6" × 21 1/2" × 2 11/16" in cm, volume 47.4 L in cm³ (the Funboard template).
const SPECS = { length: 228.6, maxWidth: 54.61, thickness: 6.82625, volume: 47_400 };

describe('reelSpecRows', () => {
  it('lists length, width, thickness, volume and fins in that order', () => {
    const rows = reelSpecRows(SPECS, 'twin');
    expect(rows.map((r) => r.label)).toEqual(['LENGTH', 'WIDTH', 'THICKNESS', 'VOLUME', 'FINS']);
  });

  it('is always feet and inches — the shaper’s standard — with typographic marks', () => {
    const rows = reelSpecRows(SPECS, 'twin');
    expect(rows[0]!.value).toBe('7’6″');
    expect(rows[1]!.value).toBe('21 1/2″');
    expect(rows[2]!.value).toBe('2 11/16″');
    for (const r of rows.slice(0, 3)) expect(r.value).not.toMatch(/mm|cm|[a-z]/i);
  });

  it('shows volume in litres with a space', () => {
    expect(reelSpecRows(SPECS, 'twin')[3]!.value).toBe('47.4 L');
  });

  it('names the fin setup the way the editor does', () => {
    expect(reelSpecRows(SPECS, '2+1')[4]!.value).toBe('2 + 1');
    expect(reelSpecRows(SPECS, 'none')[4]!.value).toBe('No fins');
    expect(reelSpecRows(SPECS, 'thruster')[4]!.value).toBe('Thruster');
  });
});

describe('typographicFtIn', () => {
  it('swaps straight quotes for ’ and ″ and drops the gap after the foot mark', () => {
    expect(typographicFtIn('6\' 2"')).toBe('6’2″');
    expect(typographicFtIn("7'")).toBe('7’');
    expect(typographicFtIn('2 11/16"')).toBe('2 11/16″');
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
  it('completes exactly one full turn, then holds for 0.3 s before the clip ends', () => {
    expect(REEL_END_HOLD_FRAMES).toBe(9);
    const last = REEL_FRAMES - 1;
    const landed = REEL_FRAMES - REEL_END_HOLD_FRAMES;
    expect(reelAngle(0)).toBe(0);
    expect(reelAngle(landed)).toBeCloseTo(2 * Math.PI, 12);
    expect(reelAngle(landed - 1)).toBeLessThan(2 * Math.PI);
    // Every frame from the landing to the last is the same finished pose: 9 frames = 0.3 s.
    for (let f = landed; f <= last; f++) expect(reelAngle(f)).toBeCloseTo(2 * Math.PI, 12);
    expect((last - landed + 1) / REEL.fps).toBeCloseTo(0.3, 12);
  });

  it('rolls at a steady rate until it lands', () => {
    const step = reelAngle(1) - reelAngle(0);
    expect(reelAngle(100) - reelAngle(99)).toBeCloseTo(step, 12);
  });

  it('spreads a custom frame count over the same single turn and hold', () => {
    expect(reelAngle(10, 30, 10)).toBeCloseTo(Math.PI, 12);
    expect(reelAngle(29, 30, 10)).toBeCloseTo(2 * Math.PI, 12);
  });

  it('still rolls in a clip shorter than the hold', () => {
    expect(reelAngle(0, 5)).toBe(0);
    expect(reelAngle(4, 5)).toBeCloseTo(2 * Math.PI, 12);
  });
});

describe('motion', () => {
  it('eases out from 0 to 1 and clamps outside the range', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeOut(-3)).toBe(0);
    expect(easeOut(7)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5); // fast start
  });

  it('shows nothing before an element’s start and everything after it settles', () => {
    expect(reveal(0.1, 0.5, 0.3)).toBe(0);
    expect(reveal(0.9, 0.5, 0.3)).toBe(1);
  });

  it('brings the address in first, then the name, then the rows top to bottom', () => {
    expect(REVEAL.url.start).toBeLessThan(REVEAL.head.start);
    expect(REVEAL.head.start).toBeLessThan(REVEAL.rowStart);
    const t = REVEAL.rowStart + REVEAL.rowStep * 2.5; // part-way through the third row
    expect(rowReveal(t, 0)).toBe(1);
    expect(rowReveal(t, 1)).toBe(1);
    expect(rowReveal(t, 2)).toBeGreaterThan(0);
    expect(rowReveal(t, 2)).toBeLessThan(1);
    expect(rowReveal(t, 3)).toBe(0);
    expect(rowReveal(t, 4)).toBe(0);
  });

  it('is fully in, and holds still, from REEL_SETTLED_AT on', () => {
    for (let row = 0; row < 5; row++) expect(rowReveal(REEL_SETTLED_AT, row)).toBe(1);
    expect(reveal(REEL_SETTLED_AT, REVEAL.head.start, REVEAL.head.dur)).toBe(1);
    expect(REEL_SETTLED_AT).toBeLessThan(2.5); // the intro is quick; the rest is the roll
  });
});

describe('template geometry', () => {
  it('is 1080×1920 at 30 fps for 12 s = 360 frames', () => {
    expect([REEL.width, REEL.height, REEL.fps, REEL_FRAMES]).toEqual([1080, 1920, 30, 360]);
  });

  it('keeps the board column on the right, clear of the text column', () => {
    const boardHalfWidth = 160; // a wide board rolled flat, in px
    expect(REEL.board.centreX - boardHalfWidth).toBeGreaterThan(
      REEL.text.x + REEL.text.nameMaxWidth - 40,
    );
    expect(REEL.board.centreX + boardHalfWidth).toBeLessThanOrEqual(1080 - 160);
  });

  it('keeps the board and the last spec row above the bottom safe zone (platform UI)', () => {
    const bottom = REEL.board.centreY + REEL.board.boardPx / 2;
    const lastRow = REEL.text.rowsTop + REEL.text.rowPitch * 4 + 70;
    expect(bottom).toBeLessThanOrEqual(1920 - 400);
    expect(lastRow).toBeLessThanOrEqual(1920 - 400);
  });

  it('puts the name below the top safe zone', () => {
    expect(REEL.text.kickerY).toBeGreaterThanOrEqual(220);
  });
});
