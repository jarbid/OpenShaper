// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The presentation (graphics) layer's model: pure data, no three, no DOM. It is a
 * design drawn *over* the board for looks and for printing; it never changes the board
 * geometry, the mesh, the specs or any export of the board itself. It is part of the
 * board *document* (saved in `.board.json` beside the reference points) but not of
 * the `BezierBoard`, so the one surface definition is untouched.
 *
 * Positions are board coordinates in cm — tail at x = 0, nose toward +x, y across the
 * board (+y one rail, −y the other) — so a design stays on the board it was drawn on
 * when the board is edited.
 */
export type GraphicsSide = 'deck' | 'bottom';
export type StripeRails = 'both' | 'left' | 'right';
export type DecalShape = 'circle' | 'rect' | 'text' | 'image';
/**
 * What a stripe follows. `apex` runs along each rail's apex line (the original stripe);
 * `outline` runs around the whole planshape outline, tips included, so it is a border;
 * `custom` is a hand-drawn line (the pinstripe tool), in board coordinates.
 */
export type StripeGuide = 'apex' | 'outline' | 'custom';

export interface GraphicsPoint {
  x: number;
  y: number;
}

export interface Zone {
  enabled: boolean;
  color: string;
}

/**
 * A band that follows a guide (see `StripeGuide`). For `apex` and `outline` it sits
 * `inset` cm in from the guide; for `custom` it is drawn along `points` and `inset`
 * and `rails` are ignored.
 */
export interface Stripe {
  id: string;
  side: GraphicsSide;
  guide: StripeGuide;
  rails: StripeRails;
  /** cm from the guide toward the stringer, on the plan view. */
  inset: number;
  /** cm across. */
  width: number;
  color: string;
  /** Percent, 0 (invisible) to 100. */
  opacity: number;
  /** `custom` only: the line's control points, board cm. Drawn as a smooth curve. */
  points: GraphicsPoint[];
  /** `custom` only: also draw the line reflected across the stringer. */
  mirror: boolean;
}

export interface Decal {
  id: string;
  side: GraphicsSide;
  shape: DecalShape;
  /** Centre, board cm. */
  x: number;
  y: number;
  /** Width in cm (a circle's diameter, a rect's width, a text's font height × 1). */
  size: number;
  /** Rect height as a multiple of `size`. */
  aspect: number;
  /** Degrees, counter-clockwise seen from above (deck) or below (bottom). */
  rotation: number;
  color: string;
  text: string;
  /** Percent, 0 (invisible) to 100. */
  opacity: number;
  /** Mirror left to right (as seen looking at the face), before rotation. */
  flipX: boolean;
  /** `image` shape only: a `data:image/(png|jpeg|webp);base64,` URL, else ''. */
  image: string;
}

export interface GraphicsSettings {
  enabled: boolean;
  /** Overall strength of the design over the lit board, percent. */
  opacity: number;
  deck: Zone;
  bottom: Zone;
  rails: Zone;
  /**
   * How far the rail colour reaches around the rail, as the cosine of the surface angle
   * from the plan view below which the surface counts as rail: larger = wider band.
   */
  railWidth: number;
  stripes: Stripe[];
  decals: Decal[];
}

export const MAX_STRIPES = 16;
export const MAX_DECALS = 24;
/** Image decals carry their pixels in the document, so they are limited more tightly. */
export const MAX_IMAGE_DECALS = 8;
/** Longest accepted image data URL, characters (~1.5 MB of image). */
export const MAX_IMAGE_CHARS = 2_000_000;
export const MAX_PINLINE_POINTS = 200;
export const DEFAULT_RAIL_WIDTH = 0.35;

const IMAGE_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  enabled: false,
  opacity: 100,
  deck: { enabled: false, color: '#f5f1e6' },
  bottom: { enabled: false, color: '#f5f1e6' },
  rails: { enabled: false, color: '#1f6fb2' },
  railWidth: DEFAULT_RAIL_WIDTH,
  stripes: [],
  decals: [],
};

/** A stripe with every field set, from the few a caller cares about. */
export const makeStripe = (p: Partial<Stripe> & Pick<Stripe, 'id'>): Stripe => ({
  side: 'deck',
  guide: 'apex',
  rails: 'both',
  inset: 3,
  width: 2,
  color: '#1f6fb2',
  opacity: 100,
  points: [],
  mirror: false,
  ...p,
});

