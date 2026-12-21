// SPDX-License-Identifier: GPL-3.0-or-later
import {
  MAX_DECALS,
  MAX_IMAGE_DECALS,
  MAX_LAYERS,
  MAX_PINLINE_POINTS,
  MAX_STRIPES,
  duplicateLayer,
  isDecal,
  isStripe,
  makeDecal,
  makeStripe,
  moveLayer,
  type Decal,
  type GraphicsPoint,
  type GraphicsSettings,
  type GraphicsSide,
  type Layer,
  type LayerMove,
  type Stripe,
} from '@openshaper/kernel';
import { boardStore } from './store';
import { useSyncExternalStore } from 'react';

/**
 * The graphics designer's editing actions and its own UI state (tool, selection, face,
 * a pinline being drawn) and its own undo history.
 *
 * The design itself is part of the board document: it lives in `boardStore.graphics`
 * (saved in `.board.json`, restored with the board, cleared when another board loads).
 * This module owns only what is *not* the document, and the one place that edits it, so
 * the designer, the 3D pane and the file paths all read a single source.
 *
 * Undo is kept apart from the board's shape history: a stroke of the pinline tool and a
 * nudge of a rail control point are different timelines, and a design edit must not be
 * undone by a shape edit or the other way round. History holds whole designs; they
 * share every unchanged layer and image string, so an entry costs a few objects.
 *
 * An external store, not AppShell state: the designer edits continuously and only it and
 * the 3D pane read it.
 */
export type GraphicsTool = 'select' | 'pinline';
/** The selected layer's id, or null. */
export type GraphicsSelection = string | null;

export interface GraphicsUiState {
  design: GraphicsSettings;
  /** Armed decal: the next click on the board (3D or flat) moves it there. */
  placing: string | null;
  tool: GraphicsTool;
  selected: GraphicsSelection;
  /** The face the flat canvas shows. */
  side: GraphicsSide;
  /** The pinline being drawn, before it is committed. */
  draft: GraphicsPoint[];
  canUndo: boolean;
  canRedo: boolean;
}

const HISTORY_LIMIT = 100;
/** Edits to the same thing within this many ms are one undo step (a slider drag). */
const COALESCE_MS = 700;

interface Ui {
  placing: string | null;
  tool: GraphicsTool;
  selected: GraphicsSelection;
  side: GraphicsSide;
  draft: GraphicsPoint[];
}
let ui: Ui = { placing: null, tool: 'select', selected: null, side: 'deck', draft: [] };
let past: GraphicsSettings[] = [];
let future: GraphicsSettings[] = [];
let lastKey: string | null = null;
let lastAt = 0;
/** The design we last wrote ourselves; anything else in the document came from outside. */
let known: GraphicsSettings = boardStore.getState().graphics;

const compute = (): GraphicsUiState => ({
  design: boardStore.getState().graphics,
  ...ui,
  canUndo: past.length > 0,
  canRedo: future.length > 0,
});
let snapshot: GraphicsUiState = compute();
const listeners = new Set<() => void>();
const refresh = (): void => {
  const next = compute();
  const same =
    next.design === snapshot.design &&
    next.placing === snapshot.placing &&
    next.tool === snapshot.tool &&
    next.selected === snapshot.selected &&
    next.side === snapshot.side &&
    next.draft === snapshot.draft &&
    next.canUndo === snapshot.canUndo &&
    next.canRedo === snapshot.canRedo;
  if (same) return;
  snapshot = next;
  listeners.forEach((l) => l());
};

// The document changes underneath us when a board is opened or restored: that is a
// different design, so the history of the old one no longer applies.
boardStore.subscribe(() => {
  const d = boardStore.getState().graphics;
  if (d !== known) {
    known = d;
    past = [];
    future = [];
    lastKey = null;
    ui = { ...ui, placing: null, selected: null, draft: [] };
  }
  refresh();
});

const setUi = (next: Partial<Ui>): void => {
  ui = { ...ui, ...next };
  refresh();
};

/** Write a new design, recording the one it replaces. `key` merges rapid same-thing edits. */
const setDesign = (design: GraphicsSettings, next: Partial<Ui> = {}, key?: string): void => {
  const prev = boardStore.getState().graphics;
  if (design !== prev) {
    const now = Date.now();
    const merge = key !== undefined && key === lastKey && now - lastAt < COALESCE_MS;
    if (!merge) {
      past = [...past, prev].slice(-HISTORY_LIMIT);
    }
    future = [];
    lastKey = key ?? null;
    lastAt = now;
    known = design;
    boardStore.getState().setGraphics(design);
  }
  ui = { ...ui, ...next };
  refresh();
};

