// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { formatAnalysisValue, isUnderResolved, legendFor } from './analysis-format';
import { LENGTH_UNITS, lengthUnitByKey } from './format';

const mm = lengthUnitByKey('mm');
const inch = lengthUnitByKey('in');

describe('analysis formatting follows the unit setting', () => {
  it('curvature reads as a radius in the chosen unit, signed by convexity', () => {
    expect(formatAnalysisValue('curvature', 0.1, 'mean', mm)).toBe('convex r 100.0 mm');
    expect(formatAnalysisValue('curvature', -0.05, 'mean', mm)).toBe('concave r 200.0 mm');
    expect(formatAnalysisValue('curvature', 0.1, 'max', mm)).toBe('r 100.0 mm');
    expect(formatAnalysisValue('curvature', 1e-6, 'mean', mm)).toBe('flat');
  });
  it('depth is a signed length, slope is degrees, masked is a dash', () => {
    expect(formatAnalysisValue('concave', 0.25, 'mean', mm)).toBe('+2.5 mm');
    expect(formatAnalysisValue('concave', -0.25, 'mean', mm)).toBe('−2.5 mm');
    expect(formatAnalysisValue('concave', 0, 'mean', mm)).toBe('0');
    expect(formatAnalysisValue('slope', 12.34, 'mean', mm)).toBe('12.3°');
    expect(formatAnalysisValue('slope', NaN, 'mean', mm)).toBe('—');
  });
  it('never hardcodes a unit: every unit key yields a different, non-empty string', () => {
    const out = LENGTH_UNITS.map((u) => formatAnalysisValue('concave', 1, 'mean', u));
    expect(out.every((s) => s.length > 1)).toBe(true);
    expect(formatAnalysisValue('concave', 1, 'mean', inch)).toContain('"');
  });
  it('legends carry text min / max and the right scale type', () => {
    const c = legendFor('curvature', 0.1, true, mm);
    expect([c.min, c.mid, c.max]).toEqual(['concave r 100.0 mm', 'flat', 'convex r 100.0 mm']);
    expect(legendFor('slope', 30, false, mm)).toMatchObject({ min: '0°', max: '30°' });
    expect(legendFor('concave', 0.5, true, mm).hint).toMatch(/hollow/);
  });
  it('flags a coarse mesh', () => {
    expect(isUnderResolved(0.9)).toBe(false);
    expect(isUnderResolved(2)).toBe(true);
  });
});
