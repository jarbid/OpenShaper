// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The view-only layout in the whole app: with a rails board open, a phone-tier screen (narrower than 640px, or 480px
 * tall or less: a portrait phone, a landscape phone, a desktop window dragged narrow or short) shows the board, its
 * Look and Show menus and its specs, and no editing, and any other screen is the workspace. No screen shows the
 * tabbed layout with a rails board: that layout is the classic editor's. Which screens are phones is one named
 * predicate (`useViewOnlyLayout`), so the windows below are what it decides today.
 *
 * Its own file: the stores are module singletons and these tests need the pristine "no board loaded yet" state
 * `App` sees on a first visit.
 */
import 'fake-indexeddb/auto';
import type { RailsBoard } from '@openshaper/board2';
import { parseBrd } from '@openshaper/io';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { setPatchPick } from './patch-look';
import { resetRailsEngine } from './rails-engine';
import sampleBrd from './sample-board.brd?raw';
import { clearSession } from './session-store';
import { DEFAULT_SETTINGS, saveSettings } from './settings';
import { clearSharedPayload } from './share-bootstrap';
import { activeStore, boardStore, railsStore, sectionStore } from './store';
import * as metrics from './session-metrics';
import { setPointer, setViewport } from './test/viewport';
import { resetSectionEngine } from './use-section-engine';
import { resetWorkspaceStep } from './workspace/use-step';
import { VIEW_ONLY_NOTE } from './workspace/view-only';

vi.mock('@openshaper/render3d', () => ({
  Board3DView: () => null,
  isExactAnalysis: () => false,
}));

type Core = typeof import('./workers/nurbs-core');
let railsFile: string;

beforeAll(async () => {
  const core: Core = await import('./workers/nurbs-core');
  const made = core.toRails({ classic: parseBrd(sampleBrd).board });
  if (!made.ok) throw new Error(made.error);
  railsFile = core.railsToText(made.board as RailsBoard);
}, 60_000);

beforeEach(async () => {
  localStorage.clear();
  await clearSession();
  clearSharedPayload();
  window.history.replaceState(null, '', '/app');
  boardStore.getState().load(parseBrd(sampleBrd).board);
  boardStore.setState({ board: null, past: [], future: [] });
  resetSectionEngine();
  resetRailsEngine();
  sectionStore.setState({ doc: null, board: null });
  railsStore.setState({ doc: null, board: null, slices: null });
  activeStore.use(boardStore);
  resetWorkspaceStep();
  act(() => setPatchPick(null));
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
});

/**
 * The sample board is loaded. Not "the volume is on screen": a screen short enough to start with its sheet
 * closed shows no spec rows at all.
 */
const editorReady = () =>
  waitFor(() => expect(boardStore.getState().board).not.toBeNull(), { timeout: 20_000 });

function openFile(text: string): void {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  fireEvent.change(input, {
    target: { files: [new File([text], 'board.board', { type: 'application/json' })] },
  });
}

async function openRailsBoardAt(width: number, height: number) {
  setViewport(width, height);
  saveSettings({ ...DEFAULT_SETTINGS, nurbsEngine: true, surfaceEngine: 'rails' });
  const view = render(<App />);
  await editorReady();
  openFile(railsFile);
  await waitFor(() => expect(activeStore.target).toBe(railsStore));
  return view;
}

const layout = () => screen.getByTestId('view-only-layout');
const views = () => screen.queryByRole('group', { name: 'Views' });
const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(window, { key, ...init });

/** The rows of a menu of the menubar, by name: its items and its checkboxes, separators as "---". */
function menuRows(name: string): string[] {
  fireEvent.click(screen.getByRole('menuitem', { name }));
  const panel = screen.getByRole('menu');
  const rows = [...panel.querySelectorAll('[role^=menuitem],[role=separator]')].map((e) =>
    e.getAttribute('role') === 'separator'
      ? '---'
      : // a row's text is its name, then its shortcut when it has one
        (e.textContent ?? '').replace(/Ctrl [A-Z]$/, ''),
  );
  fireEvent.click(screen.getByRole('menuitem', { name }));
  return rows;
}

/** The commands the palette offers, as it names them ("Board: Resize…"). */
function paletteCommands(): string[] {
  fireEvent.click(screen.getByRole('button', { name: 'Menu and commands' }));
  const names = screen.getAllByRole('option').map((o) => o.getAttribute('aria-label') ?? '');
  fireEvent.keyDown(screen.getByPlaceholderText(/command/i), { key: 'Escape' });
  return names;
}

