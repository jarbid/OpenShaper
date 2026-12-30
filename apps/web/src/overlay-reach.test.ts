import { describe, expect, it } from 'vitest';
import {
  overlayOffscreenMessage,
  overlayShowsIn,
  overlayWhere,
  panesOnScreen,
} from './overlay-reach';

const split = { top: 'outline', bottom: '3d' } as const;

describe('panesOnScreen', () => {
  it('lists all four panes for quad', () => {
    expect(panesOnScreen('quad', split)).toEqual(['outline', 'rocker', 'crossSection', '3d']);
  });
  it('lists the two halves for split', () => {
    expect(panesOnScreen('split', split)).toEqual(['outline', '3d']);
  });
  it('lists the one pane for a single view', () => {
    expect(panesOnScreen('3d', split)).toEqual(['3d']);
  });
});

describe('overlayShowsIn', () => {
  it('finds no 2D overlay in the 3D view', () => {
    for (const key of ['grid', 'comb', 'com', 'dist', 'tunni'] as const) {
      expect(overlayShowsIn(key, ['3d'])).toBe(false);
    }
  });
  it('shows center of mass and volume distribution on the length views only', () => {
    expect(overlayShowsIn('com', ['crossSection'])).toBe(false);
    expect(overlayShowsIn('dist', ['crossSection'])).toBe(false);
    expect(overlayShowsIn('com', ['rocker'])).toBe(true);
  });
  it('shows grid and comb in every 2D view', () => {
    expect(overlayShowsIn('grid', ['crossSection'])).toBe(true);
    expect(overlayShowsIn('comb', ['outline', '3d'])).toBe(true);
  });
});

describe('messages', () => {
  it('names where each overlay shows', () => {
    expect(overlayWhere('com')).toBe('the Outline and Rocker views');
    expect(overlayWhere('grid')).toMatch(/2D views/);
    expect(overlayOffscreenMessage('com')).toBe(
      'Center of mass is on. It shows in the Outline and Rocker views.',
    );
  });
});
