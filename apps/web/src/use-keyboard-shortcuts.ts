import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { getTargetSpline, nextRefPointId } from '@openshaper/store';
import { isTextEntry, matches, SHORTCUTS, STEP_KEYS, VIEW_KEYS } from './shortcuts';
import { activeStore } from './store';
import type { View } from './view-toolkit';
import type { StepId } from './workspace/steps';
import { VIEW_ONLY_SHORTCUTS } from './workspace/view-only';

/**
 * Global editor keyboard shortcuts.
 *
 * The chords themselves live in `shortcuts.ts` so the docs page, the tooltips and
 * this handler can't drift apart; this module only maps a shortcut id to what it
 * does. Adding a shortcut means adding a row there and a case here.
 *
 * Save goes through `onSave`, the same path as File > Save, so it records the
 * save and refreshes Open recent like the menu does.
 *
 * The number keys are the view tabs' while the tabbed layout shows and the workspace's design
 * steps while `workspace` is on; only the table's rows for the layout on screen are live. In the
 * view-only layout nothing is edited and there are no views or steps, so only the chords that are
 * not about either (`VIEW_ONLY_SHORTCUTS`) are live.
 */
export function useKeyboardShortcuts({
  setView,
  setStep,
  workspace = false,
  viewOnly = false,
  setCsIndex,
  onSave,
  onCommandPalette,
  clearSectionFocus,
}: {
  /** Switching is gated by layout tier, so this is the app's `selectView`, not a raw setter. */
  setView: (view: View) => void;
  /** Choose a design step (the workspace's number keys). Pass a stable function. */
  setStep?: (step: StepId) => void;
  /** The workspace is showing: the number keys choose steps, not views. */
  workspace?: boolean;
  /** The view-only layout is showing: only Save and the command palette are live. */
  viewOnly?: boolean;
  setCsIndex: Dispatch<SetStateAction<number>>;
  /** Ctrl/Cmd+S. Pass a stable callback — the listener re-binds when it changes. */
  onSave: () => void;
  /** Ctrl/Cmd+K. Pass a stable callback — the listener re-binds when it changes. */
  onCommandPalette: () => void;
  /**
   * Release the focused station marker. Returns whether one was focused, so a
   * stray Escape still reaches whatever else is listening (menus, dialogs).
   */
  clearSectionFocus: () => boolean;
}): void {
  useEffect(() => {
    /** Step the cross-section index, clamped to the editable stations. */
    const pageCrossSection = (delta: -1 | 1) => {
      const b = activeStore.getState().board;
      const last = Math.max(1, (b?.crossSections.length ?? 0) - 2);
      setCsIndex((i) => {
        const cur = Math.min(Math.max(i, 1), last);
        return delta === -1 ? Math.max(1, cur - 1) : Math.min(last, cur + 1);
      });
    };

    const run = (id: string): boolean => {
      switch (id) {
        case 'undo':
          activeStore.getState().undo();
          return true;
        case 'redo':
        case 'redo-alt':
          activeStore.getState().redo();
          return true;
        case 'save':
          onSave();
          return true;
        case 'command-palette':
          onCommandPalette();
          return true;
        case 'delete-point': {
          const { selection: sel, selectedRef } = activeStore.getState();
          if (sel) {
            activeStore.getState().deleteControlPoint(sel.target, sel.index);
            return true;
          }
          if (selectedRef) {
            activeStore.getState().deleteRefPoint(selectedRef);
            return true;
          }
          // Nothing selected: let the key through rather than swallowing it.
          return false;
        }
        case 'select-next-point':
        case 'select-prev-point': {
          const direction = id === 'select-next-point' ? 1 : -1;
          const { board, selection: sel, selectedRef, refPoints } = activeStore.getState();
          if (board && sel) {
            // Along the curve, by knot: the spline runs tail to nose (or centre to
            // centre for a section), so the next index is the next point along it.
            const count = getTargetSpline(board, sel.target).knots.length;
            const index = (sel.index + direction + count) % count;
            activeStore.getState().select({ target: sel.target, index, kind: 'end' });
            return true;
          }
          const next = selectedRef ? nextRefPointId(refPoints, selectedRef, direction) : null;
          if (!next) return false;
          activeStore.getState().selectRef(next);
          return true;
        }
        case 'toggle-lock': {
          const { board, selection, setLocked } = activeStore.getState();
          const knot =
            board && selection && getTargetSpline(board, selection.target).knots[selection.index];
          // Nothing selected: let the key through rather than swallowing it.
          if (!selection || !knot) return false;
          setLocked(selection.target, selection.index, !knot.lock);
          return true;
        }
        case 'cross-section-prev':
          pageCrossSection(-1);
          return true;
        case 'cross-section-next':
          pageCrossSection(1);
          return true;
        // Clear either kind of editor focus. With nothing selected, let Escape
        // through to menus and dialogs instead of swallowing it.
        case 'cross-section-blur': {
          const { selection, selectedRef } = activeStore.getState();
          const hadSplineSelection = selection !== null || selectedRef !== null;
          if (hadSplineSelection) activeStore.getState().select(null);
          return clearSectionFocus() || hadSplineSelection;
        }
        default: {
          const step = STEP_KEYS.find((k) => `step-${k.key}` === id);
          if (step) {
            if (!setStep) return false;
            setStep(step.step);
            return true;
          }
          const view = VIEW_KEYS.find((v) => `view-${v.key}` === id);
          if (!view) return false;
          setView(view.view);
          return true;
        }
      }
    };

    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const inField =
        !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

      // First match wins. `⇧⌘Z` is listed before `⌘Z`-without-shift can claim it,
      // and `matches` rejects a bare `⌘Z` when Shift is held, so the two can't collide.
      const hit = SHORTCUTS.find((s) => matches(s, e, inField, isTextEntry(t), workspace));
      if (!hit) return;
      if (viewOnly && !VIEW_ONLY_SHORTCUTS.has(hit.id)) return;
      // Behind an open dialog the board is not what the user is working on: only
      // Save, and the palette's own toggle (Ctrl/Cmd+K closes it), stay live.
      const modal = document.querySelector<HTMLElement>('[data-modal]');
      if (
        modal &&
        hit.id !== 'save' &&
        !(hit.id === 'command-palette' && modal.dataset.modal === 'command-palette')
      ) {
        return;
      }
      if (run(hit.id)) e.preventDefault();
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    setView,
    setStep,
    workspace,
    viewOnly,
    setCsIndex,
    onSave,
    onCommandPalette,
    clearSectionFocus,
  ]);
}
