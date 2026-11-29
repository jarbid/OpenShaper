// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, SETTINGS_VERSION } from '../settings';
import { CLASSIC_SETTINGS, pinClassicEditor, SECTIONS_SETTINGS } from './classic-editor';

beforeEach(() => {
  localStorage.clear();
});

describe('the classic editor, as a test says it', () => {
  it('is the defaults with both engines off, at the current settings version', () => {
    expect(CLASSIC_SETTINGS).toEqual({
      ...DEFAULT_SETTINGS,
      nurbsEngine: false,
      surfaceEngine: 'sections',
    });
    expect(CLASSIC_SETTINGS.version).toBe(SETTINGS_VERSION);
  });

  it('is still the classic editor when the app loads what was saved', () => {
    expect(loadSettings().nurbsEngine).toBe(true);
    pinClassicEditor();
    expect(loadSettings()).toEqual(CLASSIC_SETTINGS);
  });

  it('is not the sections engine, which is the NURBS engine without the rails engine', () => {
    expect(SECTIONS_SETTINGS).toMatchObject({ nurbsEngine: true, surfaceEngine: 'sections' });
    expect(SECTIONS_SETTINGS.version).toBe(SETTINGS_VERSION);
    expect(CLASSIC_SETTINGS.nurbsEngine).not.toBe(SECTIONS_SETTINGS.nurbsEngine);
  });
});
