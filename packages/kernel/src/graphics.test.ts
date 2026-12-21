import { describe, expect, it } from 'vitest';
import { DEFAULT_GRAPHICS, MAX_DECALS, isDefaultGraphics, sanitizeGraphics } from './graphics';

describe('sanitizeGraphics', () => {
  it('returns defaults for junk and clamps / drops bad entries', () => {
    expect(sanitizeGraphics(null)).toEqual(DEFAULT_GRAPHICS);
    const g = sanitizeGraphics({
      enabled: true,
      opacity: 400,
      deck: { enabled: true, color: 'red' },
      stripes: [{ side: 'sideways', inset: -5, width: 1e9, color: '#12ab34' }, 7, null],
      decals: Array.from({ length: MAX_DECALS + 10 }, () => ({ shape: 'circle', size: 0 })),
    });
    expect(g.enabled).toBe(true);
    expect(g.opacity).toBe(100);
    expect(g.deck).toEqual({ enabled: true, color: DEFAULT_GRAPHICS.deck.color });
    expect(g.stripes).toHaveLength(1);
    expect(g.stripes[0]).toMatchObject({ side: 'deck', inset: 0, width: 30, color: '#12ab34' });
    expect(g.decals).toHaveLength(MAX_DECALS);
    expect(g.decals[0]!.size).toBe(0.5);
  });

  it('knows an empty design from an edited one', () => {
    expect(isDefaultGraphics(sanitizeGraphics(undefined))).toBe(true);
    expect(isDefaultGraphics(sanitizeGraphics({ stripes: [{ inset: 2 }] }))).toBe(false);
  });
});
