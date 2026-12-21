import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRAPHICS,
  MAX_DECALS,
  MAX_IMAGE_CHARS,
  MAX_IMAGE_DECALS,
  MAX_PINLINE_POINTS,
  isDefaultGraphics,
  makeDecal,
  makeStripe,
  sanitizeGraphics,
  withoutImages,
} from './graphics';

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

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('image decals', () => {
  it('keeps a valid inline raster image and clamps its opacity', () => {
    const g = sanitizeGraphics({ decals: [{ shape: 'image', image: PNG, opacity: 400 }] });
    expect(g.decals).toHaveLength(1);
    expect(g.decals[0]).toMatchObject({ shape: 'image', image: PNG, opacity: 100, flipX: false });
  });
  it('drops an image decal whose source is not an inline raster data URL', () => {
    for (const image of [
      'https://example.com/a.png',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:text/html;base64,PGI+',
      'javascript:alert(1)',
      '',
      7,
    ]) {
      expect(sanitizeGraphics({ decals: [{ shape: 'image', image }] }).decals).toEqual([]);
    }
  });
  it('drops an oversized image and limits how many are kept', () => {
    const huge = 'data:image/png;base64,' + 'A'.repeat(MAX_IMAGE_CHARS);
    expect(sanitizeGraphics({ decals: [{ shape: 'image', image: huge }] }).decals).toEqual([]);
    const many = Array.from({ length: MAX_IMAGE_DECALS + 3 }, () => ({
      shape: 'image',
      image: PNG,
    }));
    expect(sanitizeGraphics({ decals: many }).decals).toHaveLength(MAX_IMAGE_DECALS);
  });
  it('never carries an image on a non-image decal', () => {
    const g = sanitizeGraphics({ decals: [{ shape: 'circle', image: PNG }] });
    expect(g.decals[0]!.image).toBe('');
  });
  it('withoutImages removes image decals and leaves other designs untouched', () => {
    const g = sanitizeGraphics({
      decals: [{ shape: 'image', image: PNG }, { shape: 'circle' }],
    });
    expect(withoutImages(g).decals.map((d) => d.shape)).toEqual(['circle']);
    const plain = sanitizeGraphics({ decals: [{ shape: 'circle' }] });
    expect(withoutImages(plain)).toBe(plain);
  });
});

describe('stripe guides', () => {
  it('defaults an old stripe to the rail apex with no hand-drawn points', () => {
    const g = sanitizeGraphics({ stripes: [{ inset: 2, width: 1, color: '#112233' }] });
    expect(g.stripes[0]).toMatchObject({
      guide: 'apex',
      points: [],
      mirror: false,
      opacity: 100,
    });
  });
  it('keeps an outline border', () => {
    const g = sanitizeGraphics({ stripes: [{ guide: 'outline', inset: 2 }] });
    expect(g.stripes[0]!.guide).toBe('outline');
  });
  it('keeps and bounds a hand-drawn line, and drops one that cannot be drawn', () => {
    const pts = Array.from({ length: MAX_PINLINE_POINTS + 50 }, (_, i) => ({ x: i, y: 1 }));
    const g = sanitizeGraphics({
      stripes: [
        { guide: 'custom', points: pts, mirror: true },
        { guide: 'custom', points: [{ x: 1, y: 1 }] },
        { guide: 'custom', points: [{ x: 'a', y: 1 }, { x: 2, y: NaN }, null] },
      ],
    });
    expect(g.stripes).toHaveLength(1);
    expect(g.stripes[0]!.points).toHaveLength(MAX_PINLINE_POINTS);
    expect(g.stripes[0]!.mirror).toBe(true);
  });
  it('only a hand-drawn line can mirror', () => {
    expect(
      sanitizeGraphics({ stripes: [{ guide: 'apex', mirror: true }] }).stripes[0]!.mirror,
    ).toBe(false);
  });
});

describe('rail width and round trip', () => {
  it('clamps the rail width', () => {
    expect(sanitizeGraphics({ railWidth: 9 }).railWidth).toBe(0.85);
    expect(sanitizeGraphics({ railWidth: -1 }).railWidth).toBe(0.05);
    expect(sanitizeGraphics({}).railWidth).toBe(DEFAULT_GRAPHICS.railWidth);
  });
  it('sanitizing a sanitized design changes nothing', () => {
    const g = sanitizeGraphics({
      enabled: true,
      railWidth: 0.5,
      stripes: [
        makeStripe({ id: 'a', guide: 'outline' }),
        makeStripe({
          id: 'b',
          guide: 'custom',
          points: [
            { x: 1, y: 2 },
            { x: 3, y: 4 },
          ],
        }),
      ],
      decals: [makeDecal({ id: 'x', shape: 'image', image: PNG, flipX: true, opacity: 40 })],
    });
    expect(sanitizeGraphics(JSON.parse(JSON.stringify(g)))).toEqual(g);
  });
});
