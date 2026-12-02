// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The "Rails engine" setting: on by default (a blob saved before that moves to it once), remembered, one
 * checkbox in the settings dialog's Editor group, and carried to the worker with each request as
 * `JobOptions.engine`.
 */
import type { BezierBoard } from '@openshaper/kernel';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NurbsAnswer, NurbsClient } from './nurbs-client';
import { createNurbsViewer, VIEWER_INPUT_OFF } from './nurbs-viewer';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settings';
import { SettingsDialog } from './SettingsDialog';
import type { JobOptions } from './workers/nurbs-protocol';

beforeEach(() => localStorage.clear());

const renderDialog = (onSave = vi.fn()) => {
  render(
    <MemoryRouter>
      <SettingsDialog settings={DEFAULT_SETTINGS} onSave={onSave} onClose={vi.fn()} />
    </MemoryRouter>,
  );
  return onSave;
};

describe('the setting', () => {
  it('is the rails engine by default, and when storage holds settings from before it was', () => {
    expect(DEFAULT_SETTINGS.surfaceEngine).toBe('rails');
    expect(loadSettings().surfaceEngine).toBe('rails');
    localStorage.setItem('bs.settings', JSON.stringify({ version: 2, nurbsEngine: true }));
    expect(loadSettings().surfaceEngine).toBe('rails');
  });

  it('is remembered, either way', () => {
    saveSettings({ ...DEFAULT_SETTINGS, surfaceEngine: 'sections' });
    expect(loadSettings().surfaceEngine).toBe('sections');
    saveSettings({ ...DEFAULT_SETTINGS, surfaceEngine: 'rails' });
    expect(loadSettings().surfaceEngine).toBe('rails');
  });
});

describe('the control', () => {
  it('is labelled, described, and on until it is turned off', () => {
    renderDialog();
    const box = screen.getByLabelText('Rails engine') as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(
      screen.getByText(
        /builds the board with the trim-and-blend engine and opens the workspace.*sections engine in the tabbed layout; STEP export of a sections board always uses the sections engine\./,
      ),
    ).toBeTruthy();
    // in the group named for what it is, not for how new it is
    expect(screen.getByText('Editor').tagName).toBe('LEGEND');
    expect(screen.queryByText(/experimental/i)).toBeNull();
  });

  it('says what a phone-sized screen gets, and not that it keeps the view tabs', () => {
    renderDialog();
    const description = screen.getByText(/builds the board with the trim-and-blend engine/);
    expect(description.textContent).toMatch(
      /A phone-sized screen, narrower than 640px or 480px tall or less, shows the board and its specs and does not edit it\./,
    );
    expect(description.textContent).not.toMatch(/phone keeps the view tabs/);
  });

  it('saves the sections engine when turned off, and the rails engine when turned on again', () => {
    const onSave = renderDialog();
    const box = screen.getByLabelText('Rails engine');
    fireEvent.click(box);
    fireEvent.click(screen.getByText(/apply/i));
    expect(onSave.mock.calls[0]![0].surfaceEngine).toBe('sections');
    fireEvent.click(box);
    fireEvent.click(screen.getByText(/apply/i));
    expect(onSave.mock.calls[1]![0].surfaceEngine).toBe('rails');
  });
});

describe('the engine reaches the worker with each request', () => {
  const harness = () => {
    const seen: JobOptions[] = [];
    const never = () => new Promise<never>(() => {});
    const client: NurbsClient = {
      classic: (_board, options) => (seen.push(options), never() as Promise<NurbsAnswer>),
      test: never,
      doc: never,
      probe: never,
      convert: never,
      toRails: never,
      measure: never,
      cancel: () => {},
      dispose: () => {},
    };
    const viewer = createNurbsViewer({ client });
    return { seen, viewer };
  };
  const board = { outline: {}, bottom: {}, deck: {}, crossSections: [] } as unknown as BezierBoard;

  it('adds none for the sections engine', () => {
    const { seen, viewer } = harness();
    viewer.setInput({ ...VIEWER_INPUT_OFF, enabled: true, board });
    expect(seen).toHaveLength(1);
    expect('engine' in seen[0]!).toBe(false);
  });

  it('asks again when the engine changes, and says which', () => {
    const { seen, viewer } = harness();
    viewer.setInput({ ...VIEWER_INPUT_OFF, enabled: true, board });
    viewer.setInput({ ...VIEWER_INPUT_OFF, enabled: true, board, engine: 'rails' });
    expect(seen).toHaveLength(2);
    expect(seen[1]!.engine).toBe('rails');
    viewer.setInput({ ...VIEWER_INPUT_OFF, enabled: true, board, engine: 'rails' });
    expect(seen).toHaveLength(2);
    viewer.setInput({ ...VIEWER_INPUT_OFF, enabled: true, board, engine: 'sections' });
    expect(seen).toHaveLength(3);
    expect('engine' in seen[2]!).toBe(false);
  });
});
