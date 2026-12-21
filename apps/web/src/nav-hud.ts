// SPDX-License-Identifier: GPL-3.0-or-later
import type { NavState, NavView } from '@openshaper/render3d';
import { useSyncExternalStore } from 'react';

/**
 * Live 3D navigation readouts (zoom %, history flags). An external store, not AppShell
 * state: the view reports on every camera frame, and only the nav bar listens. The live
 * camera view is kept off the snapshot (it changes constantly) and read on demand.
 */
export interface NavHudState {
  percent: number;
  canBack: boolean;
  canForward: boolean;
  pivotSet: boolean;
}

let state: NavHudState = { percent: 100, canBack: false, canForward: false, pivotSet: false };
let liveView: NavView | null = null;
const listeners = new Set<() => void>();

export const navHud = {
  set(s: NavState): void {
    liveView = s.view;
    if (
      s.percent === state.percent &&
      s.canBack === state.canBack &&
      s.canForward === state.canForward &&
      s.pivotSet === state.pivotSet
    )
      return;
    state = {
      percent: s.percent,
      canBack: s.canBack,
      canForward: s.canForward,
      pivotSet: s.pivotSet,
    };
    listeners.forEach((l) => l());
  },
  /** The camera as it is now, for "save this view". */
  currentView: (): NavView | null => liveView,
};

export const useNavHud = (): NavHudState =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );

/** Pixels the app's own panels cover on each edge of the 3D canvas, for panel-aware fit. */
export function measureInsets(container: HTMLElement): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  const c = container.getBoundingClientRect();
  const out = { left: 0, right: 0, top: 0, bottom: 0 };
  container.querySelectorAll<HTMLElement>('[data-nav-obstruction]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    switch (el.dataset.navObstruction) {
      case 'left':
        out.left = Math.max(out.left, r.right - c.left + 8);
        break;
      case 'right':
        out.right = Math.max(out.right, c.right - r.left + 8);
        break;
      case 'top':
        out.top = Math.max(out.top, r.bottom - c.top + 8);
        break;
      case 'bottom':
        out.bottom = Math.max(out.bottom, c.bottom - r.top + 8);
        break;
    }
  });
  return out;
}
