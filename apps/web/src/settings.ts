/**
 * Editor settings: curve colors, ghost color, grid color, 3D fin color,
 * control-point size, curve stroke thickness, curvature comb size, editing behaviour and tips.
 * Persisted as a single versioned JSON blob in localStorage under 'bs.settings'.
 */
import { readStored, writeStored } from './persisted';

const STORAGE_KEY = 'bs.settings';

/**
 * Bump this when the shape of EditorSettings changes in a breaking way, or when a default changes
 * under a saved blob (`migrateSettings` says what each version did).
 */
export const SETTINGS_VERSION = 3;

export interface EditorSettings {
  /** Schema version — used to migrate old blobs. */
  version: number;
  /** Stroke color for the outline half-spline. */
  outlineColor: string;
  /** Stroke color for the deck spline (rocker view). */
  deckColor: string;
  /** Stroke color for the bottom spline (rocker view). */
  bottomColor: string;
  /** Stroke color for the active cross-section spline. */
  crossSectionColor: string;
  /** Ghost / reference board overlay color. */
  ghostColor: string;
  /** Grid minor-line color (CSS hex). */
  gridColor: string;
  /** Fin blade color in the 3D view (CSS hex). */
  finColor: string;
  /** Control-point dot/square radius in px. */
  controlPointSize: number;
  /** Curve stroke width in px. */
  curveThickness: number;
  /**
   * When true (default), editing the rocker/deck/outline resizes the cross-sections to
   * match (thickness & width slaved to the board). When false, sections keep their own
   * profile and a curve edit leaves them alone (legacy `adjustCrossectionThickness`).
   */
  adjustCrossSectionThickness: boolean;
  /**
   * When true (default), toolbar tooltips add a one-line description of what the
   * control does under its label. The label itself always shows: it is the name of
   * an icon-only control, which nobody should have to opt in to.
   */
  showTips: boolean;
  /**
   * The NURBS engine, the first of the two switches that make the editor: convert the open board
   * to the NURBS section model and edit that (outline, rocker, deck and cross-sections), with its
   * surface in the 3D view. On by default. Off is the classic editor: the classic board and its
   * loft in the tabbed layout (Quad, Outline, Rocker, Cross-section, 3D, Split). `?engine=nurbs`
   * turns it on for a session without changing this (see nurbs-flag.ts).
   */
  nurbsEngine: boolean;
  /**
   * The rails engine, the second switch: with the NURBS engine on, the board is a rails board, built
   * by the trim-and-blend surface engine, and a screen wider than a phone shows the workspace
   * (workspace/RailsWorkspace.tsx). On by default. Off, the sections engine builds a sections board in
   * the tabbed layout; a rails board is always built and exported by the rails engine, and a sections
   * board's STEP export always uses the sections engine. It means nothing with the NURBS engine off.
   */
  surfaceEngine: 'sections' | 'rails';
  /** Curvature comb quill length, as a multiple of the default (the sidebar's Comb size). */
  combScale: number;
}

/**
 * Factory-default values that reflect today's hardcoded theme. Any field not
 * present in a saved blob is filled from here by loadSettings / migrateSettings.
 */
export const DEFAULT_SETTINGS: EditorSettings = {
  version: SETTINGS_VERSION,
  // Outline: single cyan curve (matches the PALETTE[0] default in SplineEditor).
  outlineColor: '#22D3EE',
  // Rocker: deck = cyan, bottom = pink (the two-color rocker hardcode in paneProps).
  deckColor: '#22D3EE',
  bottomColor: '#F472B6',
  // Cross-section: a single teal curve.
  crossSectionColor: '#2DD4BF',
  // Ghost overlay: semi-transparent silver (as in drawGhostSpline).
  ghostColor: '#B4B8C4',
  // Grid minor lines: matches the rgba(138,155,179,0.40) axis color in drawGrid.
  gridColor: '#8A9BB3',
  // Fin blades: the OpenShaper brand cyan (matches the FIN_COLOR default in Fins3D).
  finColor: '#22D3EE',
  controlPointSize: 3,
  curveThickness: 1,
  // Slave cross-sections to the rocker/deck/outline by default (today's behavior).
  adjustCrossSectionThickness: true,
  // Explain controls until the user has learned them and turns it off.
  showTips: true,
  // The editor is the NURBS engine with the rails engine: the workspace opens on a rails board.
  // The classic editor is these two switched off, in Settings.
  nurbsEngine: true,
  surfaceEngine: 'rails',
  combScale: 1,
};

/** The settings version that made the NURBS and rails engines the default editor (see `migrateSettings`). */
const ENGINES_DEFAULT_VERSION = 3;

/**
 * Bring any persisted blob up to the current version, filling in missing keys
 * from defaults. The original blob is never mutated.
 *
 * Version 3 made the NURBS and rails engines the default editor. A saved blob is a full dump of the
 * settings, so a blob from before holds `nurbsEngine: false` and `surfaceEngine: 'sections'` whether
 * the person chose them or never touched them, and nothing in it says which. Every blob below
 * version 3 (a blob with no version is the oldest) therefore takes the new default for those two
 * settings, once, and keeps everything else it saved. That includes the NURBS engine on with the
 * rails engine off: the sections engine on its own has no workspace, and it was the step before the
 * rails engine, which replaces it, so it moves to the rails engine too. All of these stay a switch
 * away in Settings. From version 3 on a blob holds a choice, and what was saved stands: the person who
 * went back to the classic editor stays there.
 */
export function migrateSettings(blob: EditorSettings): EditorSettings {
  const settled = { ...DEFAULT_SETTINGS, ...blob, version: SETTINGS_VERSION };
  const from = typeof blob.version === 'number' ? blob.version : 0;
  if (from >= ENGINES_DEFAULT_VERSION) return settled;
  return {
    ...settled,
    nurbsEngine: DEFAULT_SETTINGS.nurbsEngine,
    surfaceEngine: DEFAULT_SETTINGS.surfaceEngine,
  };
}

/**
 * Read EditorSettings from localStorage. Returns defaults when the key is
 * absent, the JSON is malformed, or any required field is missing.
 */
export function loadSettings(): EditorSettings {
  return readStored(STORAGE_KEY, DEFAULT_SETTINGS, (p) => migrateSettings(p as EditorSettings));
}

/**
 * Persist the given EditorSettings blob to localStorage.
 */
export function saveSettings(s: EditorSettings): void {
  writeStored(STORAGE_KEY, s);
}
