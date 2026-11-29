// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLASSIC_SETTINGS, SECTIONS_SETTINGS } from '../../src/test/classic-editor';
import { migrateSettings, SETTINGS_VERSION, type EditorSettings } from '../../src/settings';
import { CLASSIC_SETTINGS_BLOB, pinClassicEditor } from './classic-editor.mjs';

describe('the classic editor the perf and pixel scripts pin', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the classic choice of the app, at the current settings version', () => {
    expect(CLASSIC_SETTINGS_BLOB).toMatchObject({
      version: SETTINGS_VERSION,
      nurbsEngine: CLASSIC_SETTINGS.nurbsEngine,
      surfaceEngine: CLASSIC_SETTINGS.surfaceEngine,
    });
    expect(CLASSIC_SETTINGS_BLOB.nurbsEngine).not.toBe(SECTIONS_SETTINGS.nurbsEngine);
  });

  it('is still the classic editor when the app loads it', () => {
    // as the app reads a stored blob: the engines are the defaults only for a blob from before version 3
    const loaded = migrateSettings(CLASSIC_SETTINGS_BLOB as unknown as EditorSettings);
    expect(loaded).toMatchObject({ nurbsEngine: false, surfaceEngine: 'sections' });
  });

  it('is saved before the page scripts run, and only when nothing is saved yet', async () => {
    const scripts: { fn: (arg: unknown) => void; arg: unknown }[] = [];
    await pinClassicEditor({
      addInitScript: async (fn: (arg: unknown) => void, arg: unknown) =>
        void scripts.push({ fn, arg }),
    } as unknown as Parameters<typeof pinClassicEditor>[0]);
    expect(scripts).toHaveLength(1);

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    scripts[0]!.fn(scripts[0]!.arg);
    expect(JSON.parse(store.get('bs.settings')!)).toEqual(CLASSIC_SETTINGS_BLOB);
    // a page that saved its own settings keeps them on the next load
    store.set('bs.settings', '{"version":3,"nurbsEngine":true}');
    scripts[0]!.fn(scripts[0]!.arg);
    expect(store.get('bs.settings')).toBe('{"version":3,"nurbsEngine":true}');
  });
});
