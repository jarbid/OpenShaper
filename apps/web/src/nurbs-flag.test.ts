// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { cleanFromSearch, engineFromSearch, nurbsEngineOn } from './nurbs-flag';

describe('engineFromSearch', () => {
  it('is on for ?engine=nurbs, in any case and among other parameters', () => {
    expect(engineFromSearch('?engine=nurbs')).toBe(true);
    expect(engineFromSearch('engine=nurbs')).toBe(true);
    expect(engineFromSearch('?engine=NURBS')).toBe(true);
    expect(engineFromSearch('?a=1&engine=nurbs&b=2')).toBe(true);
  });

  it('is off for everything else', () => {
    for (const s of [
      '',
      '?',
      '?engine=classic',
      '?engine=',
      '?engine',
      '?engines=nurbs',
      '?x=engine=nurbs',
      '?mode=nurbs',
    ]) {
      expect(engineFromSearch(s), s).toBe(false);
    }
  });
});

describe('nurbsEngineOn', () => {
  it('is on from either the setting or the URL, and off when neither says so', () => {
    expect(nurbsEngineOn(false, '')).toBe(false);
    expect(nurbsEngineOn(true, '')).toBe(true);
    expect(nurbsEngineOn(false, '?engine=nurbs')).toBe(true);
    expect(nurbsEngineOn(true, '?engine=nurbs')).toBe(true);
  });

  it('is never turned off by the URL: the classic editor is chosen in Settings', () => {
    expect(nurbsEngineOn(true, '?engine=classic')).toBe(true);
    expect(nurbsEngineOn(true, '?engine=off')).toBe(true);
    expect(nurbsEngineOn(false, '?engine=classic')).toBe(false);
  });
});

describe('cleanFromSearch', () => {
  it('is on for ?engine=clean alone, which turns the NURBS engine on as well', () => {
    expect(cleanFromSearch('?engine=clean')).toBe(true);
    expect(engineFromSearch('?engine=clean')).toBe(true);
    for (const s of ['', '?engine=nurbs', '?engine=', '?clean'])
      expect(cleanFromSearch(s), s).toBe(false);
  });
});
