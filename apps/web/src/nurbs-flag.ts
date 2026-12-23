// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The NURBS engine flag: the NURBS engine is the editor, with the rails engine on top of it.
 *
 * It is on by default. It is on when the person has it on in Settings (persisted with the other editor
 * settings, `EditorSettings.nurbsEngine`) or when the page was opened with `?engine=nurbs`, which turns it
 * on for that session only and is never written back to the settings: for a person who chose the classic
 * editor, a way to open the other one without changing the choice (the engine that builds it, rails or
 * sections, is the saved `surfaceEngine`). There is no query for the other direction: the places that turn
 * the engine on (opening a NURBS or rails board, the prompt that offers it) save the setting, which a
 * session override of the classic editor would have to outrank, so the classic editor is chosen in Settings.
 * `?engine=clean` turns it on in the same way, with the new geometry engine's preview over it
 * (`clean-preview.ts`).
 * `?engine=curves` opens another screen altogether, the first editor of the new engine's own board
 * (`curves/CurvesApp.tsx`): it has its own document, saves nothing, and leaves the person's board alone.
 * With the engine on the editors edit the NURBS section store (docs/design/m2-editor.md); saving and
 * exporting write the NURBS board.
 */
import { useSyncExternalStore } from 'react';

/** The query parameter and the value that turns the engine on. */
export const ENGINE_PARAM = 'engine';
export const ENGINE_NURBS = 'nurbs';
/** The value that also offers the new geometry engine. */
export const ENGINE_CLEAN = 'clean';
/** The value that opens the new engine's own editor. */
export const ENGINE_CURVES = 'curves';

const asked = (search: string): string | undefined => {
  try {
    return new URLSearchParams(search).get(ENGINE_PARAM)?.toLowerCase();
  } catch {
    return undefined;
  }
};

/** Whether a URL query string asks for the new geometry engine. */
export const cleanFromSearch = (search: string): boolean => asked(search) === ENGINE_CLEAN;

/** Whether a URL query string asks for the new engine's own editor. */
export const curvesFromSearch = (search: string): boolean => asked(search) === ENGINE_CURVES;

/** Whether a URL query string (`location.search`) asks for the NURBS engine. */
export const engineFromSearch = (search: string): boolean =>
  asked(search) === ENGINE_NURBS || cleanFromSearch(search);

/** Whether the NURBS engine is on: the persisted setting, or this session's URL. */
export const nurbsEngineOn = (setting: boolean, search: string): boolean =>
  setting || engineFromSearch(search);

const noopSubscribe = () => () => {};

/**
 * `?engine=nurbs` as a hook. The server snapshot is false, so a prerendered or
 * hydrating page matches the static HTML and the flag applies right after hydration.
 */
export function useEngineParam(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => engineFromSearch(window.location.search),
    () => false,
  );
}
