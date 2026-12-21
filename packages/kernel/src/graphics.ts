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
 * How a layer combines with everything beneath it (the face colour and the layers below).
 * These are canvas 2D composite operations, so the painter can use them as they are.
 * `source-over` is ordinary "normal" painting.
 */
export const BLEND_MODES = [
  'source-over',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'soft-light',
] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

/** What every layer has, whatever it draws. */
export interface LayerBase {
  id: string;
  /** Shown in the layer list; '' means "use the kind's own name". Up to 40 characters. */
  name: string;
  /** A hidden layer is kept but not drawn. */
  visible: boolean;
  /** A locked layer cannot be edited, moved or deleted until it is unlocked. */
  locked: boolean;
  blend: BlendMode;
  /** Percent, 0 (invisible) to 100. */
  opacity: number;
  side: GraphicsSide;
}

/**
 * A band that follows a guide (see `StripeGuide`). For `apex` and `outline` it sits
 * `inset` cm in from the guide; for `custom` it is drawn along `points` and `inset`
 * and `rails` are ignored.
 */
export interface Stripe extends LayerBase {
  kind: 'stripe';
  guide: StripeGuide;
  rails: StripeRails;
  /** cm from the guide toward the stringer, on the plan view. */
  inset: number;
  /** cm across. */
  width: number;
  color: string;
  /** `custom` only: the line's control points, board cm. Drawn as a smooth curve. */
  points: GraphicsPoint[];
  /** `custom` only: also draw the line reflected across the stringer. */
  mirror: boolean;
}

export interface Decal extends LayerBase {
  kind: 'decal';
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
  /** Mirror left to right (as seen looking at the face), before rotation. */
  flipX: boolean;
  /** `image` shape only: a `data:image/(png|jpeg|webp);base64,` URL, else ''. */
  image: string;
}

/** One entry of the stack. */
export type Layer = Stripe | Decal;

export const isStripe = (l: Layer): l is Stripe => l.kind === 'stripe';
export const isDecal = (l: Layer): l is Decal => l.kind === 'decal';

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
  /**
   * The stack, bottom first: later layers are drawn over earlier ones, each combined with
   * what is beneath it by its own `blend` and `opacity`.
   */
  layers: Layer[];
}

export const MAX_STRIPES = 16;
export const MAX_DECALS = 24;
/** Image decals carry their pixels in the document, so they are limited more tightly. */
export const MAX_IMAGE_DECALS = 8;
/** Most layers in one design. */
export const MAX_LAYERS = MAX_STRIPES + MAX_DECALS;
export const MAX_LAYER_NAME = 40;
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
  layers: [],
};

const layerBase = (): Omit<LayerBase, 'id'> => ({
  name: '',
  visible: true,
  locked: false,
  blend: 'source-over',
  opacity: 100,
  side: 'deck',
});

/** A stripe with every field set, from the few a caller cares about. */
export const makeStripe = (p: Partial<Stripe> & Pick<Stripe, 'id'>): Stripe => ({
  ...layerBase(),
  kind: 'stripe',
  guide: 'apex',
  rails: 'both',
  inset: 3,
  width: 2,
  color: '#1f6fb2',
  points: [],
  mirror: false,
  ...p,
});

