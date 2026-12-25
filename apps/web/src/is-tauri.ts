// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Whether we are running inside the Tauri WebView. Tauri v2 injects
 * `__TAURI_INTERNALS__`; `__TAURI__` is checked too so a build with
 * `withGlobalTauri` still reports correctly.
 */
export const isTauri = (): boolean =>
  typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
