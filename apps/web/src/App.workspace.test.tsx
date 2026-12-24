// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The workspace in the whole app: with the NURBS and rails switches on and a rails board open, the main area
 * is the design list over the board and the drawing, not the view tabs; with the rails engine off the tabs
 * and the views are as they always were, and on a phone the board is shown and not edited
 * (`App.view-only.test.tsx` is that layout). The switches are on in the defaults, so a profile with nothing
 * saved opens in the workspace (a phone, in the view-only layout).
 *
 * Lives in its own file: the stores are module singletons and these tests need the pristine "no board loaded
 * yet" state `App` sees on a first visit.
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
import { pinClassicEditor } from './test/classic-editor';
import { drawDecksAsSlabs } from './test/rails-board';
import { setTier } from './test/viewport';
import { DEFAULT_SIDEBAR_STATE, type SectionId } from './sidebar-sections';
import { resetSectionEngine } from './use-section-engine';
import { DEFAULT_VIEW_STATE, saveViewState } from './view-state';
import { WORKSPACE_ENTRIES } from './workspace/steps';
import { resetWorkspaceStep } from './workspace/use-step';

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
  // jsdom has no object URLs
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
});

const editorReady = () => screen.findAllByText(/\d+\.\dL/);

function openFile(text: string): void {
  const input = document.querySelector('input[type=file]') as HTMLInputElement;
  fireEvent.change(input, {
    target: { files: [new File([text], 'board.board', { type: 'application/json' })] },
  });
}

/** The app with both switches on and a rails board open. */
async function openRailsBoard() {
  saveSettings({ ...DEFAULT_SETTINGS, nurbsEngine: true, surfaceEngine: 'rails' });
  const view = render(<App />);
  await editorReady();
  openFile(railsFile);
  await waitFor(() => expect(activeStore.target).toBe(railsStore));
  await screen.findByRole('navigation', { name: 'Design steps' });
  return view;
}

const list = () => screen.getByRole('navigation', { name: 'Design steps' });
const entry = (name: string) => within(list()).getByRole('button', { name });
const views = () => screen.queryByRole('group', { name: 'Views' });
const press = (key: string) => fireEvent.keyDown(window, { key });
/** An entry's name: its text, or its label where the column is icons only. */
const nameOf = (b: HTMLElement) => b.getAttribute('aria-label') || b.textContent;
const current = () =>
  within(list())
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-current') === 'step')
    .map(nameOf);
/** The right column: the editor panel over the specs. */
const column = () => screen.getByRole('complementary', { name: 'Board panels' });
const panel = () => screen.getByTestId('step-panel');
const specs = () => screen.getByRole('region', { name: 'Specs' });
/** A heading of the board or the drawing; the panel beside them has one of its own. */
const heading = (name: string | RegExp) =>
  screen
    .getAllByRole('heading', { name })
    .filter((h) => !screen.queryByTestId('step-panel')?.contains(h))[0];
const fineTune = () => within(panel()).queryByRole('button', { name: 'Fine tune' });

