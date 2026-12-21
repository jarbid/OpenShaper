// SPDX-License-Identifier: GPL-3.0-or-later
import type { Pose } from './pose';

/** A recorded view: the pose and the orthographic scale it was framed at. */
export interface ViewEntry {
  pose: Pose;
  scale: number;
}

export interface ViewHistory {
  past: ViewEntry[];
  present: ViewEntry | null;
  future: ViewEntry[];
}

export const MAX_HISTORY = 50;
export const EMPTY_HISTORY: ViewHistory = { past: [], present: null, future: [] };

const near = (a: readonly number[], b: readonly number[], eps: number): boolean =>
  a.every((v, i) => Math.abs(v - b[i]!) <= eps);

/** Whether two views are the same to within a negligible difference. */
export function sameView(a: ViewEntry, b: ViewEntry, eps = 1e-6): boolean {
  return (
    near(a.pose.position, b.pose.position, eps) &&
    near(a.pose.target, b.pose.target, eps) &&
    near(a.pose.up, b.pose.up, eps) &&
    Math.abs(a.scale - b.scale) <= eps * Math.max(1, a.scale)
  );
}

export type HistoryAction =
  | { type: 'push'; entry: ViewEntry }
  | { type: 'back' }
  | { type: 'forward' };

/**
 * Bounded back/forward history of settled views. Pushing a view equal to the current one is
 * a no-op; pushing a new one clears the forward stack; the past is capped at `MAX_HISTORY`.
 */
export function historyReducer(state: ViewHistory, action: HistoryAction): ViewHistory {
  switch (action.type) {
    case 'push': {
      if (!state.present) return { past: [], present: action.entry, future: [] };
      if (sameView(state.present, action.entry)) return state;
      const past = [...state.past, state.present].slice(-MAX_HISTORY);
      return { past, present: action.entry, future: [] };
    }
    case 'back': {
      if (state.past.length === 0 || !state.present) return state;
      const past = state.past.slice(0, -1);
      return {
        past,
        present: state.past[state.past.length - 1]!,
        future: [state.present, ...state.future],
      };
    }
    case 'forward': {
      if (state.future.length === 0 || !state.present) return state;
      const [next, ...future] = state.future;
      return { past: [...state.past, state.present], present: next!, future };
    }
  }
}
