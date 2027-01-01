/**
 * Which panes each analysis overlay draws in, and whether the panes on screen can show
 * it. Session recordings (Dec 2026) caught people ticking Center of mass or Grid &
 * guides over and over while the 3D or cross-section pane filled the screen: the
 * overlay turned on, nothing visible changed, so they clicked again. The overlay was
 * working; it simply lives in a pane that was not showing.
 */
import type { OverlayToggles } from './Sidebar';
import type { EditorKind, SplitPaneKind, View } from './view-toolkit';
import type { SplitPanes } from './view-state';

export type OverlayKey = keyof OverlayToggles;

const ALL_2D: readonly EditorKind[] = ['outline', 'rocker', 'crossSection'];
const LONGITUDINAL: readonly EditorKind[] = ['outline', 'rocker'];

/** Mirrors `overlaysFor` in App.tsx: CoM and volume distribution are length-axis only. */
export const OVERLAY_PANES: Readonly<Record<OverlayKey, readonly EditorKind[]>> = {
  grid: ALL_2D,
  comb: ALL_2D,
  tunni: ALL_2D,
  com: LONGITUDINAL,
  dist: LONGITUDINAL,
};

export const OVERLAY_LABELS: Readonly<Record<OverlayKey, string>> = {
  grid: 'Grid & guides',
  comb: 'Curvature comb',
  com: 'Center of mass',
  dist: 'Volume distribution',
  tunni: 'Tunni controls',
};

/** The panes a layout puts on screen. Quad shows all four. */
export function panesOnScreen(view: View, split: SplitPanes): readonly SplitPaneKind[] {
  if (view === 'quad') return ['outline', 'rocker', 'crossSection', '3d'];
  if (view === 'split') return [split.top, split.bottom];
  return [view];
}

/** True when at least one pane on screen draws this overlay. */
export function overlayShowsIn(key: OverlayKey, panes: readonly SplitPaneKind[]): boolean {
  return OVERLAY_PANES[key].some((kind) => panes.includes(kind));
}

/** "the Outline and Rocker views" or "the 2D views", for a hint or a toast. */
export function overlayWhere(key: OverlayKey): string {
  return OVERLAY_PANES[key].length === ALL_2D.length
    ? 'the 2D views (Outline, Rocker, Cross-section)'
    : 'the Outline and Rocker views';
}

/** The toast shown when an overlay is switched on where it cannot be seen. */
export function overlayOffscreenMessage(key: OverlayKey): string {
  return `${OVERLAY_LABELS[key]} is on. It shows in ${overlayWhere(key)}.`;
}
