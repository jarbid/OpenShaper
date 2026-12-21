import { describe, expect, it } from 'vitest';
import {
  BLEND_MODES,
  DEFAULT_GRAPHICS,
  MAX_DECALS,
  MAX_IMAGE_CHARS,
  MAX_IMAGE_DECALS,
  MAX_LAYERS,
  MAX_PINLINE_POINTS,
  MAX_STRIPES,
  isDecal,
  isDefaultGraphics,
  isStripe,
  makeDecal,
  makeStripe,
  sanitizeGraphics,
  withoutImages,
  type Layer,
} from './graphics';
import { duplicateLayer, moveLayer } from './graphics-layers';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const ids = (ls: readonly Layer[]) => ls.map((l) => l.id);

describe('sanitizeGraphics', () => {
  it('returns defaults for junk and clamps / drops bad entries', () => {
    expect(sanitizeGraphics(null)).toEqual(DEFAULT_GRAPHICS);
    const g = sanitizeGraphics({
      enabled: true,
      opacity: 400,
      deck: { enabled: true, color: 'red' },
      layers: [
        { kind: 'stripe', side: 'sideways', inset: -5, width: 1e9, color: '#12ab34' },
        7,
        null,
        { kind: 'nonsense' },
        ...Array.from({ length: MAX_DECALS + 10 }, () => ({
          kind: 'decal',
          shape: 'circle',
          size: 0,
        })),
      ],
    });
    expect(g.enabled).toBe(true);
    expect(g.opacity).toBe(100);
    expect(g.deck).toEqual({ enabled: true, color: DEFAULT_GRAPHICS.deck.color });
    const stripes = g.layers.filter(isStripe);
    const decals = g.layers.filter(isDecal);
    expect(stripes).toHaveLength(1);
    expect(stripes[0]).toMatchObject({ side: 'deck', inset: 0, width: 30, color: '#12ab34' });
    expect(decals).toHaveLength(MAX_DECALS);
    expect(decals[0]!.size).toBe(0.5);
  });

  it('knows an empty design from an edited one', () => {
    expect(isDefaultGraphics(sanitizeGraphics(undefined))).toBe(true);
    expect(isDefaultGraphics(sanitizeGraphics({ layers: [{ kind: 'stripe', inset: 2 }] }))).toBe(
      false,
    );
  });
});

describe('legacy designs (before the layer stack)', () => {
  it('become layers: stripes first, then decals, as they used to be painted', () => {
    const g = sanitizeGraphics({
      enabled: true,
      stripes: [
        { id: 's1', inset: 2, width: 1, color: '#112233' },
        { id: 's2', guide: 'outline' },
      ],
      decals: [
        { id: 'd1', shape: 'circle' },
        { id: 'd2', shape: 'text', text: 'hi' },
      ],
    });
    expect(ids(g.layers)).toEqual(['s1', 's2', 'd1', 'd2']);
    expect(g.layers.map((l) => l.kind)).toEqual(['stripe', 'stripe', 'decal', 'decal']);
    // Every new field takes the value that reproduces the old look.
    for (const l of g.layers) {
      expect(l).toMatchObject({ visible: true, locked: false, blend: 'source-over', name: '' });
    }
    expect(g.layers[0]).toMatchObject({ color: '#112233', inset: 2, width: 1 });
  });

  it('keep their own opacity', () => {
    const g = sanitizeGraphics({ stripes: [{ opacity: 40 }], decals: [{ opacity: 25 }] });
    expect(g.layers.map((l) => l.opacity)).toEqual([40, 25]);
  });

  it('are ignored once the file has layers', () => {
    const g = sanitizeGraphics({
      layers: [{ kind: 'decal', id: 'x' }],
      stripes: [{ id: 'old' }],
      decals: [{ id: 'old2' }],
    });
    expect(ids(g.layers)).toEqual(['x']);
  });
});

