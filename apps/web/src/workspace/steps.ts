// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The workspace's steps, as data: the design list, the keys that choose a step and what each step draws.
 *
 * This is the one place a step is defined. The list (`DesignList.tsx`), the keys (`shortcuts.ts`
 * derives `STEP_KEYS` from it), the drawing (`App.tsx` builds the pane a step names) and the tap on the board
 * (`tap-step.ts`) all read it, so adding a step is one entry here, a panel in `StepPanelSlot.tsx` and what the
 * list says of it in `step-choices.ts`.
 *
 * Under the steps is one entry that is not one: Build, the foam, the glass and the board's details. It takes the
 * editor panel and leaves the drawing as it is.
 *
 * Icons are here because the list is the only thing that draws them and a step without one would be half defined.
 */
import { Layers, type LucideIcon } from 'lucide-react';
import type { EditorKind } from '../view-toolkit';
import { STEPS, type StepId } from './step-list';

export type { StepId };

/** Everything the design list offers: the steps, and Build. */
export type EntryId = StepId | 'build';

/**
 * The curve of a station the cross-section drawing edits for a step: the deck's, the bottom's, or
 * none (the closed section alone, nothing editable).
 */
export type StepCurve = 'deck' | 'bottom' | null;

/** What a step's drawing shows. */
export interface StepDrawing {
  /**
   * The editor that draws it (`EditorPane`'s `kind`), or the rail map (`RailsStep`), which is not an
   * editor pane: it is the Rails step's own drawing.
   */
  readonly editor: EditorKind | 'railMap';
  /** The drawing's heading. */
  readonly title: string;
  /** Cross-section drawings only: the curve it edits, in place of the saved Deck | Bottom choice. */
  readonly curve?: StepCurve;
}

/** An entry of the design list. */
export interface WorkspaceEntry {
  readonly id: EntryId;
  readonly label: string;
  readonly icon: LucideIcon;
}

export interface DesignStep extends WorkspaceEntry {
  readonly id: StepId;
  /** The key that chooses it while the workspace shows. */
  readonly key: string;
  readonly drawing: StepDrawing;
}

/** What each step draws. */
const DRAWINGS: Readonly<Record<StepId, StepDrawing>> = {
  outline: { editor: 'outline', title: 'Outline' },
  tail: { editor: 'outline', title: 'Outline: tail' },
  rocker: { editor: 'rocker', title: 'Rocker and foil' },
  deck: { editor: 'crossSection', title: 'Cross-section: deck', curve: 'deck' },
  bottom: { editor: 'crossSection', title: 'Cross-section: bottom', curve: 'bottom' },
  rails: { editor: 'railMap', title: 'Rail map' },
  fins: { editor: 'outline', title: 'Outline: fins' },
};

/**
 * The design steps, in the order a shaper works: the plan first, the outline and then its tail, and after it the
 * profile and what is shaped across the board.
 */
export const DESIGN_STEPS: readonly DesignStep[] = STEPS.map((step) => ({
  ...step,
  drawing: DRAWINGS[step.id],
}));

/** Under the design steps: not shaping, but what the board is made of and who it is for. */
export const BUILD_ENTRY: WorkspaceEntry = { id: 'build', label: 'Build', icon: Layers };

/** The whole list, in order. */
export const WORKSPACE_ENTRIES: readonly WorkspaceEntry[] = [...DESIGN_STEPS, BUILD_ENTRY];

export const DEFAULT_STEP: StepId = 'outline';

const STEP_IDS: readonly string[] = DESIGN_STEPS.map((s) => s.id);

export const isStepId = (v: unknown): v is StepId => typeof v === 'string' && STEP_IDS.includes(v);

export function stepById(id: StepId): DesignStep {
  const found = DESIGN_STEPS.find((s) => s.id === id);
  if (!found) throw new Error(`Unknown workspace step: ${id}`);
  return found;
}
