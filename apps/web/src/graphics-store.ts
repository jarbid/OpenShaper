// SPDX-License-Identifier: GPL-3.0-or-later
import {
  MAX_DECALS,
  MAX_STRIPES,
  type Decal,
  type GraphicsSettings,
  type GraphicsSide,
  type Stripe,
} from '@openshaper/kernel';
import { boardStore } from './store';
import { useSyncExternalStore } from 'react';

/**
 * The graphics panel's editing actions and its own UI state (open, armed decal).
 *
 * The design itself is part of the board document: it lives in `boardStore.graphics`
 * (saved in `.board.json`, restored with the board, cleared when another board loads).
 * This module owns only what is *not* the document, and the one place that edits it, so
 * the panel, the 3D pane and the file paths all read a single source.
 *
 * An external store, not AppShell state: the panel edits continuously and only the
 * panel and the 3D pane read it.
 */
export interface GraphicsUiState {
  design: GraphicsSettings;
  /** The panel is open. */
  open: boolean;
  /** Armed decal: the next click on the board moves it there. */
  placing: string | null;
}

let ui = { open: false, placing: null as string | null };
let snapshot: GraphicsUiState = { design: boardStore.getState().graphics, ...ui };
const listeners = new Set<() => void>();
const refresh = (): void => {
  const design = boardStore.getState().graphics;
  if (design === snapshot.design && ui.open === snapshot.open && ui.placing === snapshot.placing) {
    return;
  }
  snapshot = { design, ...ui };
  listeners.forEach((l) => l());
};
// The document changes underneath us when a board is opened or restored.
boardStore.subscribe(refresh);

const setUi = (next: Partial<typeof ui>): void => {
  ui = { ...ui, ...next };
  refresh();
};
const setDesign = (design: GraphicsSettings, next: Partial<typeof ui> = {}): void => {
  ui = { ...ui, ...next };
  boardStore.getState().setGraphics(design);
  refresh();
};
const state = (): GraphicsUiState => snapshot;

let counter = 0;
const newId = (p: string): string => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`;

export const graphicsStore = {
  get: state,
  setDesign(design: GraphicsSettings): void {
    setDesign(design);
  },
  patch(patch: Partial<GraphicsSettings>): void {
    setDesign({ ...snapshot.design, ...patch });
  },
  setOpen(open: boolean): void {
    setUi({ open, placing: open ? ui.placing : null });
  },
  addStripe(): void {
    const d = snapshot.design;
    if (d.stripes.length >= MAX_STRIPES) return;
    const s: Stripe = {
      id: newId('s'),
      side: 'deck',
      rails: 'both',
      inset: 3,
      width: 2,
      color: '#1f6fb2',
    };
    setDesign({ ...d, enabled: true, stripes: [...d.stripes, s] });
  },
  updateStripe(id: string, patch: Partial<Stripe>): void {
    graphicsStore.patch({
      stripes: snapshot.design.stripes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  },
  removeStripe(id: string): void {
    graphicsStore.patch({ stripes: snapshot.design.stripes.filter((s) => s.id !== id) });
  },
  addDecal(length: number): void {
    const d = snapshot.design;
    if (d.decals.length >= MAX_DECALS) return;
    const decal: Decal = {
      id: newId('d'),
      side: 'deck',
      shape: 'circle',
      x: Math.round(length / 2),
      y: 0,
      size: 12,
      aspect: 1,
      rotation: 0,
      color: '#d62828',
      text: '',
    };
    // Armed straight away: the natural next move is to click where it should go.
    setDesign({ ...d, enabled: true, decals: [...d.decals, decal] }, { placing: decal.id });
  },
  updateDecal(id: string, patch: Partial<Decal>): void {
    graphicsStore.patch({
      decals: snapshot.design.decals.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    });
  },
  removeDecal(id: string): void {
    const d = snapshot.design;
    setDesign(
      { ...d, decals: d.decals.filter((x) => x.id !== id) },
      { placing: ui.placing === id ? null : ui.placing },
    );
  },
  arm(id: string | null): void {
    setUi({ placing: id });
  },
  /** A click on the board while a decal is armed. */
  place(p: { x: number; y: number; side: GraphicsSide }): void {
    const id = ui.placing;
    if (!id) return;
    const d = snapshot.design;
    setDesign(
      {
        ...d,
        decals: d.decals.map((x) =>
          x.id === id
            ? { ...x, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, side: p.side }
            : x,
        ),
      },
      { placing: null },
    );
  },
};

export const useGraphics = (): GraphicsUiState =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, state);