describe('layer fields', () => {
  it('validates blend, visibility, lock and name', () => {
    const g = sanitizeGraphics({
      layers: [
        { kind: 'stripe', blend: 'multiply', visible: false, locked: true, name: 'Rail line' },
        { kind: 'stripe', blend: 'colour-burn', visible: 'no', locked: 1, name: 5 },
        { kind: 'decal', name: 'x'.repeat(100) },
      ],
    });
    expect(g.layers[0]).toMatchObject({
      blend: 'multiply',
      visible: false,
      locked: true,
      name: 'Rail line',
    });
    expect(g.layers[1]).toMatchObject({
      blend: 'source-over',
      visible: true,
      locked: false,
      name: '',
    });
    expect(g.layers[2]!.name).toHaveLength(40);
  });

  it('accepts every listed blend mode and no other', () => {
    for (const blend of BLEND_MODES) {
      expect(sanitizeGraphics({ layers: [{ kind: 'stripe', blend }] }).layers[0]!.blend).toBe(
        blend,
      );
    }
    expect(
      sanitizeGraphics({ layers: [{ kind: 'stripe', blend: 'lighter' }] }).layers[0]!.blend,
    ).toBe('source-over');
  });

  it('gives repeated ids distinct ones, so a layer can always be picked out', () => {
    const g = sanitizeGraphics({
      layers: [
        { kind: 'stripe', id: 'a' },
        { kind: 'decal', id: 'a' },
        { kind: 'decal', id: 'a' },
      ],
    });
    expect(new Set(ids(g.layers)).size).toBe(3);
  });

  it('holds the per-kind and total caps in a mixed list', () => {
    const mixed = Array.from({ length: 100 }, (_, i) =>
      i % 2 === 0 ? { kind: 'stripe' } : { kind: 'decal' },
    );
    const g = sanitizeGraphics({ layers: mixed });
    expect(g.layers.filter(isStripe)).toHaveLength(MAX_STRIPES);
    expect(g.layers.filter(isDecal)).toHaveLength(MAX_DECALS);
    expect(g.layers.length).toBeLessThanOrEqual(MAX_LAYERS);
  });

  it('keeps the stack order it was given', () => {
    const g = sanitizeGraphics({
      layers: [
        { kind: 'decal', id: 'a' },
        { kind: 'stripe', id: 'b' },
        { kind: 'decal', id: 'c' },
      ],
    });
    expect(ids(g.layers)).toEqual(['a', 'b', 'c']);
  });
});

describe('image decals', () => {
  const image = (extra: object = {}) => ({ kind: 'decal', shape: 'image', image: PNG, ...extra });

  it('keeps a valid inline raster image and clamps its opacity', () => {
    const g = sanitizeGraphics({ layers: [image({ opacity: 400 })] });
    expect(g.layers).toHaveLength(1);
    expect(g.layers[0]).toMatchObject({ shape: 'image', image: PNG, opacity: 100, flipX: false });
  });
  it('drops an image decal whose source is not an inline raster data URL', () => {
    for (const img of [
      'https://example.com/a.png',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:text/html;base64,PGI+',
      'javascript:alert(1)',
      '',
      7,
    ]) {
      expect(sanitizeGraphics({ layers: [image({ image: img })] }).layers).toEqual([]);
    }
  });
  it('drops an oversized image and limits how many are kept', () => {
    const huge = 'data:image/png;base64,' + 'A'.repeat(MAX_IMAGE_CHARS);
    expect(sanitizeGraphics({ layers: [image({ image: huge })] }).layers).toEqual([]);
    const many = Array.from({ length: MAX_IMAGE_DECALS + 3 }, () => image());
    expect(sanitizeGraphics({ layers: many }).layers).toHaveLength(MAX_IMAGE_DECALS);
  });
  it('never carries an image on a non-image decal', () => {
    const g = sanitizeGraphics({ layers: [{ kind: 'decal', shape: 'circle', image: PNG }] });
    expect((g.layers[0] as { image: string }).image).toBe('');
  });
  it('withoutImages removes image layers and leaves other designs untouched', () => {
    const g = sanitizeGraphics({ layers: [image(), { kind: 'decal', shape: 'circle' }] });
    expect(withoutImages(g).layers.map((l) => (l as { shape: string }).shape)).toEqual(['circle']);
    const plain = sanitizeGraphics({ layers: [{ kind: 'decal', shape: 'circle' }] });
    expect(withoutImages(plain)).toBe(plain);
  });
});

