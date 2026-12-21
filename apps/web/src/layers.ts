// SPDX-License-Identifier: GPL-3.0-or-later
import { readStored, writeStored } from './persisted';

/**
 * Layer visibility for the 2D editors (FR-14). Layers only change what is drawn or
 * whether it can be grabbed; none of them touches the board.
 */
export const EDITING_MODES = ['on', 'locked', 'hidden'] as const;
export type EditingMode = (typeof EDITING_MODES)[number];

export interface Layers {
  /** `on`: edit the curves; `locked`: shown, not grabbable; `hidden`: no control points. */
  editing: EditingMode;
  /** Grid, section markers and the scrub probe. */
  guides: boolean;
  /** Measured reference points. */
  references: boolean;
  /** The comparison (ghost) board, in 2D and 3D. */
  ghost: boolean;
  /** Rail apex / deck edge / tuck lines projected into the plan and rocker panes. */
  rails: boolean;
  /** The newest saved versions as faint overlays. */
  versions: boolean;
}

export const DEFAULT_LAYERS: Layers = {
  editing: 'on',
  guides: true,
  references: true,
  ghost: true,
  rails: false,
  versions: false,
};

/** How many saved versions the "versions" layer overlays at once. */
export const VERSION_OVERLAY_COUNT = 2;

const KEY = 'bs.layers';

/** Anything unknown or malformed falls back to the default for that field. */
export function sanitizeLayers(raw: unknown): Layers {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const bool = (k: keyof Layers): boolean =>
    typeof r[k] === 'boolean' ? (r[k] as boolean) : (DEFAULT_LAYERS[k] as boolean);
  return {
    editing: EDITING_MODES.find((m) => m === r.editing) ?? DEFAULT_LAYERS.editing,
    guides: bool('guides'),
    references: bool('references'),
    ghost: bool('ghost'),
    rails: bool('rails'),
    versions: bool('versions'),
  };
}

export const loadLayers = (): Layers => readStored(KEY, DEFAULT_LAYERS, sanitizeLayers);
export const saveLayers = (l: Layers): void => void writeStored(KEY, l);
