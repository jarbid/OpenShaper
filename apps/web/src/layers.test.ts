import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYERS, sanitizeLayers } from './layers';

describe('sanitizeLayers', () => {
  it('returns the defaults for junk', () => {
    expect(sanitizeLayers(null)).toEqual(DEFAULT_LAYERS);
    expect(sanitizeLayers('x')).toEqual(DEFAULT_LAYERS);
    expect(sanitizeLayers({ editing: 'nope', ghost: 3 })).toEqual(DEFAULT_LAYERS);
  });
  it('keeps valid fields', () => {
    expect(sanitizeLayers({ editing: 'locked', ghost: false, rails: true })).toEqual({
      ...DEFAULT_LAYERS,
      editing: 'locked',
      ghost: false,
      rails: true,
    });
  });
});
