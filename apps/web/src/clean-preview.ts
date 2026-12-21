// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The new geometry engine's preview (docs/design/live-engine-plan.md): whether it is offered, whether it is
 * the one in use, and what its surface measures.
 *
 * It is offered in a page opened with `?engine=clean`, which starts on it; a switch over the board turns to
 * the current engine and back. Nothing is saved: the next visit is the current engine again. While it is in
 * use the board *is* its surface: the 3D view, the sections and the volume, area and balance are read off
 * the one build, and what cannot be is absent, never the current engine's. The switch goes with the
 * current engine at the swap.
 */
import { useSyncExternalStore } from 'react';
import { cleanFromSearch } from './nurbs-flag';
import type { MeshMeasure } from './workers/nurbs-protocol';

/** The measures of the board on screen, for the load ({@link loadCount}) they were read from. */
export interface CleanMeasures extends MeshMeasure {
  readonly loadCount: number;
}

let chosen = true;
let measures: CleanMeasures | null = null;
const listeners = new Set<() => void>();
const emit = (): void => {
  for (const l of [...listeners]) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Turn to the new engine, or back to the current one. */
export function chooseClean(on: boolean): void {
  if (chosen === on) return;
  chosen = on;
  emit();
}

/** The layer over the 3D view reports what its surface measures; null when the board has none. */
export function publishCleanMeasures(next: CleanMeasures | null): void {
  if (measures === next) return;
  measures = next;
  emit();
}

const noSubscribe = () => () => {};

/** Whether the new engine is offered in this page, and whether it is the one in use. */
export function useCleanPreview(): { readonly offered: boolean; readonly on: boolean } {
  const offered = useSyncExternalStore(
    noSubscribe,
    () => cleanFromSearch(window.location.search),
    () => false,
  );
  const on = useSyncExternalStore(
    subscribe,
    () => chosen,
    () => true,
  );
  return { offered, on: offered && on };
}

/** What the new engine's surface measures; null while there is none, or none for the board of `loadCount`. */
export function useCleanMeasures(loadCount: number): CleanMeasures | null {
  const m = useSyncExternalStore(
    subscribe,
    () => measures,
    () => null,
  );
  return m && m.loadCount === loadCount ? m : null;
}

/** Forget the choice and the measures (tests). */
export function resetCleanPreview(): void {
  chosen = true;
  measures = null;
}
