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
export type DecalShape = 'circle' | 'rect' | 'text';

export interface Zone {
  enabled: boolean;
  color: string;
}

/** A band that follows the rail apex, `inset` cm in from it toward the stringer. */
export interface Stripe {
  id: string;
  side: GraphicsSide;
  rails: StripeRails;
  /** cm from the rail apex toward the stringer, on the plan view. */
  inset: number;
  /** cm across. */
  width: number;
  color: string;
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
}

export interface GraphicsSettings {
  enabled: boolean;
  /** Overall strength of the design over the lit board, percent. */
  opacity: number;
  deck: Zone;
  bottom: Zone;
  rails: Zone;
  stripes: Stripe[];
  decals: Decal[];
}

export const MAX_STRIPES = 12;
export const MAX_DECALS = 24;

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  enabled: false,
  opacity: 100,
  deck: { enabled: false, color: '#f5f1e6' },
  bottom: { enabled: false, color: '#f5f1e6' },
  rails: { enabled: false, color: '#1f6fb2' },
  stripes: [],
  decals: [],
};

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
      stripes.push({
        id: id(s.id, `s${stripes.length + 1}`),
        side: oneOf(s.side, ['deck', 'bottom'], 'deck'),
        rails: oneOf(s.rails, ['both', 'left', 'right'], 'both'),
        inset: num(s.inset, 3, 0, 60),
        width: num(s.width, 2, 0.1, 30),
        color: color(s.color, '#ffffff'),
      });
      if (stripes.length >= MAX_STRIPES) break;
    }
  }
  const decals: Decal[] = [];
  if (Array.isArray(o.decals)) {
    for (const item of o.decals) {
      if (!item || typeof item !== 'object') continue;
      const s = item as Record<string, unknown>;
      decals.push({
        id: id(s.id, `d${decals.length + 1}`),
        side: oneOf(s.side, ['deck', 'bottom'], 'deck'),
        shape: oneOf(s.shape, ['circle', 'rect', 'text'], 'circle'),
        x: num(s.x, 90, -1000, 1000),
        y: num(s.y, 0, -500, 500),
        size: num(s.size, 10, 0.5, 300),
        aspect: num(s.aspect, 1, 0.05, 20),
        rotation: num(s.rotation, 0, -360, 360),
        color: color(s.color, '#d62828'),
        text: typeof s.text === 'string' ? s.text.slice(0, 40) : '',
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
    stripes,
    decals,
  };
}

/** Ready-made starting points. Each replaces the design but keeps `enabled` and `opacity`. */
export const GRAPHICS_PRESETS: readonly {
  id: string;
  label: string;
  make: () => Pick<GraphicsSettings, 'deck' | 'bottom' | 'rails' | 'stripes' | 'decals'>;
}[] = [
  {
    id: 'clear',
    label: 'Clear (no graphics)',
    make: () => ({
      deck: { ...DEFAULT_GRAPHICS.deck },
      bottom: { ...DEFAULT_GRAPHICS.bottom },
      rails: { ...DEFAULT_GRAPHICS.rails },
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
      stripes: [
        { id: 's1', side: 'deck', rails: 'both', inset: 2, width: 2.5, color: '#1f6fb2' },
        { id: 's2', side: 'deck', rails: 'both', inset: 5.5, width: 1, color: '#d62828' },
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
      stripes: [],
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
      stripes: [{ id: 's1', side: 'deck', rails: 'both', inset: 3, width: 1.5, color: '#e76f51' }],
      decals: [
        {
          id: 'd1',
          side: 'deck',
          shape: 'circle',
          x: 120,
          y: 0,
          size: 14,
          aspect: 1,
          rotation: 0,
          color: '#e76f51',
          text: '',
        },
      ],
    }),
  },
];

/** True when the design is indistinguishable from an empty one (nothing to save). */
export const isDefaultGraphics = (g: GraphicsSettings): boolean =>
  JSON.stringify(g) === JSON.stringify(DEFAULT_GRAPHICS);
