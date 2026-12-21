// SPDX-License-Identifier: GPL-3.0-or-later
import {
  DEFAULT_GRAPHICS,
  MAX_DECALS,
  MAX_STRIPES,
  sanitizeGraphics,
  type Decal,
  type GraphicsSettings,
  type GraphicsSide,
  type Stripe,
} from '@openshaper/render3d/graphics-settings';
import { useSyncExternalStore } from 'react';
import { readStored, writeStored } from './persisted';

/**
 * The presentation design and its panel state. An external store, not AppShell state: the
 * panel edits it continuously and only the panel and the 3D pane read it.
 *
 * The design is remembered in this browser (localStorage), not written into `.board.json`
 * or any export: it is a presentation aid, and adding it to the board file would change
 * the file's bytes (see PROPOSALS.md).
 */
const KEY = 'bs.graphics';

export interface GraphicsUiState {
  design: GraphicsSettings;
  /** The panel is open. */
  open: boolean;
  /** Armed decal: the next click on the board moves it there. */
  placing: string | null;
}

let state: GraphicsUiState = {
  design: readStored(KEY, DEFAULT_GRAPHICS, sanitizeGraphics),
  open: false,
  placing: null,
};
const listeners = new Set<() => void>();
const set = (next: GraphicsUiState, persist = true): void => {
  state = next;
  if (persist) writeStored(KEY, next.design);
  listeners.forEach((l) => l());
};

let counter = 0;
const newId = (p: string): string => `${p}${Date.now().toString(36)}${(counter++).toString(36)}`;

export const graphicsStore = {
  get: (): GraphicsUiState => state,
  setDesign(design: GraphicsSettings): void {
    set({ ...state, design });
  },
  patch(patch: Partial<GraphicsSettings>): void {
    set({ ...state, design: { ...state.design, ...patch } });
  },
  setOpen(open: boolean): void {
    set({ ...state, open, placing: open ? state.placing : null }, false);
  },
  addStripe(): void {
    if (state.design.stripes.length >= MAX_STRIPES) return;
    const s: Stripe = {
      id: newId('s'),
      side: 'deck',
      rails: 'both',
      inset: 3,
      width: 2,
      color: '#1f6fb2',
    };
    set({
      ...state,
      design: { ...state.design, enabled: true, stripes: [...state.design.stripes, s] },
    });
  },
  updateStripe(id: string, patch: Partial<Stripe>): void {
    graphicsStore.patch({
      stripes: state.design.stripes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  },
  removeStripe(id: string): void {
    graphicsStore.patch({ stripes: state.design.stripes.filter((s) => s.id !== id) });
  },
  addDecal(length: number): void {
    if (state.design.decals.length >= MAX_DECALS) return;
    const d: Decal = {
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
    set({
      ...state,
      design: { ...state.design, enabled: true, decals: [...state.design.decals, d] },
      placing: d.id,
    });
  },
  updateDecal(id: string, patch: Partial<Decal>): void {
    graphicsStore.patch({
      decals: state.design.decals.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    });
  },
  removeDecal(id: string): void {
    set({
      ...state,
      design: { ...state.design, decals: state.design.decals.filter((d) => d.id !== id) },
      placing: state.placing === id ? null : state.placing,
    });
  },
  arm(id: string | null): void {
    set({ ...state, placing: id }, false);
  },
  /** A click on the board while a decal is armed. */
  place(p: { x: number; y: number; side: GraphicsSide }): void {
    const id = state.placing;
    if (!id) return;
    set({
      ...state,
      design: {
        ...state.design,
        decals: state.design.decals.map((d) =>
          d.id === id
            ? { ...d, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, side: p.side }
            : d,
        ),
      },
      placing: null,
    });
  },
};

export const useGraphics = (): GraphicsUiState =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
