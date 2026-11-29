import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  migrateSettings,
  SETTINGS_VERSION,
  type EditorSettings,
} from './settings';

// Reset localStorage between tests.
beforeEach(() => {
  localStorage.clear();
});

describe('DEFAULT_SETTINGS', () => {
  it('has a version field', () => {
    expect(typeof DEFAULT_SETTINGS.version).toBe('number');
    expect(DEFAULT_SETTINGS.version).toBe(SETTINGS_VERSION);
  });

  it('exposes all required color + size fields', () => {
    expect(typeof DEFAULT_SETTINGS.outlineColor).toBe('string');
    expect(typeof DEFAULT_SETTINGS.deckColor).toBe('string');
    expect(typeof DEFAULT_SETTINGS.bottomColor).toBe('string');
    expect(typeof DEFAULT_SETTINGS.crossSectionColor).toBe('string');
    expect(typeof DEFAULT_SETTINGS.ghostColor).toBe('string');
    expect(typeof DEFAULT_SETTINGS.gridColor).toBe('string');
    expect(typeof DEFAULT_SETTINGS.finColor).toBe('string');
    expect(typeof DEFAULT_SETTINGS.controlPointSize).toBe('number');
    expect(typeof DEFAULT_SETTINGS.curveThickness).toBe('number');
    expect(typeof DEFAULT_SETTINGS.adjustCrossSectionThickness).toBe('boolean');
  });

  it('defaults to slaving cross-sections to the rocker/deck (legacy behavior)', () => {
    expect(DEFAULT_SETTINGS.adjustCrossSectionThickness).toBe(true);
  });

  it('defaults to fine editor strokes and control points', () => {
    expect(DEFAULT_SETTINGS.curveThickness).toBe(1);
    expect(DEFAULT_SETTINGS.controlPointSize).toBe(3);
  });

  it('fills in adjustCrossSectionThickness from defaults for a pre-v2 blob', () => {
    // A v1 blob has no adjustCrossSectionThickness key; migration must supply it.
    const v1 = { ...DEFAULT_SETTINGS, version: 1 } as Partial<EditorSettings>;
    delete (v1 as Record<string, unknown>).adjustCrossSectionThickness;
    expect(migrateSettings(v1 as EditorSettings).adjustCrossSectionThickness).toBe(true);
  });

  it('shows tips by default, including for a blob saved before the setting existed', () => {
    expect(DEFAULT_SETTINGS.showTips).toBe(true);
    const before = { ...DEFAULT_SETTINGS } as Partial<EditorSettings>;
    delete before.showTips;
    expect(migrateSettings(before as EditorSettings).showTips).toBe(true);
  });

  it('remembers tips turned off', () => {
    saveSettings({ ...DEFAULT_SETTINGS, showTips: false });
    expect(loadSettings().showTips).toBe(false);
  });

  it('all color values are valid CSS hex strings', () => {
    const hexRe = /^#[0-9a-fA-F]{6}$/;
    expect(DEFAULT_SETTINGS.outlineColor).toMatch(hexRe);
    expect(DEFAULT_SETTINGS.deckColor).toMatch(hexRe);
    expect(DEFAULT_SETTINGS.bottomColor).toMatch(hexRe);
    expect(DEFAULT_SETTINGS.crossSectionColor).toMatch(hexRe);
    expect(DEFAULT_SETTINGS.ghostColor).toMatch(hexRe);
    expect(DEFAULT_SETTINGS.gridColor).toMatch(hexRe);
    expect(DEFAULT_SETTINGS.finColor).toMatch(hexRe);
  });
});

describe('loadSettings', () => {
  it('returns defaults when localStorage is empty', () => {
    const s = loadSettings();
    expect(s).toEqual(DEFAULT_SETTINGS);
  });

  it('returns saved settings when present and valid', () => {
    const custom: EditorSettings = {
      ...DEFAULT_SETTINGS,
      outlineColor: '#ff0000',
      controlPointSize: 8,
    };
    localStorage.setItem('bs.settings', JSON.stringify(custom));
    const s = loadSettings();
    expect(s.outlineColor).toBe('#ff0000');
    expect(s.controlPointSize).toBe(8);
  });

  it('returns defaults when JSON is malformed', () => {
    localStorage.setItem('bs.settings', 'not-json{{{');
    const s = loadSettings();
    expect(s).toEqual(DEFAULT_SETTINGS);
  });

  it('fills in missing fields with defaults (forward-compat)', () => {
    // Simulate a saved blob that is missing the gridColor field.
    const partial = { ...DEFAULT_SETTINGS } as Partial<EditorSettings>;
    delete (partial as Record<string, unknown>).gridColor;
    localStorage.setItem('bs.settings', JSON.stringify(partial));
    const s = loadSettings();
    expect(s.gridColor).toBe(DEFAULT_SETTINGS.gridColor);
  });
});

describe('saveSettings', () => {
  it('persists settings to localStorage under the correct key', () => {
    const custom: EditorSettings = { ...DEFAULT_SETTINGS, deckColor: '#123456' };
    saveSettings(custom);
    const raw = localStorage.getItem('bs.settings');
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.deckColor).toBe('#123456');
  });

  it('round-trips through load/save', () => {
    const custom: EditorSettings = {
      ...DEFAULT_SETTINGS,
      bottomColor: '#abcdef',
      curveThickness: 3,
    };
    saveSettings(custom);
    const loaded = loadSettings();
    expect(loaded).toEqual(custom);
  });
});

/**
 * The NURBS and rails engines are the editor (version 3). A blob saved before is a full dump of the
 * settings, so it holds the old defaults whether or not the person chose them; from version 3 on a blob
 * holds a choice and stands.
 */