let counter = 0;
const newId = (p: string): string => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`;

const design = (): GraphicsSettings => boardStore.getState().graphics;
const layerOf = (id: string): Layer | undefined => design().layers.find((l) => l.id === id);

/** A change to any layer: the fields common to all of them, or those of one kind. */
export type LayerPatch = Partial<Omit<Stripe, 'kind'>> & Partial<Omit<Decal, 'kind'>>;

/** What can still change on a locked layer: the lock itself, its visibility and its name. */
const LOCKED_OK = new Set(['locked', 'visible', 'name']);
const allowed = (l: Layer, patch: LayerPatch): boolean =>
  !l.locked || Object.keys(patch).every((k) => LOCKED_OK.has(k));

const withLayers = (layers: readonly Layer[]): GraphicsSettings => ({
  ...design(),
  layers: layers as Layer[],
});
const mapLayer = (id: string, f: (l: Layer) => Layer): Layer[] =>
  design().layers.map((l) => (l.id === id ? f(l) : l));

const countOf = (pred: (l: Layer) => boolean): number => design().layers.filter(pred).length;
const isImage = (l: Layer): boolean => isDecal(l) && l.shape === 'image';

/** Put a new layer on top of the stack and select it. */
const pushLayer = (layer: Layer, next: Partial<Ui> = {}): void => {
  const d = design();
  setDesign(
    { ...d, enabled: true, layers: [...d.layers, layer] },
    { selected: layer.id, side: layer.side, ...next },
  );
};

export const graphicsStore = {
  get: (): GraphicsUiState => snapshot,
  /** Replace the whole design (a preset, an import). */
  setDesign(next: GraphicsSettings): void {
    setDesign(next, { selected: null, draft: [], placing: null });
  },
  patch(patch: Partial<GraphicsSettings>, key?: string): void {
    setDesign({ ...design(), ...patch }, {}, key);
  },
  undo(): void {
    const prev = past[past.length - 1];
    if (!prev) return;
    future = [design(), ...future].slice(0, HISTORY_LIMIT);
    past = past.slice(0, -1);
    lastKey = null;
    known = prev;
    boardStore.getState().setGraphics(prev);
    setUi({ selected: selectionStillThere(prev), draft: [], placing: null });
  },
  redo(): void {
    const next = future[0];
    if (!next) return;
    past = [...past, design()].slice(-HISTORY_LIMIT);
    future = future.slice(1);
    lastKey = null;
    known = next;
    boardStore.getState().setGraphics(next);
    setUi({ selected: selectionStillThere(next), draft: [], placing: null });
  },

  setTool(tool: GraphicsTool): void {
    setUi({ tool, draft: [], placing: null });
  },
  setSide(side: GraphicsSide): void {
    setUi({ side, draft: [] });
  },
  /** Select a layer (and show the face it is on), or nothing. */
  select(id: GraphicsSelection): void {
    const l = id ? layerOf(id) : undefined;
    setUi({ selected: l ? l.id : null, placing: null, ...(l ? { side: l.side, draft: [] } : {}) });
  },

  // Editing layers: one set of actions for every kind.
  updateLayer(id: string, patch: LayerPatch): void {
    const l = layerOf(id);
    if (!l || !allowed(l, patch)) return;
    graphicsStore.patch(
      { layers: mapLayer(id, (x) => ({ ...x, ...patch }) as Layer) },
      `layer:${id}:${Object.keys(patch).join(',')}`,
    );
  },
  removeLayer(id: string): void {
    const l = layerOf(id);
    if (!l || l.locked) return;
    setDesign(withLayers(design().layers.filter((x) => x.id !== id)), {
      placing: ui.placing === id ? null : ui.placing,
      selected: ui.selected === id ? null : ui.selected,
    });
  },
  duplicateLayer(id: string): void {
    const next = duplicateLayer(design().layers, id, newId('l'));
    if (next === design().layers) return;
    const at = next.findIndex((l) => l.id === id);
    setDesign(withLayers(next), { selected: next[at + 1]!.id });
  },
  moveLayer(id: string, move: LayerMove): void {
    const l = layerOf(id);
    if (!l || l.locked) return;
    // Steps are counted among the layers of the same face, the ones the list shows.
    const next = moveLayer(design().layers, id, move, (x) => x.side === l.side);
    if (next !== design().layers) setDesign(withLayers(next));
  },
  toggleVisible(id: string): void {
    const l = layerOf(id);
    if (l) graphicsStore.updateLayer(id, { visible: !l.visible });
  },
  toggleLocked(id: string): void {
    const l = layerOf(id);
    if (l) graphicsStore.updateLayer(id, { locked: !l.locked });
  },

  // Stripes, borders and pinlines.
  addStripe(patch: Partial<Omit<Stripe, 'kind'>> = {}): string | null {
    if (countOf(isStripe) >= MAX_STRIPES || design().layers.length >= MAX_LAYERS) return null;
    const s = makeStripe({ id: newId('s'), side: ui.side, ...patch });
    pushLayer(s);
    return s.id;
  },
  addBorder(): string | null {
    return graphicsStore.addStripe({ guide: 'outline', inset: 2, width: 2 });
  },
  /** A thin wrapper kept for the callers that know the kind. */
  updateStripe(id: string, patch: Partial<Omit<Stripe, 'kind'>>): void {
    graphicsStore.updateLayer(id, patch);
  },

  // The pinstripe tool: points accumulate in a draft, then become one `custom` stripe.
  addDraftPoint(p: GraphicsPoint): void {
    if (ui.draft.length >= MAX_PINLINE_POINTS) return;
    const r = (v: number) => Math.round(v * 10) / 10;
    setUi({ draft: [...ui.draft, { x: r(p.x), y: r(p.y) }] });
  },
  undoDraftPoint(): void {
    setUi({ draft: ui.draft.slice(0, -1) });
  },
  cancelDraft(): void {
    setUi({ draft: [] });
  },
  /** Turn the draft into a pinline. Fewer than two points draws nothing, so it is dropped. */
  commitDraft(): void {
    const points = ui.draft;
    if (
      points.length < 2 ||
      countOf(isStripe) >= MAX_STRIPES ||
      design().layers.length >= MAX_LAYERS
    ) {
      setUi({ draft: [] });
      return;
    }
    const s = makeStripe({
      id: newId('s'),
      side: ui.side,
      guide: 'custom',
      points,
      width: 0.4,
      color: '#d62828',
    });
    pushLayer(s, { draft: [] });
  },

  // Decals and logos.
  canAddDecal(image: boolean): boolean {
    if (design().layers.length >= MAX_LAYERS || countOf(isDecal) >= MAX_DECALS) return false;
    return !image || countOf(isImage) < MAX_IMAGE_DECALS;
  },
  addDecal(length: number, patch: Partial<Omit<Decal, 'kind'>> = {}, arm = true): string | null {
    if (!graphicsStore.canAddDecal(patch.shape === 'image')) return null;
    const decal = makeDecal({
      id: newId('d'),
      side: ui.side,
      x: Math.round(length / 2),
      size: 12,
      ...patch,
    });
    // Armed straight away: the natural next move is to click where it should go.
    pushLayer(decal, { placing: arm ? decal.id : null, tool: 'select', draft: [] });
    return decal.id;
  },
  updateDecal(id: string, patch: Partial<Omit<Decal, 'kind'>>): void {
    graphicsStore.updateLayer(id, patch);
  },
  /** Move a decal while it is dragged on the flat canvas (one undo step per drag). */
  moveDecal(id: string, x: number, y: number): void {
    graphicsStore.updateLayer(id, {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
    });
  },
  arm(id: string | null): void {
    const l = id ? layerOf(id) : undefined;
    setUi({ placing: l && !l.locked ? l.id : null });
  },
  /** A click on the board while a decal is armed. */
  place(p: { x: number; y: number; side: GraphicsSide }): void {
    const id = ui.placing;
    const l = id ? layerOf(id) : undefined;
    if (!id || !l || l.locked) {
      setUi({ placing: null });
      return;
    }
    setDesign(
      withLayers(
        mapLayer(
          id,
          (x) =>
            ({
              ...x,
              x: Math.round(p.x * 10) / 10,
              y: Math.round(p.y * 10) / 10,
              side: p.side,
            }) as Layer,
        ),
      ),
      { placing: null, side: p.side },
    );
  },
};

const selectionStillThere = (d: GraphicsSettings): GraphicsSelection => {
  const s = ui.selected;
  return s && d.layers.some((l) => l.id === s) ? s : null;
};

export const useGraphics = (): GraphicsUiState =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