/** A decal with every field set, from the few a caller cares about. */
export const makeDecal = (p: Partial<Decal> & Pick<Decal, 'id'>): Decal => ({
  ...layerBase(),
  kind: 'decal',
  shape: 'circle',
  x: 90,
  y: 0,
  size: 10,
  aspect: 1,
  rotation: 0,
  color: '#d62828',
  text: '',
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

const record = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** The fields every layer shares, each checked and clamped. */
const sanitizeBase = (s: Record<string, unknown>, fallbackId: string): LayerBase => ({
  id: id(s.id, fallbackId),
  name: typeof s.name === 'string' ? s.name.slice(0, MAX_LAYER_NAME) : '',
  visible: bool(s.visible, true),
  locked: bool(s.locked, false),
  blend: oneOf<BlendMode>(s.blend, BLEND_MODES, 'source-over'),
  opacity: num(s.opacity, 100, 0, 100),
  side: oneOf(s.side, ['deck', 'bottom'], 'deck'),
});

/** A stripe from storage, or null when it could draw nothing. */
function sanitizeStripe(s: Record<string, unknown>, fallbackId: string): Stripe | null {
  const guide = oneOf<StripeGuide>(s.guide, ['apex', 'outline', 'custom'], 'apex');
  const points: GraphicsPoint[] = [];
  if (guide === 'custom' && Array.isArray(s.points)) {
    for (const q of s.points) {
      const r = record(q);
      if (!r || typeof r.x !== 'number' || typeof r.y !== 'number') continue;
      if (!Number.isFinite(r.x) || !Number.isFinite(r.y)) continue;
      points.push({ x: num(r.x, 0, -1000, 1000), y: num(r.y, 0, -500, 500) });
      if (points.length >= MAX_PINLINE_POINTS) break;
    }
  }
  // A hand-drawn line with fewer than two points draws nothing: drop it.
  if (guide === 'custom' && points.length < 2) return null;
  return {
    ...sanitizeBase(s, fallbackId),
    kind: 'stripe',
    guide,
    rails: oneOf(s.rails, ['both', 'left', 'right'], 'both'),
    inset: num(s.inset, 3, 0, 60),
    width: num(s.width, 2, 0.1, 30),
    color: color(s.color, '#ffffff'),
    points,
    mirror: guide === 'custom' ? bool(s.mirror, false) : false,
  };
}

/** A decal from storage, or null when it could draw nothing. */
function sanitizeDecal(s: Record<string, unknown>, fallbackId: string): Decal | null {
  const shape = oneOf<DecalShape>(s.shape, ['circle', 'rect', 'text', 'image'], 'circle');
  let image = '';
  if (shape === 'image') {
    // Only an inline, bounded, raster data URL is accepted: nothing is ever fetched.
    if (typeof s.image !== 'string' || s.image.length > MAX_IMAGE_CHARS) return null;
    if (!IMAGE_URL.test(s.image)) return null;
    image = s.image;
  }
  return {
    ...sanitizeBase(s, fallbackId),
    kind: 'decal',
    shape,
    x: num(s.x, 90, -1000, 1000),
    y: num(s.y, 0, -500, 500),
    size: num(s.size, 10, 0.5, 300),
    aspect: num(s.aspect, 1, 0.05, 20),
    rotation: num(s.rotation, 0, -360, 360),
    color: color(s.color, '#d62828'),
    text: typeof s.text === 'string' ? s.text.slice(0, 40) : '',
    flipX: bool(s.flipX, false),
    image,
  };
}

/**
 * The stack from a file. A current file has `layers`; a file saved before the stack
 * existed has `stripes` and `decals`, which become layers in that order — the order the
 * earlier versions painted them in, so an old design looks the same.
 */
function sanitizeLayers(o: Record<string, unknown>): Layer[] {
  const items: Record<string, unknown>[] = [];
  const add = (list: unknown, kind: Layer['kind'] | null) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const r = record(item);
      if (r) items.push(kind ? { ...r, kind } : r);
    }
  };
  if (Array.isArray(o.layers)) add(o.layers, null);
  else {
    add(o.stripes, 'stripe');
    add(o.decals, 'decal');
  }
  const out: Layer[] = [];
  let stripes = 0;
  let decals = 0;
  let images = 0;
  const used = new Set<string>();
  for (const r of items) {
    if (out.length >= MAX_LAYERS) break;
    const fallbackId = `l${out.length + 1}`;
    let layer: Layer | null = null;
    if (r.kind === 'stripe') layer = stripes < MAX_STRIPES ? sanitizeStripe(r, fallbackId) : null;
    else if (r.kind === 'decal') layer = decals < MAX_DECALS ? sanitizeDecal(r, fallbackId) : null;
    if (!layer) continue;
    if (isDecal(layer) && layer.shape === 'image') {
      if (images >= MAX_IMAGE_DECALS) continue;
      images++;
    }
    // Ids pick a layer out of the list, so a repeat would make two layers act as one.
    if (used.has(layer.id)) layer = { ...layer, id: `${layer.id}-${out.length + 1}` };
    used.add(layer.id);
    if (isStripe(layer)) stripes++;
    else decals++;
    out.push(layer);
  }
  return out;
}

/** A design from storage or a file, with every field checked and clamped. */
export function sanitizeGraphics(raw: unknown): GraphicsSettings {
  const o = record(raw) ?? {};
  const d = DEFAULT_GRAPHICS;
  return {
    enabled: bool(o.enabled, d.enabled),
    opacity: num(o.opacity, d.opacity, 0, 100),
    deck: zone(o.deck, d.deck),
    bottom: zone(o.bottom, d.bottom),
    rails: zone(o.rails, d.rails),
    railWidth: num(o.railWidth, d.railWidth, 0.05, 0.85),
    layers: sanitizeLayers(o),
  };
}

/** Ready-made starting points. Each replaces the design but keeps `enabled` and `opacity`. */
export const GRAPHICS_PRESETS: readonly {
  id: string;
  label: string;
  make: () => Pick<GraphicsSettings, 'deck' | 'bottom' | 'rails' | 'railWidth' | 'layers'>;
}[] = [
  {
    id: 'clear',
    label: 'Clear (no graphics)',
    make: () => ({
      deck: { ...DEFAULT_GRAPHICS.deck },
      bottom: { ...DEFAULT_GRAPHICS.bottom },
      rails: { ...DEFAULT_GRAPHICS.rails },
      railWidth: DEFAULT_RAIL_WIDTH,
      layers: [],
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
      layers: [
        makeStripe({ id: 's1', inset: 2, width: 2.5, color: '#1f6fb2' }),
        makeStripe({ id: 's2', inset: 5.5, width: 1, color: '#d62828' }),
      ],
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
      layers: [],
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
      layers: [
        makeStripe({ id: 's1', guide: 'outline', inset: 2.5, width: 2, color: '#0b3c5d' }),
        makeStripe({ id: 's2', guide: 'outline', inset: 5.5, width: 0.4, color: '#d62828' }),
      ],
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
      layers: [
        makeStripe({ id: 's1', inset: 3, width: 1.5, color: '#e76f51' }),
        makeDecal({ id: 'd1', x: 120, size: 14, color: '#e76f51' }),
      ],
    }),
  },
];

/**
 * The design without the pixels of its image decals, for places that cannot carry them
 * (a share link is a URL). An image layer with no image draws nothing, so it is dropped
 * rather than kept as an empty placeholder.
 */
export const withoutImages = (g: GraphicsSettings): GraphicsSettings =>
  g.layers.some(isImageLayer) ? { ...g, layers: g.layers.filter((l) => !isImageLayer(l)) } : g;

const isImageLayer = (l: Layer): boolean => isDecal(l) && l.shape === 'image';

/** True when the design is indistinguishable from an empty one (nothing to save). */
export const isDefaultGraphics = (g: GraphicsSettings): boolean =>
  JSON.stringify(g) === JSON.stringify(DEFAULT_GRAPHICS);