describe('the NURBS and rails engines as the default editor (settings version 3)', () => {
  /** What the app saved before version 3, with a colour the person did choose. */
  const savedBefore = (over: Partial<EditorSettings> = {}): EditorSettings => ({
    ...DEFAULT_SETTINGS,
    version: 2,
    nurbsEngine: false,
    surfaceEngine: 'sections',
    deckColor: '#123456',
    ...over,
  });

  it('both engines are on in the defaults, and a profile with nothing saved opens in them', () => {
    expect(SETTINGS_VERSION).toBe(3);
    expect(DEFAULT_SETTINGS).toMatchObject({ nurbsEngine: true, surfaceEngine: 'rails' });
    expect(loadSettings()).toMatchObject({ nurbsEngine: true, surfaceEngine: 'rails' });
  });

  it('a blob saved with the old defaults moves to the new, and keeps everything else it saved', () => {
    localStorage.setItem('bs.settings', JSON.stringify(savedBefore({ controlPointSize: 6 })));
    const s = loadSettings();
    expect(s).toMatchObject({
      version: SETTINGS_VERSION,
      nurbsEngine: true,
      surfaceEngine: 'rails',
      deckColor: '#123456',
      controlPointSize: 6,
    });
    expect(s).toEqual({
      ...DEFAULT_SETTINGS,
      deckColor: '#123456',
      controlPointSize: 6,
    });
  });

  it('the sections engine on its own (NURBS engine on, rails engine off) moves to the rails engine', () => {
    const s = migrateSettings(savedBefore({ nurbsEngine: true, surfaceEngine: 'sections' }));
    expect(s).toMatchObject({ nurbsEngine: true, surfaceEngine: 'rails', deckColor: '#123456' });
  });

  it('a blob with both on stays, and the rails engine saved without the NURBS engine moves to both on', () => {
    expect(
      migrateSettings(savedBefore({ nurbsEngine: true, surfaceEngine: 'rails' })),
    ).toMatchObject({ nurbsEngine: true, surfaceEngine: 'rails' });
    // The rails switch means nothing with the NURBS engine off, so this was the classic editor.
    expect(
      migrateSettings(savedBefore({ nurbsEngine: false, surfaceEngine: 'rails' })),
    ).toMatchObject({ nurbsEngine: true, surfaceEngine: 'rails' });
  });

  it('a blob with no version, or a version that is not a number, is older than every version', () => {
    // The offline end-to-end spec saves this much and nothing else.
    localStorage.setItem('bs.settings', '{"nurbsEngine":false,"outlineColor":"#abcdef"}');
    expect(loadSettings()).toMatchObject({
      nurbsEngine: true,
      surfaceEngine: 'rails',
      outlineColor: '#abcdef',
    });
    const odd = { ...savedBefore(), version: '3' } as unknown as EditorSettings;
    expect(migrateSettings(odd)).toMatchObject({ nurbsEngine: true, surfaceEngine: 'rails' });
  });

  it('what is saved from version 3 on stands: the classic editor, the sections engine on its own', () => {
    for (const choice of [
      { nurbsEngine: false, surfaceEngine: 'sections' },
      { nurbsEngine: false, surfaceEngine: 'rails' },
      { nurbsEngine: true, surfaceEngine: 'sections' },
    ] as const) {
      localStorage.setItem('bs.settings', JSON.stringify({ ...DEFAULT_SETTINGS, ...choice }));
      expect(loadSettings()).toMatchObject(choice);
    }
  });

  it('a person who goes back to the classic editor is remembered, once the blob is theirs', () => {
    // A profile from before: it opens in the engines' editor ...
    localStorage.setItem('bs.settings', JSON.stringify(savedBefore()));
    const opened = loadSettings();
    expect(opened).toMatchObject({ nurbsEngine: true, surfaceEngine: 'rails' });
    // ... and Settings, Apply, with both engines off writes what the app holds (a version 3 blob).
    saveSettings({ ...opened, nurbsEngine: false, surfaceEngine: 'sections' });
    expect(JSON.parse(localStorage.getItem('bs.settings')!).version).toBe(SETTINGS_VERSION);
    expect(loadSettings()).toMatchObject({ nurbsEngine: false, surfaceEngine: 'sections' });
  });

  it('a newer version keeps its choice, and the blob given is never changed', () => {
    const newer = Object.freeze({ ...DEFAULT_SETTINGS, version: 4, nurbsEngine: false });
    expect(migrateSettings(newer)).toMatchObject({ nurbsEngine: false });
    const old = Object.freeze(savedBefore());
    expect(() => migrateSettings(old)).not.toThrow();
    expect(old.nurbsEngine).toBe(false);
  });
});

describe('migrateSettings', () => {
  it('returns defaults unchanged when version matches', () => {
    const result = migrateSettings(DEFAULT_SETTINGS);
    expect(result).toEqual(DEFAULT_SETTINGS);
  });

  it('stamps the current version onto an old blob', () => {
    const oldBlob = { ...DEFAULT_SETTINGS, version: 0 };
    const result = migrateSettings(oldBlob as EditorSettings);
    expect(result.version).toBe(SETTINGS_VERSION);
  });

  it('fills in missing keys when migrating from an older version', () => {
    const oldBlob = { version: 0, outlineColor: '#aabbcc' } as Partial<EditorSettings>;
    const result = migrateSettings(oldBlob as EditorSettings);
    expect(result.deckColor).toBe(DEFAULT_SETTINGS.deckColor);
    expect(result.outlineColor).toBe('#aabbcc');
  });
});
