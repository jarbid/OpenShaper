// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  FLIGHT_SECONDS,
  PRESET_DIRECTION,
  cameraGoal,
  easeInOutCubic,
  type CameraPresetId,
} from './camera-presets';

const IDS = Object.keys(PRESET_DIRECTION) as CameraPresetId[];

describe('camera presets', () => {
  it('every direction is a unit vector', () => {
    for (const id of IDS) {
      const [x, y, z] = PRESET_DIRECTION[id];
      expect(Math.hypot(x, y, z), id).toBeCloseTo(1, 12);
    }
  });

  it('the sightlines look down the stringer from opposite ends, just above the deck line', () => {
    const nose = PRESET_DIRECTION['sight-nose'];
    const tail = PRESET_DIRECTION['sight-tail'];
    expect(nose[0]).toBeGreaterThan(0.95); // eye at the nose (+x)
    expect(tail[0]).toBeLessThan(-0.95); // eye at the tail (x = 0 end)
    expect(nose[2]).toBeGreaterThan(0);
    expect(nose[2]).toBeLessThan(0.2);
    expect(tail[2]).toBeCloseTo(nose[2], 12);
  });

  it('top views take Y as up (Z is along the view); the rest keep the deck upright', () => {
    expect(cameraGoal('top').up).toEqual([0, 1, 0]);
    for (const id of ['hero', 'sight-nose', 'sight-tail', 'side', 'station'] as const) {
      expect(cameraGoal(id).up, id).toEqual([0, 0, 1]);
    }
  });

  it('no goal has an up vector along its own view direction', () => {
    for (const id of IDS) {
      const g = cameraGoal(id);
      const dot = g.direction[0] * g.up[0] + g.direction[1] * g.up[1] + g.direction[2] * g.up[2];
      expect(Math.abs(dot), id).toBeLessThan(0.999);
    }
  });

  it('the station preset targets the slice on the centred hull; others recentre', () => {
    expect(cameraGoal('station', { stationX: 130, centerX: 90 }).target).toEqual([40, 0, 0]);
    expect(cameraGoal('sight-tail', { stationX: 130, centerX: 90 }).target).toEqual([0, 0, 0]);
  });

  it('the station preset without a station falls back to the hull centre', () => {
    expect(cameraGoal('station', { stationX: null }).target).toEqual([0, 0, 0]);
    expect(cameraGoal('station', { stationX: Number.NaN }).target).toEqual([0, 0, 0]);
  });
});

describe('easeInOutCubic', () => {
  it('runs 0 → 1, monotonic, symmetric about the midpoint', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 12);
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const v = easeInOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
      expect(v + easeInOutCubic(1 - i / 100)).toBeCloseTo(1, 12);
    }
  });

  it('clamps outside [0, 1] so an overshooting clock cannot fling the camera', () => {
    expect(easeInOutCubic(-3)).toBe(0);
    expect(easeInOutCubic(7)).toBe(1);
  });

  it('a flight is short enough to read as a reframe', () => {
    expect(FLIGHT_SECONDS).toBeGreaterThan(0.2);
    expect(FLIGHT_SECONDS).toBeLessThan(1);
  });
});
