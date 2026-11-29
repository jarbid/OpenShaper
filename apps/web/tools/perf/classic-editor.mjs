// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The perf and pixel scripts measure the classic editor: the classic board in the tabbed layout (Quad,
 * Outline, Rocker, Cross-section, 3D, Split), which is what the app opens in with the NURBS and rails
 * engines switched off. With nothing saved the app opens in those engines' editor, the workspace, so each
 * script saves the classic choice before any page script runs and goes on measuring what it measured.
 *
 * The blob is what Settings saves with both engine switches off: it carries the current settings version,
 * since a blob from before version 3 is moved to the engines' editor on load (`migrateSettings` in
 * src/settings.ts). It is written out here because the scripts are plain Node and cannot import the app's
 * TypeScript; `classic-editor.test.ts` holds it to `CLASSIC_SETTINGS` and to the migration, so the two
 * cannot drift apart.
 */

/** The stored settings of a person who chose the classic editor (the other settings take their defaults). */
export const CLASSIC_SETTINGS_BLOB = { version: 3, nurbsEngine: false, surfaceEngine: 'sections' };

/**
 * Save the classic editor as the choice for every page of `context`, before the page's own scripts run.
 * Once per browser profile: a page that saved settings itself keeps what it saved.
 */
export async function pinClassicEditor(context) {
  await context.addInitScript((blob) => {
    if (localStorage.getItem('bs.settings')) return;
    localStorage.setItem('bs.settings', JSON.stringify(blob));
  }, CLASSIC_SETTINGS_BLOB);
}
