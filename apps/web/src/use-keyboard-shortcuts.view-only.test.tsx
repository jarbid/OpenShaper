// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * In the view-only layout nothing is edited and there are no views or steps to choose, so the keys that
 * undo, delete, lock, page a station or choose a view or a step do nothing, and are not claimed from the
 * browser; Save and the command palette still work. The handler follows the layout when it changes.
 */
import { board, crossSection, knot, splineFromKnots, vec2 } from '@openshaper/kernel';
import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boardStore } from './store';
import { useKeyboardShortcuts } from './use-keyboard-shortcuts';
import { SHORTCUTS } from './shortcuts';
import { VIEW_ONLY_SHORTCUTS } from './workspace/view-only';

function line(y: number) {
  return splineFromKnots([
    knot(vec2(0, y), vec2(-5, y), vec2(5, y)),
    knot(vec2(100, y), vec2(95, y), vec2(105, y)),
  ]);
}

const setView = vi.fn();
const setStep = vi.fn();
const setCsIndex = vi.fn();
const onSave = vi.fn();
const onCommandPalette = vi.fn();

function mount(viewOnly: boolean) {
  return renderHook(
    ({ on }) =>
      useKeyboardShortcuts({
        setView,
        setStep,
        viewOnly: on,
        setCsIndex,
        onSave,
        onCommandPalette,
        clearSectionFocus: () => false,
      }),
    { initialProps: { on: viewOnly } },
  );
}

beforeEach(() => {
  act(() => {
    boardStore.getState().load(board(line(10), line(2), line(8), [crossSection(50, line(3))]));
    boardStore.getState().scaleBoard(1.1, 1, 1);
  });
  expect(boardStore.getState().past).toHaveLength(1);
});

afterEach(() => {
  for (const f of [setView, setStep, setCsIndex, onSave, onCommandPalette]) f.mockClear();
  document.body.innerHTML = '';
});

describe('in the view-only layout', () => {
  it('does not undo or redo the board', () => {
    mount(true);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(boardStore.getState().past).toHaveLength(1);
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(boardStore.getState().future).toHaveLength(0);
    expect(boardStore.getState().past).toHaveLength(1);
  });

  it('chooses no view and no step with the number keys, and leaves the keys to the browser', () => {
    mount(true);
    for (const key of ['1', '2', '3', '4', '5', '6', '7']) {
      expect(fireEvent.keyDown(window, { key }), key).toBe(true);
    }
    expect(setView).not.toHaveBeenCalled();
    expect(setStep).not.toHaveBeenCalled();
  });

  it('pages no station, and takes no key that edits a point', () => {
    mount(true);
    for (const key of ['[', ']', 'l', 'Delete', 'Backspace', 'Escape']) {
      expect(fireEvent.keyDown(window, { key }), key).toBe(true);
    }
    fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true });
    expect(setCsIndex).not.toHaveBeenCalled();
  });

  it('saves with the save chord and opens the command palette with its own', () => {
    mount(true);
    expect(fireEvent.keyDown(window, { key: 's', ctrlKey: true })).toBe(false);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(window, { key: 'k', metaKey: true })).toBe(false);
    expect(onCommandPalette).toHaveBeenCalledTimes(1);
  });

  it('keeps exactly those two, and each is a real chord of the table', () => {
    expect([...VIEW_ONLY_SHORTCUTS].sort()).toEqual(['command-palette', 'save']);
    for (const id of VIEW_ONLY_SHORTCUTS)
      expect(
        SHORTCUTS.some((s) => s.id === id),
        id,
      ).toBe(true);
  });
});

describe('when the layout changes', () => {
  it('gives the keys back when the layout is left, and takes them again when it returns', () => {
    const view = mount(true);
    fireEvent.keyDown(window, { key: '3' });
    expect(setView).not.toHaveBeenCalled();
    view.rerender({ on: false });
    fireEvent.keyDown(window, { key: '3' });
    expect(setView).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(boardStore.getState().past).toHaveLength(0);
    view.rerender({ on: true });
    fireEvent.keyDown(window, { key: '3' });
    expect(setView).toHaveBeenCalledTimes(1);
  });
});