describe('with nothing saved: the defaults', () => {
  it('open the workspace on a rails board made from the sample board', async () => {
    setTier('desktop');
    render(<App />);
    await editorReady();
    await waitFor(() => expect(activeStore.target).toBe(railsStore), { timeout: 30_000 });
    await screen.findByRole('navigation', { name: 'Design steps' });
    expect(views()).toBeNull();
    expect(railsStore.getState().doc).not.toBeNull();
    // nothing was saved by opening: the choice is the defaults, not a stored one
    expect(localStorage.getItem('bs.settings')).toBeNull();
  }, 60_000);

  it('give a phone the view-only layout, since the workspace is not for a phone and a phone does not edit', async () => {
    setTier('phone');
    render(<App />);
    await editorReady();
    await waitFor(() => expect(activeStore.target).toBe(railsStore), { timeout: 30_000 });
    expect(await screen.findByTestId('view-only-layout')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Views' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Design steps' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Board panels' })).toBeNull();
  }, 60_000);
});

describe('with the NURBS and rails engines on and a rails board open', () => {
  it('shows the workspace in place of the view tabs', async () => {
    await openRailsBoard();
    expect(views()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Quad' })).toBeNull();
    expect(heading('3D')).toBeTruthy();
    expect(heading('Outline')).toBeTruthy();
    expect(screen.getByRole('separator', { name: /board and the drawing/ })).toBeTruthy();
    // the one unit picker is with the specs, whose lengths it is the unit of
    expect(specs().contains(screen.getByLabelText('Display units'))).toBe(true);
    // and no tabs of tools: the list on the left is the only one there is
    expect(screen.queryAllByRole('tab')).toEqual([]);
  });

  it('is the wide list with the panel over the specs beside the drawing on a desktop', async () => {
    setTier('desktop');
    await openRailsBoard();
    expect(list().className).toContain('w-[168px]');
    expect(within(list()).getByText('Rocker and foil')).toBeTruthy();
    expect(column().contains(panel())).toBe(true);
    expect(column().contains(specs())).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Board panels' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show board panels' })).toBeNull();
  });

  it('is the icon column with the panel and the specs in the sheet below lg', async () => {
    await openRailsBoard();
    expect(list().className).toContain('w-14');
    expect(within(list()).queryByText('Rocker and foil')).toBeNull();
    expect(within(list()).getByRole('button', { name: 'Rocker and foil' })).toBeTruthy();
    const sheet = screen.getByRole('dialog', { name: 'Board panels' });
    expect(sheet.contains(panel())).toBe(true);
    expect(sheet.contains(specs())).toBe(true);
    expect(screen.queryByRole('complementary', { name: 'Board panels' })).toBeNull();
  });

  it('starts on the outline, and chooses a step by a click', async () => {
    await openRailsBoard();
    expect(current()).toEqual(['Outline']);
    fireEvent.click(entry('Rocker and foil'));
    expect(current()).toEqual(['Rocker and foil']);
    expect(heading('Rocker and foil')).toBeTruthy();
    fireEvent.click(entry('Tail'));
    expect(heading('Outline: tail')).toBeTruthy();
  });

  it('chooses a step with the number keys 1 to 7, and does nothing with 8 or 0', async () => {
    await openRailsBoard();
    const labels = ['Outline', 'Tail', 'Rocker and foil', 'Deck', 'Bottom', 'Rails', 'Fins'];
    labels.forEach((label, i) => {
      press(String(i + 1));
      expect(current(), `key ${i + 1}`).toEqual([label]);
    });
    press('8');
    press('0');
    expect(current()).toEqual(['Fins']);
  });

  it('does not take the number keys for views: no key changes a view, and none brings the tabs back', async () => {
    await openRailsBoard();
    press('6'); // Split in the tabbed layout; Rails here
    expect(views()).toBeNull();
    expect(current()).toEqual(['Rails']);
    press('5'); // 3D in the tabbed layout; Bottom here
    expect(heading('3D')).toBeTruthy();
    expect(current()).toEqual(['Bottom']);
  });

  it('leaves the keys alone while a text field has focus', async () => {
    await openRailsBoard();
    const field = screen.getByLabelText('Display units');
    field.focus();
    fireEvent.keyDown(field, { key: '3' });
    // a select is not a text field: the key still reaches the workspace
    expect(current()).toEqual(['Rocker and foil']);
    const input = document.createElement('input');
    input.type = 'text';
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: '4' });
    expect(current()).toEqual(['Rocker and foil']);
    input.remove();
  });

  it('remembers the step in its own key and not in the view state', async () => {
    await openRailsBoard();
    fireEvent.click(entry('Bottom'));
    expect(JSON.parse(localStorage.getItem('bs.workspaceStep')!)).toBe('bottom');
    // the view state holds what it always held: nothing about the step, the divider or the look default
    await new Promise((r) => setTimeout(r, 700));
    const keys = Object.keys(JSON.parse(localStorage.getItem('bs.viewState')!));
    for (const k of keys) {
      expect([
        'version',
        'view',
        'views2d',
        'camera3d',
        'view3d',
        'split',
        'sidebar',
        'railsCurve',
      ]).toContain(k);
    }
  });

  it('opens on the step the last visit ended on', async () => {
    localStorage.setItem('bs.workspaceStep', JSON.stringify('rails'));
    resetWorkspaceStep();
    await openRailsBoard();
    expect(current()).toEqual(['Rails']);
  });
});