describe('on a portrait phone (390 x 844)', () => {
  it('shows the board with its looks, the specs in the unit with the unit picker, and the note', async () => {
    await openRailsBoardAt(390, 844);
    const root = await screen.findByTestId('view-only-layout');
    const inRoot = within(root);
    expect(inRoot.getByRole('heading', { name: '3D' })).toBeTruthy();
    expect(inRoot.getByRole('button', { name: /^Look/ })).toBeTruthy();
    expect(inRoot.getByRole('button', { name: 'Show' })).toBeTruthy();
    const specs = inRoot.getByRole('region', { name: 'Specs' });
    expect(specs.textContent).toMatch(/\d+\.\d mm × \d+\.\d mm × \d+\.\d mm \d+\.\dL/);
    // one unit picker, which is the display unit
    expect(screen.getAllByLabelText('Display units')).toHaveLength(1);
    expect(inRoot.getByLabelText('Display units')).toBeTruthy();
    expect(inRoot.getByText(VIEW_ONLY_NOTE)).toBeTruthy();
  });

  it('has none of what edits: no view tabs, no design list, no drawing, no sheet, no panels button', async () => {
    await openRailsBoardAt(390, 844);
    await screen.findByTestId('view-only-layout');
    expect(views()).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Design steps' })).toBeNull();
    expect(screen.queryByRole('separator', { name: /board and the drawing/ })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Board panels' })).toBeNull();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByRole('button', { name: /board panels$/i })).toBeNull();
    // the layout holds its own bottom (the specs and the note), so no padding is kept back for a sheet over it;
    // what is fixed to the bottom of the screen (the toasts, the consent banner) sits above it
    expect(layout().parentElement!.parentElement!.className).not.toContain('pb-28');
    expect(document.documentElement.style.getPropertyValue('--os-sheet-inset')).toBe('7rem');
  });

  it('opens the whole readout on a tap of the headline, and the unit picker changes the unit', async () => {
    await openRailsBoardAt(390, 844);
    const specs = within(await screen.findByRole('region', { name: 'Specs' }));
    expect(specs.queryByRole('button', { name: 'Copy dimensions' })).toBeNull();
    fireEvent.click(specs.getAllByRole('button')[0]!);
    expect(specs.getByRole('button', { name: 'Copy dimensions' })).toBeTruthy();
    expect(specs.getByText('Volume')).toBeTruthy();
    fireEvent.change(specs.getByLabelText('Display units'), { target: { value: 'cm' } });
    expect(specs.getAllByRole('button')[0]!.textContent).toMatch(/cm × .* cm × .* cm \d+\.\dL/);
    expect(localStorage.getItem('bs.lengthUnit')).toBe('cm');
  });

  it('keeps the Look and Show menus, with the looks a board can wear', async () => {
    await openRailsBoardAt(390, 844);
    const root = within(await screen.findByTestId('view-only-layout'));
    fireEvent.click(root.getByRole('button', { name: /^Look/ }));
    const looks = within(screen.getByRole('menu', { name: 'Look' }))
      .getAllByRole('menuitemradio')
      .map((r) => r.textContent);
    expect(looks).toEqual(expect.arrayContaining(['Patches', 'Zebra', 'Mean curvature', 'Slope']));
    expect(looks).toEqual(expect.arrayContaining(['Gloss polish', 'Raw foam', 'Sanded PU']));
  });

  it('leaves the commands that edit out of the menus, and keeps the rest', async () => {
    await openRailsBoardAt(390, 844);
    await screen.findByTestId('view-only-layout');
    const file = menuRows('File');
    expect(file).toEqual(
      expect.arrayContaining(['New board…', 'Open…', 'Save', 'Share…', 'Clear recent']),
    );
    expect(file).not.toContain('Load trace image…');
    expect(menuRows('Edit')).toEqual(['Settings…']);
    expect(menuRows('View')).toEqual(['mm', 'cm', 'in', 'ft·in']);
    // Open ghost is how "Deviation from ghost" gets a board to compare with
    expect(menuRows('Board')).toEqual(['Open ghost…']);
    expect(menuRows('Export')).toEqual(
      expect.arrayContaining([
        'STL',
        'DXF (polyline)',
        'STEP (surfaces)…',
        'PDF 1:1…',
        'Spec sheet…',
      ]),
    );
    expect(menuRows('Help')).toEqual(expect.arrayContaining(['Documentation']));
    // no menu opens or ends on a separator
    for (const menu of ['File', 'Edit', 'View', 'Board', 'Export', 'Help']) {
      const rows = menuRows(menu);
      expect(rows[0], menu).not.toBe('---');
      expect(rows.at(-1), menu).not.toBe('---');
    }
  });

  it('offers the same commands in the command palette, which is built from the menus', async () => {
    await openRailsBoardAt(390, 844);
    await screen.findByTestId('view-only-layout');
    const commands = paletteCommands();
    expect(commands).toEqual(
      expect.arrayContaining(['File: Open…', 'File: New board…', 'Export: STL', 'Edit: Settings…']),
    );
    for (const gone of [
      'Edit: Undo',
      'Edit: Redo',
      'Board: Resize…',
      'File: Load trace image…',
      'View: Grid & guides',
      'View: Curvature comb',
      'View: Tunni controls',
      'View: Fit view',
      'View: Life-size (1:1)',
    ]) {
      expect(commands, gone).not.toContain(gone);
    }
  });

  it('takes no key that edits or changes a view, and counts no view as used', async () => {
    const markView = vi.spyOn(metrics, 'markView');
    await openRailsBoardAt(390, 844);
    await screen.findByTestId('view-only-layout');
    for (const key of ['1', '2', '3', '4', '5', '6', '7']) press(key);
    press('z', { ctrlKey: true });
    expect(markView).not.toHaveBeenCalled();
    expect(railsStore.getState().past).toHaveLength(0);
    expect(screen.queryByRole('heading', { name: /Rocker/ })).toBeNull();
    // Save is still a chord of the screen
    press('k', { ctrlKey: true });
    expect(await screen.findByPlaceholderText(/command/i)).toBeTruthy();
    markView.mockRestore();
  });

  it('is the layout for a narrow window on a desktop too: the width is all it asks', async () => {
    await openRailsBoardAt(500, 900);
    expect(await screen.findByTestId('view-only-layout')).toBeTruthy();
    expect(views()).toBeNull();
  });

  it('is the layout for a small phone held sideways (568 x 320) too, which is narrow and short: turned or not, it is this layout', async () => {
    await openRailsBoardAt(568, 320);
    expect(await screen.findByTestId('view-only-layout')).toBeTruthy();
    expect(views()).toBeNull();
  });

  it('is the layout however short a narrow screen is', async () => {
    await openRailsBoardAt(390, 300);
    expect(await screen.findByTestId('view-only-layout')).toBeTruthy();
    expect(views()).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Board panels' })).toBeNull();
  });

  it('is not the layout for a classic board: the classic editor’s tabs, with the engines off', async () => {
    setViewport(390, 844);
    saveSettings({ ...DEFAULT_SETTINGS, nurbsEngine: false, surfaceEngine: 'sections' });
    render(<App />);
    await editorReady();
    expect(screen.queryByTestId('view-only-layout')).toBeNull();
    expect(views()).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Board panels' })).toBeTruthy();
  });
});

/**
 * A screen that is short and not narrow (a phone held sideways, a desktop window dragged short) is a phone too: the
 * same layout as a narrow one, with the same board, looks, specs and note, and none of the commands that edit.
 */
describe.each([
  { name: 'a landscape phone (844 x 390)', width: 844, height: 390 },
  { name: 'a short desktop window (1280 x 480)', width: 1280, height: 480 },
])('on $name', ({ width, height }) => {
  it('is the view-only layout: the board with its looks, the specs and the note, and none of the tabbed layout', async () => {
    await openRailsBoardAt(width, height);
    const root = within(await screen.findByTestId('view-only-layout'));
    expect(root.getByRole('heading', { name: '3D' })).toBeTruthy();
    expect(root.getByRole('button', { name: /^Look/ })).toBeTruthy();
    expect(root.getByRole('button', { name: 'Show' })).toBeTruthy();
    expect(root.getByRole('region', { name: 'Specs' }).textContent).toMatch(
      /\d+\.\d mm × \d+\.\d mm × \d+\.\d mm \d+\.\dL/,
    );
    expect(root.getByText(VIEW_ONLY_NOTE)).toBeTruthy();
    // no view tabs (so no Outline, Rocker, Cross-section, 3D or Split), no design list, no sheet, no sidebar
    expect(views()).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Design steps' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Board panels' })).toBeNull();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByRole('button', { name: /board panels$/i })).toBeNull();
    // the layout holds its own bottom (on a short screen the specs row alone, as its note is up beside the title),
    // and what is fixed to the screen's bottom sits above it
    expect(document.documentElement.style.getPropertyValue('--os-sheet-inset')).toBe('4.5rem');
  });

  it('puts the note beside the title and not under the specs: the board keeps the row it had', async () => {
    await openRailsBoardAt(width, height);
    const root = within(await screen.findByTestId('view-only-layout'));
    const note = root.getByText(VIEW_ONLY_NOTE);
    expect(note.closest('div.rounded-lg')).toBe(
      root.getByRole('heading', { name: '3D' }).closest('div.rounded-lg'),
    );
    expect(root.getByRole('region', { name: 'Specs' }).nextElementSibling).toBeNull();
  });

  it('cannot edit: the menus have none of the commands that edit, and no key edits or chooses a view', async () => {
    const markView = vi.spyOn(metrics, 'markView');
    await openRailsBoardAt(width, height);
    await screen.findByTestId('view-only-layout');
    expect(menuRows('Edit')).toEqual(['Settings…']);
    expect(menuRows('Board')).toEqual(['Open ghost…']);
    expect(menuRows('File')).not.toContain('Load trace image…');
    expect(menuRows('View')).toEqual(['mm', 'cm', 'in', 'ft·in']);
    for (const key of ['1', '2', '3', '4', '5', '6', '7']) press(key);
    press('z', { ctrlKey: true });
    expect(markView).not.toHaveBeenCalled();
    expect(railsStore.getState().past).toHaveLength(0);
    expect(screen.queryByRole('heading', { name: 'Rocker (deck + bottom)' })).toBeNull();
    markView.mockRestore();
  });

  it('cannot reach its editing tools: Board has no Resize…, the palette has none, and no Resize form is there', async () => {
    await openRailsBoardAt(width, height);
    await screen.findByTestId('view-only-layout');
    expect(menuRows('Board')).not.toContain('Resize…');
    expect(paletteCommands()).not.toContain('Board: Resize…');
    expect(screen.queryByRole('button', { name: 'Resize' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Length' })).toBeNull();
  });
});

describe('the narrow, the short and the large, side by side', () => {
  it('stays the view-only layout as the window is turned or dragged short, and is the workspace on a desktop window', async () => {
    await openRailsBoardAt(390, 844);
    await screen.findByTestId('view-only-layout');
    act(() => setViewport(844, 390));
    expect(
      screen.getByTestId('view-only-layout'),
      'turning the phone leaves the layout',
    ).toBeTruthy();
    expect(views()).toBeNull();
    // a window 720px tall is the workspace: the design list, and no view-only layout, and no tabs
    act(() => setViewport(1280, 720));
    expect(screen.queryByTestId('view-only-layout')).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Design steps' })).toBeTruthy();
    expect(views()).toBeNull();
    // dragged to 480px tall it is a phone again, and loses the list and the editing commands
    act(() => setViewport(1280, 480));
    expect(screen.getByTestId('view-only-layout')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Design steps' })).toBeNull();
    act(() => setViewport(390, 844));
    expect(screen.getByTestId('view-only-layout')).toBeTruthy();
    expect(views()).toBeNull();
  });

  it('is the workspace on a desktop window of 1280 x 720: the design list, the editing commands, no note', async () => {
    await openRailsBoardAt(1280, 720);
    expect(await screen.findByRole('navigation', { name: 'Design steps' })).toBeTruthy();
    expect(screen.queryByTestId('view-only-layout')).toBeNull();
    expect(views()).toBeNull();
    expect(screen.queryByText(VIEW_ONLY_NOTE)).toBeNull();
    expect(menuRows('Edit')).toEqual(['Undo', 'Redo', '---', 'Settings…']);
    expect(menuRows('Board')).toContain('Resize…');
  });

  it('keeps showing the invitation to turn a portrait phone, and turning it leaves the same layout', async () => {
    setPointer('coarse');
    await openRailsBoardAt(390, 844);
    await screen.findByTestId('view-only-layout');
    expect(screen.getByRole('status').textContent).toContain('Turn your phone sideways');
    act(() => setViewport(844, 390));
    // turned: the invitation is answered, and the board is still all there is
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByTestId('view-only-layout')).toBeTruthy();
    expect(views()).toBeNull();
  });
});