/** A decal with every field set, from the few a caller cares about. */
export const makeDecal = (p: Partial<Decal> & Pick<Decal, 'id'>): Decal => ({
  side: 'deck',
  shape: 'circle',
  x: 90,
  y: 0,
  size: 10,
  aspect: 1,
  rotation: 0,
  color: '#d62828',
  text: '',
  opacity: 100,
  flipX: false,
  image: '',
  ...p,
});

const HEX = /^#[0-9a-fA-F]{6}$/;
const color = (v: unknown, fallback: string): string =>
  typeof v === 'string' && HEX.test(v) ? v : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const num = (v: unknown, fallback: number, lo: number, hi: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

const zone = (v: unknown, d: Zone): Zone => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { enabled: bool(o.enabled, d.enabled), color: color(o.color, d.color) };
};

const id = (v: unknown, fallback: string): string =>
  typeof v === 'string' && v.length > 0 && v.length <= 40 ? v : fallback;

/** A design from storage or a file, with every field checked and clamped. */
export function sanitizeGraphics(raw: unknown): GraphicsSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_GRAPHICS;
  const stripes: Stripe[] = [];
  if (Array.isArray(o.stripes)) {
    for (const item of o.stripes) {
      if (!item || typeof item !== 'object') continue;
      const s = item as Record<string, unknown>;
      const guide = oneOf<StripeGuide>(s.guide, ['apex', 'outline', 'custom'], 'apex');
      const points: GraphicsPoint[] = [];
      if (guide === 'custom' && Array.isArray(s.points)) {
        for (const q of s.points) {
          if (!q || typeof q !== 'object') continue;
          const r = q as Record<string, unknown>;
          if (typeof r.x !== 'number' || typeof r.y !== 'number') continue;
          if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) continue;
          points.push({ x: num(r.x, 0, -1000, 1000), y: num(r.y, 0, -500, 500) });
          if (points.length >= MAX_PINLINE_POINTS) break;
        }
      }
      // A hand-drawn line with fewer than two points draws nothing: drop it.
      if (guide === 'custom' && points.length < 2) continue;
      stripes.push({
        id: id(s.id, `s${stripes.length + 1}`),
        side: oneOf(s.side, ['deck', 'bottom'], 'deck'),
        guide,
        rails: oneOf(s.rails, ['both', 'left', 'right'], 'both'),
        inset: num(s.inset, 3, 0, 60),
        width: num(s.width, 2, 0.1, 30),
        color: color(s.color, '#ffffff'),
        opacity: num(s.opacity, 100, 0, 100),
        points,
        mirror: guide === 'custom' ? bool(s.mirror, false) : false,
      });
      if (stripes.length >= MAX_STRIPES) break;
    }
  }
  const decals: Decal[] = [];
  let images = 0;
  if (Array.isArray(o.decals)) {
    for (const item of o.decals) {
      if (!item || typeof item !== 'object') continue;
      const s = item as Record<string, unknown>;
      const shape = oneOf<DecalShape>(s.shape, ['circle', 'rect', 'text', 'image'], 'circle');
      let image = '';
      if (shape === 'image') {
        // Only an inline, bounded, raster data URL is accepted: nothing is ever fetched.
        if (typeof s.image !== 'string' || s.image.length > MAX_IMAGE_CHARS) continue;
        if (!IMAGE_URL.test(s.image) || images >= MAX_IMAGE_DECALS) continue;
        image = s.image;
        images++;
      }
      decals.push({
        id: id(s.id, `d${decals.length + 1}`),
        side: oneOf(s.side, ['deck', 'bottom'], 'deck'),
        shape,
        x: num(s.x, 90, -1000, 1000),
        y: num(s.y, 0, -500, 500),
        size: num(s.size, 10, 0.5, 300),
        aspect: num(s.aspect, 1, 0.05, 20),
        rotation: num(s.rotation, 0, -360, 360),
        color: color(s.color, '#d62828'),
        text: typeof s.text === 'string' ? s.text.slice(0, 40) : '',
        opacity: num(s.opacity, 100, 0, 100),
        flipX: bool(s.flipX, false),
        image,
      });
      if (decals.length >= MAX_DECALS) break;
    }
  }
  return {
    enabled: bool(o.enabled, d.enabled),
    opacity: num(o.opacity, d.opacity, 0, 100),
    deck: zone(o.deck, d.deck),
    bottom: zone(o.bottom, d.bottom),
    rails: zone(o.rails, d.rails),
    railWidth: num(o.railWidth, d.railWidth, 0.05, 0.85),
    stripes,
    decals,
  };
}

