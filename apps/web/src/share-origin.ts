// SPDX-License-Identifier: GPL-3.0-or-later
/** Where a share link points, and putting it on the clipboard: the same for both editors. */
import { isTauri } from './is-tauri';
import { SITE_URL } from './seo/site';

export { isTauri };

/** The origin a share link should point at: public web address, never an app-internal one. */
export const shareOrigin = (): string =>
  typeof window === 'undefined' || isTauri() ? SITE_URL : window.location.origin;

/**
 * Copy text to the clipboard, reporting whether it worked.
 *
 * Never throws: a denied permission, an insecure context, a WebView without
 * clipboard support and jsdom (where `navigator.clipboard` is simply undefined)
 * all resolve `false`, which is the dialog's cue to reveal the manual-copy
 * field rather than to fail.
 */
export const copyToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};
