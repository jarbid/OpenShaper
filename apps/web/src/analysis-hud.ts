// SPDX-License-Identifier: GPL-3.0-or-later
import type { AnalysisInfo, AnalysisProbe } from '@openshaper/render3d';
import { useSyncExternalStore } from 'react';

/**
 * Live surface-analysis readouts (legend scale, hover value, validity summary).
 *
 * A tiny external store rather than AppShell state: the hover probe fires every few
 * tens of milliseconds, and AppShell re-renders are exactly what the 3D pane is memo'd
 * against. Only the HUD subscribes.
 */
export interface ValiditySummary {
  boundaryEdges: number;
  nonManifoldEdges: number;
  inconsistentEdges: number;
  zeroAreaTriangles: number;
}

interface HudState {
  info: AnalysisInfo | null;
  refined: boolean;
  probe: AnalysisProbe | null;
  validity: ValiditySummary | null;
}

let state: HudState = { info: null, refined: false, probe: null, validity: null };
const listeners = new Set<() => void>();
const emit = (): void => listeners.forEach((l) => l());

export const analysisHud = {
  setInfo(info: AnalysisInfo | null): void {
    state = { ...state, info };
    emit();
  },
  setProbe(probe: AnalysisProbe | null): void {
    state = { ...state, probe };
    emit();
  },
  setValidity(v: ValiditySummary | null): void {
    state = {
      ...state,
      validity: v && {
        boundaryEdges: v.boundaryEdges,
        nonManifoldEdges: v.nonManifoldEdges,
        inconsistentEdges: v.inconsistentEdges,
        zeroAreaTriangles: v.zeroAreaTriangles,
      },
    };
    emit();
  },
  get: (): HudState => state,
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export const useAnalysisHud = (): HudState =>
  useSyncExternalStore(analysisHud.subscribe, analysisHud.get);

/** "closed" only when nothing is open, shared or mis-wound; zero-area slivers are noted. */
export function validityVerdict(v: ValiditySummary): { ok: boolean; text: string } {
  const problems: string[] = [];
  if (v.boundaryEdges) problems.push(`${v.boundaryEdges} open`);
  if (v.nonManifoldEdges) problems.push(`${v.nonManifoldEdges} non-manifold`);
  if (v.inconsistentEdges) problems.push(`${v.inconsistentEdges} mis-wound`);
  if (problems.length) return { ok: false, text: problems.join(' · ') };
  return {
    ok: true,
    text: v.zeroAreaTriangles ? `closed · ${v.zeroAreaTriangles} zero-area` : 'closed',
  };
}
