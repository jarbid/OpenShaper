// SPDX-License-Identifier: GPL-3.0-or-later
import {
  MAX_DECALS,
  MAX_IMAGE_DECALS,
  MAX_PINLINE_POINTS,
  MAX_STRIPES,
  makeDecal,
  makeStripe,
  type Decal,
  type GraphicsPoint,
  type GraphicsSettings,
  type GraphicsSide,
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
export type GraphicsSelection = { kind: 'decal' | 'stripe'; id: string } | null;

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
const mapDecals = (id: string, f: (d: Decal) => Decal) =>
  design().decals.map((d) => (d.id === id ? f(d) : d));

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
  select(selected: GraphicsSelection): void {
    setUi({ selected, placing: null });
  },

  // Stripes, borders and pinlines.
  addStripe(patch: Partial<Stripe> = {}): string | null {
    const d = design();
    if (d.stripes.length >= MAX_STRIPES) return null;
    const s = makeStripe({ id: newId('s'), side: ui.side, ...patch });
    setDesign(
      { ...d, enabled: true, stripes: [...d.stripes, s] },
      {
        selected: { kind: 'stripe', id: s.id },
      },
    );
    return s.id;
  },
  addBorder(): string | null {
    return graphicsStore.addStripe({ guide: 'outline', inset: 2, width: 2 });
  },
  updateStripe(id: string, patch: Partial<Stripe>): void {
    graphicsStore.patch(
      { stripes: design().stripes.map((s) => (s.id === id ? { ...s, ...patch } : s)) },
      `stripe:${id}:${Object.keys(patch).join(',')}`,
    );
  },
  removeStripe(id: string): void {
    setDesign(
      { ...design(), stripes: design().stripes.filter((s) => s.id !== id) },
      { selected: ui.selected?.id === id ? null : ui.selected },
    );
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
    if (points.length < 2) {
      setUi({ draft: [] });
      return;
    }
    const d = design();
    if (d.stripes.length >= MAX_STRIPES) {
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
    setDesign(
      { ...d, enabled: true, stripes: [...d.stripes, s] },
      { draft: [], selected: { kind: 'stripe', id: s.id } },
    );
  },

  // Decals and logos.
  canAddDecal(image: boolean): boolean {
    const d = design();
    if (d.decals.length >= MAX_DECALS) return false;
    return !image || d.decals.filter((x) => x.shape === 'image').length < MAX_IMAGE_DECALS;
  },
  addDecal(length: number, patch: Partial<Decal> = {}, arm = true): string | null {
    const d = design();
    if (!graphicsStore.canAddDecal(patch.shape === 'image')) return null;
    const decal = makeDecal({
      id: newId('d'),
      side: ui.side,
      x: Math.round(length / 2),
      size: 12,
      ...patch,
    });
    setDesign(
      { ...d, enabled: true, decals: [...d.decals, decal] },
      // Armed straight away: the natural next move is to click where it should go.
      {
        selected: { kind: 'decal', id: decal.id },
        placing: arm ? decal.id : null,
        tool: 'select',
        draft: [],
      },
    );
    return decal.id;
  },
  updateDecal(id: string, patch: Partial<Decal>): void {
    graphicsStore.patch(
      { decals: mapDecals(id, (d) => ({ ...d, ...patch })) },
      `decal:${id}:${Object.keys(patch).join(',')}`,
    );
  },
  removeDecal(id: string): void {
    setDesign(
      { ...design(), decals: design().decals.filter((x) => x.id !== id) },
      {
        placing: ui.placing === id ? null : ui.placing,
        selected: ui.selected?.id === id ? null : ui.selected,
      },
    );
  },
  /** Move a decal while it is dragged on the flat canvas (one undo step per drag). */
  moveDecal(id: string, x: number, y: number): void {
    graphicsStore.patch(
      {
        decals: mapDecals(id, (d) => ({
          ...d,
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
        })),
      },
      `drag:${id}`,
    );
  },
  arm(id: string | null): void {
    setUi({ placing: id });
  },
  /** A click on the board while a decal is armed. */
  place(p: { x: number; y: number; side: GraphicsSide }): void {
    const id = ui.placing;
    if (!id) return;
    setDesign(
      {
        ...design(),
        decals: mapDecals(id, (x) => ({
          ...x,
          x: Math.round(p.x * 10) / 10,
          y: Math.round(p.y * 10) / 10,
          side: p.side,
        })),
      },
      { placing: null, side: p.side },
    );
  },
};

const selectionStillThere = (d: GraphicsSettings): GraphicsSelection => {
  const s = ui.selected;
  if (!s) return null;
  const list = s.kind === 'decal' ? d.decals : d.stripes;
  return list.some((x) => x.id === s.id) ? s : null;
};

export const useGraphics = (): GraphicsUiState =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
