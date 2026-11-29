// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Saying which editor a test is about.
 *
 * The app opens in the NURBS and rails engines' editor: the workspace, on a rails board that the engine
 * makes from the sample board a moment after the first render. The classic editor (the classic board in
 * the tabbed layout: Quad, Outline, Rocker, Cross-section, 3D, Split) is those two engine switches saved
 * off, which is what a person who chose it has in their settings.
 *
 * A test about the classic editor, or about anything only the tabbed layout has (the view tabs and their
 * panes, the sidebar beside them, the bottom sheet), calls `pinClassicEditor()` before it renders
 * `<App />`. Without it the first render is the same tabbed layout, but the workspace replaces it once
 * the engine has converted the board, so such a test would pass or fail by how quickly it ran. A test
 * that says nothing runs on the default, and is about the app in general. A test about the engines'
 * editor saves its own switches (`saveSettings({ ...DEFAULT_SETTINGS, ... })`).
 *
 * Searching for `pinClassicEditor` lists the tests that go with the classic editor.
 */
import { DEFAULT_SETTINGS, saveSettings, type EditorSettings } from '../settings';

/**
 * The settings of a person who chose the classic editor: the defaults with the NURBS engine and the
 * rails engine switched off. Carries the current settings version, so loading it keeps the choice
 * (`migrateSettings` moves a blob from before the version that made the engines the default).
 */
export const CLASSIC_SETTINGS: EditorSettings = {
  ...DEFAULT_SETTINGS,
  nurbsEngine: false,
  surfaceEngine: 'sections',
};

/**
 * The settings of a person who chose the NURBS engine without the rails engine: the sections engine,
 * which edits a sections board in the tabbed layout and has no workspace. The end-to-end specs of the
 * NURBS section model seed it (`seedSectionsEngine` in e2e/helpers.ts).
 */
export const SECTIONS_SETTINGS: EditorSettings = {
  ...DEFAULT_SETTINGS,
  nurbsEngine: true,
  surfaceEngine: 'sections',
};

/** Save the classic editor as the person's choice, the way Settings does, before the app is rendered. */
export function pinClassicEditor(): void {
  saveSettings(CLASSIC_SETTINGS);
}