/** Ready-made starting points. Each replaces the design but keeps `enabled` and `opacity`. */
export const GRAPHICS_PRESETS: readonly {
  id: string;
  label: string;
  make: () => Pick<
    GraphicsSettings,
    'deck' | 'bottom' | 'rails' | 'railWidth' | 'stripes' | 'decals'
  >;
}[] = [
  {
    id: 'clear',
    label: 'Clear (no graphics)',
    make: () => ({
      deck: { ...DEFAULT_GRAPHICS.deck },
      bottom: { ...DEFAULT_GRAPHICS.bottom },
      rails: { ...DEFAULT_GRAPHICS.rails },
      railWidth: DEFAULT_RAIL_WIDTH,
      stripes: [],
      decals: [],
    }),
  },
  {
    id: 'rail-stripes',
    label: 'Rail stripes',
    make: () => ({
      deck: { enabled: true, color: '#f5f1e6' },
      bottom: { enabled: true, color: '#f5f1e6' },
      rails: { enabled: false, color: '#1f6fb2' },
      railWidth: DEFAULT_RAIL_WIDTH,
      stripes: [
        makeStripe({ id: 's1', inset: 2, width: 2.5, color: '#1f6fb2' }),
        makeStripe({ id: 's2', inset: 5.5, width: 1, color: '#d62828' }),
      ],
      decals: [],
    }),
  },
  {
    id: 'colour-blocked',
    label: 'Colour-blocked rails',
    make: () => ({
      deck: { enabled: true, color: '#fdfdfb' },
      bottom: { enabled: true, color: '#fdfdfb' },
      rails: { enabled: true, color: '#0b3c5d' },
      railWidth: DEFAULT_RAIL_WIDTH,
      stripes: [],
      decals: [],
    }),
  },
  {
    id: 'border-pinline',
    label: 'Border and pinline',
    make: () => ({
      deck: { enabled: true, color: '#f4e9d2' },
      bottom: { enabled: true, color: '#f4e9d2' },
      rails: { enabled: false, color: '#1f6fb2' },
      railWidth: DEFAULT_RAIL_WIDTH,
      stripes: [
        makeStripe({ id: 's1', guide: 'outline', inset: 2.5, width: 2, color: '#0b3c5d' }),
        makeStripe({ id: 's2', guide: 'outline', inset: 5.5, width: 0.4, color: '#d62828' }),
      ],
      decals: [],
    }),
  },
  {
    id: 'sun-logo',
    label: 'Sun logo',
    make: () => ({
      deck: { enabled: true, color: '#f4e9d2' },
      bottom: { enabled: true, color: '#f4e9d2' },
      rails: { enabled: false, color: '#1f6fb2' },
      railWidth: DEFAULT_RAIL_WIDTH,
      stripes: [makeStripe({ id: 's1', inset: 3, width: 1.5, color: '#e76f51' })],
      decals: [makeDecal({ id: 'd1', x: 120, size: 14, color: '#e76f51' })],
    }),
  },
];

/**
 * The design without the pixels of its image decals, for places that cannot carry them
 * (a share link is a URL). An image decal with no image draws nothing, so it is dropped
 * rather than kept as an empty placeholder.
 */
export const withoutImages = (g: GraphicsSettings): GraphicsSettings =>
  g.decals.some((d) => d.shape === 'image')
    ? { ...g, decals: g.decals.filter((d) => d.shape !== 'image') }
    : g;

/** True when the design is indistinguishable from an empty one (nothing to save). */
export const isDefaultGraphics = (g: GraphicsSettings): boolean =>
  JSON.stringify(g) === JSON.stringify(DEFAULT_GRAPHICS);