describe('stripe guides', () => {
  const stripe = (extra: object) => ({ kind: 'stripe', ...extra });
  it('defaults a plain stripe to the rail apex with no hand-drawn points', () => {
    const g = sanitizeGraphics({ layers: [stripe({ inset: 2, width: 1, color: '#112233' })] });
    expect(g.layers[0]).toMatchObject({ guide: 'apex', points: [], mirror: false, opacity: 100 });
  });
  it('keeps an outline border', () => {
    expect(
      sanitizeGraphics({ layers: [stripe({ guide: 'outline', inset: 2 })] }).layers[0],
    ).toMatchObject({
      guide: 'outline',
    });
  });
  it('keeps and bounds a hand-drawn line, and drops one that cannot be drawn', () => {
    const pts = Array.from({ length: MAX_PINLINE_POINTS + 50 }, (_, i) => ({ x: i, y: 1 }));
    const g = sanitizeGraphics({
      layers: [
        stripe({ guide: 'custom', points: pts, mirror: true }),
        stripe({ guide: 'custom', points: [{ x: 1, y: 1 }] }),
        stripe({ guide: 'custom', points: [{ x: 'a', y: 1 }, { x: 2, y: NaN }, null] }),
      ],
    });
    expect(g.layers).toHaveLength(1);
    const s = g.layers[0] as { points: unknown[]; mirror: boolean };
    expect(s.points).toHaveLength(MAX_PINLINE_POINTS);
    expect(s.mirror).toBe(true);
  });
  it('only a hand-drawn line can mirror', () => {
    const g = sanitizeGraphics({ layers: [stripe({ guide: 'apex', mirror: true })] });
    expect((g.layers[0] as { mirror: boolean }).mirror).toBe(false);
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
      layers: [
        makeStripe({ id: 'a', guide: 'outline', blend: 'multiply', name: 'Border' }),
        makeStripe({
          id: 'b',
          guide: 'custom',
          points: [
            { x: 1, y: 2 },
            { x: 3, y: 4 },
          ],
        }),
        makeDecal({
          id: 'x',
          shape: 'image',
          image: PNG,
          flipX: true,
          opacity: 40,
          visible: false,
          locked: true,
        }),
      ],
    });
    expect(sanitizeGraphics(JSON.parse(JSON.stringify(g)))).toEqual(g);
  });
});

describe('layer stack edits', () => {
  const stack = () => [
    makeStripe({ id: 'a' }),
    makeDecal({ id: 'b' }),
    makeStripe({ id: 'c' }),
    makeDecal({ id: 'd' }),
  ];

  it('moves a layer one step up or down', () => {
    expect(ids(moveLayer(stack(), 'b', 'up'))).toEqual(['a', 'c', 'b', 'd']);
    expect(ids(moveLayer(stack(), 'c', 'down'))).toEqual(['a', 'c', 'b', 'd']);
  });
  it('moves a layer to the top or bottom', () => {
    expect(ids(moveLayer(stack(), 'a', 'top'))).toEqual(['b', 'c', 'd', 'a']);
    expect(ids(moveLayer(stack(), 'd', 'bottom'))).toEqual(['d', 'a', 'b', 'c']);
  });
  it('returns the very same array when there is nowhere to go or no such layer', () => {
    const s = stack();
    expect(moveLayer(s, 'd', 'up')).toBe(s);
    expect(moveLayer(s, 'a', 'down')).toBe(s);
    expect(moveLayer(s, 'a', 'bottom')).toBe(s);
    expect(moveLayer(s, 'nope', 'up')).toBe(s);
  });
  it('with a peer filter, steps past the next layer of that group, not any layer', () => {
    // Deck: a, c.  Bottom: b, d.  Raising a past "the next deck layer" lands it above c.
    const s = [
      makeStripe({ id: 'a', side: 'deck' }),
      makeStripe({ id: 'b', side: 'bottom' }),
      makeStripe({ id: 'c', side: 'deck' }),
      makeStripe({ id: 'd', side: 'bottom' }),
    ];
    const deck = (l: Layer) => l.side === 'deck';
    const up = moveLayer(s, 'a', 'up', deck);
    expect(ids(up)).toEqual(['b', 'c', 'a', 'd']);
    // The deck order really changed, and the bottom layers kept theirs.
    expect(ids(up.filter(deck))).toEqual(['c', 'a']);
    expect(ids(up.filter((l) => !deck(l)))).toEqual(['b', 'd']);
    expect(ids(moveLayer(s, 'c', 'down', deck))).toEqual(['c', 'a', 'b', 'd']);
    expect(moveLayer(s, 'c', 'up', deck)).toBe(s);
    expect(ids(moveLayer(s, 'a', 'top', deck))).toEqual(['b', 'c', 'a', 'd']);
  });
  it('does not change the list it was given', () => {
    const s = stack();
    moveLayer(s, 'a', 'top');
    expect(ids(s)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('duplicates a layer just above itself, unlocked, with a new id', () => {
    const s = [
      makeStripe({ id: 'a', name: 'Rail', locked: true, width: 3 }),
      makeDecal({ id: 'b' }),
    ];
    const out = duplicateLayer(s, 'a', 'a2');
    expect(ids(out)).toEqual(['a', 'a2', 'b']);
    expect(out[1]).toMatchObject({ width: 3, locked: false, name: 'Rail copy' });
    expect(out[0]!.locked).toBe(true);
  });
  it('refuses to duplicate into a full stack or a missing layer', () => {
    const full = Array.from({ length: MAX_LAYERS }, (_, i) => makeStripe({ id: `s${i}` }));
    expect(duplicateLayer(full, 's0', 'new')).toBe(full);
    expect(duplicateLayer(stack(), 'zzz', 'new')).toHaveLength(4);
  });
});
