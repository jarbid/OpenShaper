// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The new engine's preview in the whole app (`?engine=clean`): it replaces the current engine rather than
 * standing on it. With it in use nothing in the app reads the old surface of the board, whether the new
 * engine has one of its own to show or refuses the board: not the 3D view, not the volume, not an overlay,
 * not an export. The counterpart of board2's `clean-guard.test.ts`, which says the same of the engine itself.
 */
import 'fake-indexeddb/auto';
import * as kernel from '@openshaper/kernel';
import type { Board3DViewProps } from '@openshaper/render3d';
import { toAsymmetric } from '@openshaper/store/rails';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { resetCleanPreview } from './clean-preview';
import * as fileIo from './file-io';
import { resetRailsEngine } from './rails-engine';
import { clearSession } from './session-store';
import { clearSharedPayload } from './share-bootstrap';
import { activeStore, boardStore, railsStore, sectionStore } from './store';
import { templateRails } from './test/template-rails';
import { setTier } from './test/viewport';
import { resetSectionEngine } from './use-section-engine';
import { resetWorkspaceStep } from './workspace/use-step';

vi.mock('@openshaper/kernel', async (original) => {
  const real = await original<typeof import('@openshaper/kernel')>();
  return {
    ...real,
    loftCrossSection: vi.fn(real.loftCrossSection),
    getVolumeAndCenterOfMass: vi.fn(real.getVolumeAndCenterOfMass),
    getArea: vi.fn(real.getArea),
    getCrossSectionAreaAt: vi.fn(real.getCrossSectionAreaAt),
    apexLine: vi.fn(real.apexLine),
  };
});
vi.mock('./file-io', async (original) => {
  const real = await original<typeof import('./file-io')>();
  return { ...real, exportBoard: vi.fn(), downloadStep: vi.fn(), downloadPdf1to1: vi.fn() };
});
const views: Board3DViewProps[] = [];
vi.mock('@openshaper/render3d', () => ({
  Board3DView: (props: Board3DViewProps) => {
    views.push(props);
    return null;
  },
  isExactAnalysis: () => false,
  sameHull: (a: unknown, b: unknown) => a === b,
}));

const oldSurface = [
  kernel.loftCrossSection,
  kernel.getVolumeAndCenterOfMass,
  kernel.getArea,
  kernel.getCrossSectionAreaAt,
  kernel.apexLine,
  fileIo.exportBoard,
  fileIo.downloadStep,
  fileIo.downloadPdf1to1,
];
const expectNoOldSurface = () => {
  for (const f of oldSurface)
    expect(vi.mocked(f as () => void), vi.mocked(f as () => void).getMockName()).not.toBeCalled();
};

const files: Record<string, string> = {};
beforeAll(async () => {
  const core = await import('./workers/nurbs-core');
  for (const name of ['Shortboard', 'Swallow shortboard'])
    files[name] = core.railsToText(await templateRails(name));
  files.Asymmetric = core.railsToText(toAsymmetric(await templateRails('Shortboard')));
}, 60_000);

beforeEach(async () => {
  localStorage.clear();
  await clearSession();
  clearSharedPayload();
  window.history.replaceState(null, '', '/app?engine=clean');
  boardStore.setState({ board: null, past: [], future: [] });
  resetSectionEngine();
  resetRailsEngine();
  resetCleanPreview();
  sectionStore.setState({ doc: null, board: null });
  railsStore.setState({ doc: null, board: null, slices: null });
  activeStore.use(boardStore);
  resetWorkspaceStep();
  setTier('desktop');
  views.length = 0;
});

const badge = () => screen.getByTestId('nurbs-badge');
const volume = () => {
  const row = within(screen.getByRole('complementary', { name: 'Board panels' })).getByText(
    'Volume',
  );
  return row.parentElement!.textContent!;
};
async function open(name: string, phase: 'ready' | 'failed') {
  render(<App />);
  await waitFor(() => expect(activeStore.target).toBe(railsStore), { timeout: 30_000 });
  const loads = railsStore.getState().loadCount;
  fireEvent.change(document.querySelector('input[type=file]')!, {
    target: { files: [new File([files[name]!], 'b.board', { type: 'application/json' })] },
  });
  await waitFor(() => expect(railsStore.getState().loadCount).toBeGreaterThan(loads));
  await waitFor(() => expect(badge().dataset.phase).toBe(phase), { timeout: 30_000 });
  // the opening converted a classic sample board, which reads its own curves; from here on is the preview's
  for (const f of oldSurface) vi.mocked(f as () => void).mockClear();
}

/** Everything that would show the old surface, asked for at once. */
function askForEverything() {
  fireEvent.click(screen.getByRole('menuitem', { name: 'View' }));
  for (const name of ['Volume distribution', 'Apex height', 'Center of mass']) {
    // the menu shuts on a choice in some layouts and stays in others
    const item = () => screen.queryByRole('menuitemcheckbox', { name });
    if (!item()) fireEvent.click(screen.getByRole('menuitem', { name: 'View' }));
    fireEvent.click(item()!);
  }
  act(() => {
    railsStore.getState().addCrossSection(70);
  });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Export' }));
  const items = screen.getAllByRole('menuitem').filter((i) => /STL|DXF|STEP|PDF/.test(i.textContent!)); // prettier-ignore
  expect(items.length).toBeGreaterThan(3);
  for (const i of items) {
    expect(i.getAttribute('aria-disabled') ?? String((i as HTMLButtonElement).disabled)).toBe(
      'true',
    );
    fireEvent.click(i);
  }
}

it.each([
  ['Shortboard', '27.4L'],
  ['Swallow shortboard', '27.7L'],
])(
  '%s: the view and the volume are the new surface’s',
  async (name, litres) => {
    await open(name, 'ready');
    expect(badge().dataset.engine).toBe('clean');
    expect(views.at(-1)).toMatchObject({ surfaceOnly: true });
    await waitFor(() => expect(views.at(-1)!.surface).not.toBeNull());
    await waitFor(() => expect(volume()).toContain(litres));
    askForEverything();
    await waitFor(() => expect(badge().dataset.behind).toBeUndefined(), { timeout: 30_000 });
    expectNoOldSurface();
  },
  90_000,
);

it('a board it refuses: no surface, no volume, the reason, and the current engine a click away', async () => {
  await open('Asymmetric', 'failed');
  expect(badge().dataset.showing).toBe('none');
  expect(views.at(-1)).toMatchObject({ surfaceOnly: true, surface: null });
  expect(volume()).toContain('—');
  askForEverything();
  const back = await screen.findByRole('button', { name: 'Show it with the current engine' });
  expectNoOldSurface();

  fireEvent.click(back);
  await waitFor(() => expect(badge().dataset.engine).toBe('rails'), { timeout: 30_000 });
  expect(views.at(-1)).toMatchObject({ surfaceOnly: false });
  await waitFor(() => expect(volume()).toMatch(/\d\.\dL/), { timeout: 30_000 });
  // and there the overlays asked for do read it: the silence above was the new engine's
  await waitFor(() => expect(kernel.apexLine).toBeCalled());
  expect(kernel.getCrossSectionAreaAt).toBeCalled();
}, 90_000);