describe('the drawing', () => {
  it('has no Deck | Bottom control: the step decides, and the saved choice is not written', async () => {
    saveViewState({ ...DEFAULT_VIEW_STATE, railsCurve: 'bottom' });
    await openRailsBoard();
    for (const step of ['Deck', 'Bottom', 'Rails']) {
      fireEvent.click(entry(step));
      expect(screen.queryByRole('group', { name: 'Curve to edit' }), step).toBeNull();
    }
    expect(heading('Rail map')).toBeTruthy();
    fireEvent.click(entry('Deck'));
    // a board's deck is close to a dome, so the Deck step shows its slice with the crown, not the editor
    expect(heading(/^Deck: station \d+$/)).toBeTruthy();
    fireEvent.click(entry('Bottom'));
    // the Bottom step has a drawing of its own: the slice and the plan from below
    expect(heading(/^Bottom: station \d+$/)).toBeTruthy();
    expect(heading('Bottom seen from below')).toBeTruthy();
    // the view state is saved after a pause; what it holds is still the person's choice
    await new Promise((r) => setTimeout(r, 700));
    expect(JSON.parse(localStorage.getItem('bs.viewState')!).railsCurve).toBe('bottom');
  });

  it('keeps the station controls of the cross-section pane: stepping, add and remove', async () => {
    await openRailsBoard();
    // a drawn deck is edited in the pane, with the pane's own station controls
    act(() => drawDecksAsSlabs());
    fireEvent.click(entry('Deck'));
    expect(screen.getByRole('button', { name: 'Next cross-section' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Previous cross-section' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add cross-section' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete cross-section' })).toBeTruthy();
  });

  it('shows the rail map and the rail panel under the Rails step, and under no other', async () => {
    await openRailsBoard();
    expect(screen.queryByRole('toolbar', { name: 'Rail zones and blends' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Rail panel' })).toBeNull();
    fireEvent.click(entry('Rails'));
    const map = screen.getByRole('toolbar', { name: 'Rail zones and blends' });
    // one button for each zone and blend of the board, and a place along it
    expect(within(map).getAllByRole('button', { name: /^(Zone|Blend) \d/ }).length).toBeGreaterThan(
      2,
    );
    expect(screen.getByRole('slider', { name: 'Place along the board' })).toBeTruthy();
    // the panel opens on the usual rails; choosing a zone on the map shows that zone's rail in it
    const panel = screen.getByRole('region', { name: 'Rail panel' });
    expect(within(panel).getByRole('group', { name: 'Rails' })).toBeTruthy();
    fireEvent.click(within(map).getAllByRole('button', { name: /^Zone 2/ })[0]!, { detail: 0 });
    expect(within(panel).getByRole('combobox', { name: 'Rail' })).toBeTruthy();
    expect(within(panel).getByRole('slider', { name: 'Apex' })).toBeTruthy();
    // the read-only table of keys is gone
    expect(screen.queryByRole('region', { name: 'Rail keys' })).toBeNull();
    fireEvent.click(entry('Deck'));
    expect(screen.queryByRole('toolbar', { name: 'Rail zones and blends' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Rail panel' })).toBeNull();
  });

  it('draws the outline for Outline, Tail and Fins and the rocker for Rocker and foil', async () => {
    await openRailsBoard();
    for (const [step, title] of [
      ['Outline', 'Outline'],
      ['Rocker and foil', 'Rocker and foil'],
      ['Tail', 'Outline: tail'],
      ['Fins', 'Outline: fins'],
    ] as const) {
      fireEvent.click(entry(step));
      expect(heading(title), step).toBeTruthy();
    }
  });
});

/** A menu's item, with the menu open. */
const menuItem = (menu: string, name: string) => {
  fireEvent.click(screen.getByRole('menuitem', { name: menu }));
  return screen.getByRole('menuitem', { name });
};

describe('the tools of the right column', () => {
  /**
   * Where the workspace has each tool of the classic sidebar: the entries of the list it is under and how it is found
   * there, or why a rails board has none. A tool added to the sidebar does not type-check until it has a home here.
   */
  type Home = { under: readonly string[]; find: () => HTMLElement } | { none: string };
  const inPanel = (role: string, name: string | RegExp) => () =>
    within(panel()).getByRole(role, { name });
  const HOMES: Record<SectionId, Home> = {
    specs: {
      under: ['Outline', 'Tail', 'Rocker and foil', 'Deck', 'Bottom', 'Rails', 'Fins', 'Build'],
      find: () => within(specs()).getByRole('button', { name: 'Copy dimensions' }),
    },
    resize: { under: ['Outline'], find: inPanel('textbox', 'Length number') },
    boardShape: { under: ['Outline'], find: inPanel('group', 'Symmetry') },
    bottomFeatures: { under: ['Bottom'], find: inPanel('group', 'Bottom') },
    controlPoint: { none: 'the point that is chosen takes the panel: tested below' },
    analysis: { none: 'the View menu has every one of them: tested below' },
    boardInfo: { under: ['Build'], find: inPanel('region', 'Board info') },
    fins: { under: ['Fins'], find: inPanel('group', 'Fin setup') },
    weight: { under: ['Build'], find: inPanel('region', 'Foam and glass') },
    trace: { under: ['Outline', 'Rocker and foil'], find: inPanel('button', /^Trace image/) },
    refPoints: { none: 'they belong to the classic document: a rails board holds none' },
    history: { under: ['Build'], find: inPanel('button', /^History/) },
    compare: { none: 'the specs say it with a ghost open: SpecsBox.test.tsx' },
  };

  it('have a home for everything the classic sidebar holds', async () => {
    setTier('desktop');
    await openRailsBoard();
    // an edit, so there is a history
    act(() => railsStore.getState().choosePreset('tail', 'swallow'));
    for (const [id, home] of Object.entries(HOMES)) {
      if ('none' in home) continue;
      for (const name of home.under) {
        fireEvent.click(entry(name));
        expect(home.find(), `${id} under ${name}`).toBeTruthy();
      }
    }
  });

  it('are nowhere twice: no two controls of the list and the column share a name, on any step', async () => {
    setTier('desktop');
    await openRailsBoard();
    act(() => railsStore.getState().choosePreset('bottom', 'single-double'));
    act(() => railsStore.getState().choosePreset('fins', 'thruster'));
    const twice = (): string[] => {
      const seen = new Set<string>();
      const again: string[] = [];
      for (const root of [list(), column()]) {
        for (const el of root.querySelectorAll('button, input, select, textarea')) {
          const name = (
            el.getAttribute('aria-label') ||
            el.getAttribute('title') ||
            el.closest('label')?.textContent ||
            el.textContent ||
            el.getAttribute('placeholder') ||
            ''
          ).trim();
          // a dial is a number and a slider of the one name: two ways to set one thing, side by side
          const key = `${el.tagName}:${el.getAttribute('type')}:${name}`;
          if (seen.has(key)) again.push(key);
          seen.add(key);
        }
      }
      return again;
    };
    for (const name of WORKSPACE_ENTRIES.map((e) => e.label)) {
      fireEvent.click(entry(name));
      expect(twice(), name).toEqual([]);
      const shut = fineTune();
      if (shut?.getAttribute('aria-expanded') === 'false') fireEvent.click(shut);
      expect(twice(), `${name}, Fine tune`).toEqual([]);
    }
  });

  it('are the step’s own: the panel follows a step, and Build is a panel over the same drawing', async () => {
    setTier('desktop');
    await openRailsBoard();
    fireEvent.click(entry('Fins'));
    fireEvent.click(within(panel()).getByRole('button', { name: 'Quad' }));
    expect(railsStore.getState().board!.fins.setup).toBe('quad');
    // the list says it, from the board
    expect(list().querySelector('[data-choice=fins]')!.textContent).toBe('Quad');
    fireEvent.click(entry('Build'));
    expect(panel().getAttribute('aria-label')).toBe('Build panel');
    expect(heading('Outline: fins')).toBeTruthy();
    expect(entry('Build').getAttribute('aria-current')).toBe('true');
    expect(current()).toEqual([]);
    // the key of the step it was opened from puts it away
    press('7');
    expect(panel().getAttribute('aria-label')).toBe('Fins panel');
    expect(current()).toEqual(['Fins']);
  });

  it('raise the sheet below lg for Build, and not for a design step', async () => {
    await openRailsBoard();
    expect(screen.getByRole('button', { name: 'Show board panels' })).toBeTruthy();
    fireEvent.click(entry('Tail'));
    expect(screen.getByRole('button', { name: 'Show board panels' })).toBeTruthy();
    fireEvent.click(entry('Build'));
    expect(screen.getByRole('button', { name: 'Hide board panels' })).toBeTruthy();
  });

  it('fold away and come back, and the fold is remembered', async () => {
    setTier('desktop');
    await openRailsBoard();
    fireEvent.click(within(column()).getByRole('button', { name: 'Hide the panel' }));
    expect(screen.queryByTestId('step-panel')).toBeNull();
    // the size and the volume stay in sight
    expect(column().textContent).toMatch(/\d+\.\d mm × .* · \d+\.\dL/);
    expect(localStorage.getItem('bs.panelFolded')).toBe('true');
    fireEvent.click(entry('Deck'));
    expect(screen.queryByTestId('step-panel')).toBeNull();
    fireEvent.click(within(column()).getByRole('button', { name: 'Show the panel' }));
    expect(panel().getAttribute('aria-label')).toBe('Deck panel');
    expect(localStorage.getItem('bs.panelFolded')).toBe('false');
  });

  it('have nothing of the tabbed layout before them while the first board is opened', async () => {
    setTier('desktop');
    // every tabbed layout the page has had on it, from the first render on
    const tabbed = () => screen.queryByRole('group', { name: 'Views' });
    let seen = 0;
    const watch = new MutationObserver(() => (seen += tabbed() ? 1 : 0));
    watch.observe(document.body, { childList: true, subtree: true });
    render(<App />);
    expect(screen.getByText('Opening the board…')).toBeTruthy();
    expect(tabbed()).toBeNull();
    await screen.findByRole('navigation', { name: 'Design steps' }, { timeout: 30_000 });
    watch.disconnect();
    expect(seen).toBe(0);
    expect(screen.queryByText('Opening the board…')).toBeNull();
  });

  it('are there for a person who had the tabbed layout’s sidebar folded', async () => {
    setTier('desktop');
    saveViewState({
      ...DEFAULT_VIEW_STATE,
      sidebar: { ...DEFAULT_SIDEBAR_STATE, collapsed: true },
    });
    await openRailsBoard();
    expect(panel().getAttribute('aria-label')).toBe('Outline panel');
    expect(within(column()).getByRole('region', { name: 'Specs' })).toBeTruthy();
  });

  it('leave the overlays to the View menu, which has every one', async () => {
    setTier('desktop');
    await openRailsBoard();
    fireEvent.click(screen.getByRole('menuitem', { name: 'View' }));
    for (const name of [
      'Grid & guides',
      'Curvature comb',
      'Center of mass',
      'Volume distribution',
      'Apex height',
    ])
      expect(screen.getByRole('menuitemcheckbox', { name }), name).toBeTruthy();
  });
});

describe('a chosen point', () => {
  const choose = () =>
    act(() => activeStore.getState().select({ target: { kind: 'outline' }, index: 1 }));
  const fields = () => screen.queryByLabelText(/position editor$/);

  it('is in the panel beside the drawing, and in the drawing’s heading only where the panel is not', async () => {
    setTier('desktop');
    await openRailsBoard();
    choose();
    expect(panel().getAttribute('aria-label')).toBe('Point panel');
    expect(fields()).toBeNull();
    // folded away, the heading has it
    fireEvent.click(within(column()).getByRole('button', { name: 'Hide the panel' }));
    expect(fields()).not.toBeNull();
    fireEvent.click(within(column()).getByRole('button', { name: 'Show the panel' }));
    fireEvent.click(within(panel()).getByRole('button', { name: '‹ Outline' }));
    expect(activeStore.getState().selection).toBeNull();
    expect(panel().getAttribute('aria-label')).toBe('Outline panel');
  });

  it('is in the drawing’s heading below lg, where the panel is in the sheet', async () => {
    await openRailsBoard();
    choose();
    expect(fields()).not.toBeNull();
  });

  it('moves by the arrow keys with its numbers in the panel', async () => {
    setTier('desktop');
    await openRailsBoard();
    choose();
    const at = () => activeStore.getState().board!.outline.knots[1]!.end.x;
    const was = at();
    press('ArrowRight');
    expect(at()).toBeGreaterThan(was);
    expect(railsStore.getState().past).toHaveLength(1);
  });

  it('is let go by Escape, which gives the step’s tools back', async () => {
    setTier('desktop');
    await openRailsBoard();
    choose();
    press('Escape');
    expect(panel().getAttribute('aria-label')).toBe('Outline panel');
  });
});

describe('Board ▸ Resize…', () => {
  const run = () => fireEvent.click(menuItem('Board', 'Resize…'));
  const length = () => screen.getByRole('textbox', { name: 'Length number' }) as HTMLInputElement;

  it('opens the Outline step with the board’s length ready to type over, from Build with the panel folded', async () => {
    setTier('desktop');
    await openRailsBoard();
    fireEvent.click(entry('Fins'));
    fireEvent.click(entry('Build'));
    fireEvent.click(within(column()).getByRole('button', { name: 'Hide the panel' }));
    run();
    expect(current()).toEqual(['Outline']);
    expect(document.activeElement).toBe(length());
    expect([length().selectionStart, length().selectionEnd]).toEqual([0, length().value.length]);
  });

  it('raises the sheet to it below lg', async () => {
    await openRailsBoard();
    run();
    expect(screen.getByRole('button', { name: 'Hide board panels' })).toBeTruthy();
    expect(document.activeElement).toBe(length());
  });
});

/** The Look button: its `data-look` says the look the board wears. */
const lookButton = () => screen.getByRole('button', { name: /^Look/ });
const look = () => lookButton().getAttribute('data-look');
const chooseLook = (name: string) => {
  fireEvent.click(lookButton());
  fireEvent.click(screen.getByRole('menuitemradio', { name }));
};

describe('the Patches look', () => {
  it('is the board’s look the first time the workspace is entered with No analysis', async () => {
    await openRailsBoard();
    expect(look()).toBe('patches');
    expect(JSON.parse(localStorage.getItem('bs.workspacePatches')!)).toBe(true);
  });

  it('is never put back once it has been applied: a later choice of a realistic look stands', async () => {
    localStorage.setItem('bs.workspacePatches', 'true');
    await openRailsBoard();
    // no analysis is the realistic look of the material
    expect(look()).toBe('gloss');
  });

  it('leaves a look that was chosen before the first entry, and still counts as the first entry', async () => {
    saveViewState({
      ...DEFAULT_VIEW_STATE,
      view3d: { ...DEFAULT_VIEW_STATE.view3d!, analysis: 'zebra' },
    } as typeof DEFAULT_VIEW_STATE);
    await openRailsBoard();
    expect(look()).toBe('zebra');
    expect(JSON.parse(localStorage.getItem('bs.workspacePatches')!)).toBe(true);
  });

  it('lets a person choose another look, which stays', async () => {
    await openRailsBoard();
    chooseLook('Slope');
    expect(look()).toBe('slope');
    fireEvent.click(entry('Deck'));
    expect(look()).toBe('slope');
  });
});

describe('the Look and Show controls', () => {
  it('are the 3D pane’s controls in place of the tabbed layout’s, with the engine chips gone and the badge hidden', async () => {
    await openRailsBoard();
    expect(lookButton()).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show' })).toBeTruthy();
    // none of the 3D tab's toolbar is there
    expect(screen.queryByTitle(/^Surface analysis/)).toBeNull();
    expect(screen.queryByTitle('Lighting')).toBeNull();
    expect(screen.queryByTitle('Mesh quality')).toBeNull();
    for (const name of ['Shaded', '+Wire', 'Wire', 'Normals', 'Stringer', 'Sections', 'Apex']) {
      expect(screen.queryByRole('button', { name }), name).toBeNull();
    }
    // the layer is lazy: its badge stays in the page, out of sight and out of the accessibility tree, and
    // nothing else of the chips is drawn
    const badge = await screen.findByTestId('nurbs-badge');
    expect(badge.className).toContain('sr-only');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
    expect(badge.getAttribute('data-phase')).toBeTruthy();
    expect(screen.getByTestId('nurbs-layer')).toBeTruthy();
    expect(screen.queryAllByText(/^NURBS — (editing|read-only)$/)).toEqual([badge]);
    expect(screen.queryByRole('group', { name: 'Engine shown in the 3D view' })).toBeNull();
    expect(screen.queryByTestId('nurbs-test-board')).toBeNull();
    expect(screen.queryByText('Test board')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Classic' })).toBeNull();
  });

  it('change the board’s settings, and leave the step and the selection alone when the keys move in the menu', async () => {
    await openRailsBoard();
    fireEvent.click(entry('Deck'));
    const before = { step: current(), selection: activeStore.getState().selection };
    chooseLook('Raw foam');
    expect(look()).toBe('foam');
    fireEvent.click(lookButton());
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Studio soft' }));
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', '3', 'Escape']) {
      fireEvent.keyDown(document.activeElement!, { key });
    }
    expect(screen.queryByRole('menu')).toBeNull();
    expect(current()).toEqual(before.step);
    expect(activeStore.getState().selection).toEqual(before.selection);
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Stringer' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Over the surface' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(
      () => {
        const saved = JSON.parse(localStorage.getItem('bs.viewState')!).view3d;
        expect(saved).toMatchObject({
          analysis: 'none',
          material: 'foam',
          lighting: 'neutral',
          showStringer: true,
          mode: 'shaded-wire',
        });
      },
      { timeout: 3000 },
    );
  });

  it('read a saved “Deviation from classic” as the realistic look the material implies, and leave it stored', async () => {
    saveViewState({
      ...DEFAULT_VIEW_STATE,
      view3d: { ...DEFAULT_VIEW_STATE.view3d!, analysis: 'nurbs-deviation', material: 'foam' },
    } as typeof DEFAULT_VIEW_STATE);
    await openRailsBoard();
    expect(look()).toBe('foam');
    // the claim of the Patches default only replaces "No analysis": a stored choice is not touched
    fireEvent.click(lookButton());
    expect(screen.queryByRole('menuitemradio', { name: /Deviation from classic/ })).toBeNull();
    expect(
      screen.getByRole('menuitemradio', { name: 'Raw foam' }).getAttribute('aria-checked'),
    ).toBe('true');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(
      () =>
        expect(JSON.parse(localStorage.getItem('bs.viewState')!).view3d.analysis).toBe(
          'nurbs-deviation',
        ),
      { timeout: 3000 },
    );
  });
});

describe('a tap on the board', () => {
  it('chooses the step the patch belongs to', async () => {
    await openRailsBoard();
    act(() => setPatchPick({ patch: 'bottom', side: 'plus', x: 40, y: 3 }));
    expect(current()).toEqual(['Bottom']);
    act(() => setPatchPick({ patch: 'rail', side: 'minus', x: 40, y: -9, zone: 0 }));
    expect(current()).toEqual(['Rails']);
    act(() => setPatchPick({ patch: 'tailEdge', side: 'plus', x: 2, y: 3 }));
    expect(current()).toEqual(['Tail']);
    act(() => setPatchPick({ patch: 'deck', side: 'plus', x: 60, y: 3 }));
    expect(current()).toEqual(['Deck']);
  });

  it('chooses Tail for a corner in the tail half and Outline for one in the nose half', async () => {
    await openRailsBoard();
    const length = activeStore.getState().board!.outline.knots.at(-1)!.end.x;
    act(() => setPatchPick({ patch: 'corner', side: 'plus', x: length * 0.1, y: 3 }));
    expect(current()).toEqual(['Tail']);
    act(() => setPatchPick({ patch: 'corner', side: 'plus', x: length * 0.9, y: 1 }));
    expect(current()).toEqual(['Outline']);
  });

  it('changes no step for a tap on nothing', async () => {
    await openRailsBoard();
    act(() => setPatchPick({ patch: 'deck', side: 'plus', x: 60, y: 3 }));
    act(() => setPatchPick(null));
    expect(current()).toEqual(['Deck']);
  });
});

describe('with the rails engine off', () => {
  it('shows the view tabs and no design list, and the number keys choose views', async () => {
    saveSettings({ ...DEFAULT_SETTINGS, nurbsEngine: true, surfaceEngine: 'sections' });
    setTier('desktop');
    render(<App />);
    await editorReady();
    expect(
      within(screen.getByRole('group', { name: 'Views' }))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Quad', 'Outline', 'Rocker', 'Cross-section', '3D', 'Split']);
    expect(screen.queryByRole('navigation', { name: 'Design steps' })).toBeNull();
    expect(screen.queryByRole('separator', { name: /board and the drawing/ })).toBeNull();
    press('3');
    expect(heading('Rocker (deck + bottom)')).toBeTruthy();
    press('7'); // a design step key: not a view key
    expect(heading('Rocker (deck + bottom)')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Design steps' })).toBeNull();
  });

  it('shows the classic layout with the engines off altogether', async () => {
    pinClassicEditor();
    render(<App />);
    await editorReady();
    expect(screen.getByRole('group', { name: 'Views' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Design steps' })).toBeNull();
  });
});

describe('on a phone', () => {
  it('shows the board and not the view tabs, the views or the sheet, for a rails board', async () => {
    setTier('phone');
    saveSettings({ ...DEFAULT_SETTINGS, nurbsEngine: true, surfaceEngine: 'rails' });
    render(<App />);
    await editorReady();
    openFile(railsFile);
    await waitFor(() => expect(activeStore.target).toBe(railsStore));
    expect(await screen.findByTestId('view-only-layout')).toBeTruthy();
    expect(views()).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Design steps' })).toBeNull();
    press('3');
    expect(screen.queryByRole('heading', { name: 'Rocker (deck + bottom)' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Board panels' })).toBeNull();
  });

  it('gets the workspace back, on the step it had, when the window grows', async () => {
    await openRailsBoard();
    fireEvent.click(entry('Rails'));
    act(() => setTier('phone'));
    expect(screen.queryByRole('navigation', { name: 'Design steps' })).toBeNull();
    expect(views()).toBeNull();
    expect(screen.getByTestId('view-only-layout')).toBeTruthy();
    act(() => setTier('tablet'));
    expect(views()).toBeNull();
    expect(screen.queryByTestId('view-only-layout')).toBeNull();
    expect(current()).toEqual(['Rails']);
  });
});
